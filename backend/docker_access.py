"""Route local Docker operations directly or through an explicitly configured bridge."""

import json
import os
import re
import ssl
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

if __package__:
    from .scanning import list_local_images, scan_image
else:
    from scanning import list_local_images, scan_image

MAX_RESPONSE = 21_000_000


def in_container():
    if os.environ.get("DOCKGUARD_CONTAINER") == "1":
        return True
    if Path("/.dockerenv").exists() or Path("/run/.containerenv").exists():
        return True
    try:
        return bool(re.search(r"docker|containerd|kubepods|libpod", Path("/proc/1/cgroup").read_text()))
    except (OSError, UnicodeError):
        return False


def access_status():
    container = in_container()
    bridge = bool(os.environ.get("DOCKGUARD_BRIDGE_URL"))
    direct = os.environ.get("DOCKGUARD_DOCKER_ACCESS") == "direct"
    return {"container": container, "access": "bridge" if bridge else "direct" if direct or not container else "unconfigured"}


def read_token(path):
    try:
        token = Path(path).read_text(encoding="ascii").strip()
    except (OSError, UnicodeError) as exc:
        raise RuntimeError("No se pudo leer el archivo del token del intermediario.") from exc
    if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", token):
        raise RuntimeError("El token del intermediario no es válido; genera uno aleatorio de al menos 32 bytes.")
    return token


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def bridge_request(path, data):
    url = os.environ.get("DOCKGUARD_BRIDGE_URL", "")
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
        raise RuntimeError("La dirección del intermediario debe ser una URL HTTPS sin ruta ni credenciales.")
    token_file = os.environ.get("DOCKGUARD_BRIDGE_TOKEN_FILE")
    ca_file = os.environ.get("DOCKGUARD_BRIDGE_CA_FILE")
    if not token_file or not ca_file:
        raise RuntimeError("Configura el archivo del token y el certificado CA del intermediario.")
    token = read_token(token_file)
    try:
        context = ssl.create_default_context(cafile=ca_file)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect(), urllib.request.HTTPSHandler(context=context))
        request = urllib.request.Request(
            url.rstrip("/") + path, data=json.dumps(data).encode(), method="POST",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
        try:
            response = opener.open(request, timeout=165)
        except urllib.error.HTTPError as exc:
            response = exc
        with response:
            body = response.read(MAX_RESPONSE + 1)
            if len(body) > MAX_RESPONSE:
                raise RuntimeError("La respuesta del intermediario supera el tamaño permitido.")
            result = json.loads(body)
            if response.status != 200:
                detail = result.get("error") if isinstance(result, dict) else None
                raise RuntimeError(detail if isinstance(detail, str) else "El intermediario rechazó la solicitud.")
            if not isinstance(result, dict):
                raise ValueError("Invalid response")
            return result
    except (OSError, UnicodeError, ValueError, urllib.error.URLError) as exc:
        raise RuntimeError("No se pudo conectar de forma segura con el intermediario Docker.") from exc


def local_images():
    access = access_status()["access"]
    if access == "bridge":
        return bridge_request("/images", {})
    if access == "unconfigured":
        raise RuntimeError("DockGuard está en un contenedor. Configura el intermediario Docker antes de consultar imágenes.")
    return list_local_images()


def local_scan(image):
    access = access_status()["access"]
    if access == "bridge":
        return bridge_request("/scan", {"image": image})
    if access == "unconfigured":
        raise RuntimeError("DockGuard está en un contenedor. Configura el intermediario Docker antes de analizar imágenes locales.")
    return scan_image(image, "trivy", "local")
