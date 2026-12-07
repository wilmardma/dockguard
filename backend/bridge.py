#!/usr/bin/env python3
"""TLS-authenticated, limited Docker bridge running on the Docker host."""

import argparse
import hmac
import json
import ssl
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if __package__:
    from .docker_access import read_token
    from .scanning import list_local_images, scan_image
else:
    from docker_access import read_token
    from scanning import list_local_images, scan_image

MAX_BODY = 4096
SLOTS = threading.BoundedSemaphore(2)


class BridgeHandler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def respond(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        authorization = self.headers.get("Authorization", "").encode("utf-8")
        expected = ("Bearer " + self.server.token).encode("ascii")
        if not hmac.compare_digest(authorization, expected) or self.headers.get("Origin"):
            self.respond(403, {"error": "Acceso al intermediario denegado."})
            return
        if self.path not in ("/images", "/scan"):
            self.respond(404, {"error": "Ruta no encontrada."})
            return
        if self.headers.get_content_type() != "application/json":
            self.respond(415, {"error": "Se requiere contenido JSON."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BODY:
                self.respond(413, {"error": "Solicitud vacía o demasiado grande."})
                return
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("Se requiere un objeto JSON.")
            if not SLOTS.acquire(blocking=False):
                self.respond(429, {"error": "El intermediario está ocupado. Inténtalo más tarde."})
                return
            try:
                result = list_local_images() if self.path == "/images" else scan_image(data.get("image"), "trivy", "local")
                self.respond(200, result)
            finally:
                SLOTS.release()
        except (ValueError, json.JSONDecodeError) as exc:
            self.respond(400, {"error": str(exc)})
        except RuntimeError as exc:
            self.respond(503, {"error": str(exc)})


def main():
    parser = argparse.ArgumentParser(description="Intermediario Docker limitado con TLS")
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--token-file", required=True)
    parser.add_argument("--cert", required=True)
    parser.add_argument("--key", required=True)
    args = parser.parse_args()
    token = read_token(args.token_file)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(args.cert, args.key)
    server = ThreadingHTTPServer((args.bind, args.port), BridgeHandler)
    server.token = token
    server.socket = context.wrap_socket(server.socket, server_side=True)
    print(f"Intermediario Docker HTTPS en {args.bind}:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
