#!/usr/bin/env python3
"""Local HTTP API for DockGuard."""

import json
import mimetypes
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

if __package__:
    from .application import analyze_content, analyze_image
    from .catalog import available_os_versions
    from .docker_access import access_status, local_images
else:
    from application import analyze_content, analyze_image
    from catalog import available_os_versions
    from docker_access import access_status, local_images

MAX_BODY = 300_000
DIST = Path(__file__).resolve().parent.parent / "dist"
HOSTS = ("127.0.0.1:8000", "localhost:8000", "127.0.0.1:5173", "localhost:5173")
ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8000", "http://127.0.0.1:8000")
SITE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get("Host") not in HOSTS:
            self.respond(403, {"error": "Host no permitido."})
            return
        path = self.path
        if path == "/":
            path = "/index.html"
        if not re.fullmatch(r"/(?:index\.html|favicon\.svg|icons\.svg|assets/[A-Za-z0-9._-]+)", path):
            self.respond(404, {"error": "Ruta no encontrada."})
            return
        file = DIST / path.lstrip("/")
        try:
            body = file.read_bytes()
        except OSError:
            self.respond(404, {"error": "Archivo no encontrado. Compila la interfaz con npm run build."})
            return
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Security-Policy", SITE_CSP)
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        self.wfile.write(body)

    def respond(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.headers.get("Host") not in HOSTS:
            self.respond(403, {"error": "Host no permitido."})
            return
        origin = self.headers.get("Origin")
        if origin and origin not in ORIGINS:
            self.respond(403, {"error": "Origen no permitido."})
            return
        if self.headers.get_content_type() != "application/json":
            self.respond(415, {"error": "Se requiere contenido JSON."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BODY:
                self.respond(413, {"error": "El archivo supera el límite permitido o está vacío."})
                return
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("Se requiere un objeto JSON.")
            if self.path == "/api/analyze":
                self.respond(200, analyze_content(data.get("content")))
            elif self.path == "/api/scan":
                scanner, source = data.get("scanner", "trivy"), data.get("source", "auto")
                self.respond(200, analyze_image(data.get("image"), scanner, source))
            elif self.path == "/api/local-images":
                self.respond(200, local_images())
            elif self.path == "/api/environment":
                self.respond(200, access_status())
            elif self.path == "/api/os-versions":
                self.respond(200, {"versions": available_os_versions(data.get("platform"), data.get("distribution"), data.get("runtimeVersion"), data.get("os"))})
            else:
                self.respond(404, {"error": "Ruta no encontrada."})
        except (ValueError, json.JSONDecodeError) as exc:
            self.respond(400, {"error": str(exc)})
        except RuntimeError as exc:
            self.respond(503, {"error": str(exc)})


if __name__ == "__main__":
    bind = os.environ.get("DOCKGUARD_BIND", "127.0.0.1")
    print(f"DockGuard en {bind}:8000", flush=True)
    ThreadingHTTPServer((bind, 8000), Handler).serve_forever()
