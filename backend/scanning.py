"""Opt-in vulnerability scans for container images."""

import json
import re
import shutil
import subprocess
import tempfile

if __package__:
    from .scan_reports import scout_findings, trivy_findings
else:
    from scan_reports import scout_findings, trivy_findings

MAX_REPORT = 20_000_000


def list_local_images():
    docker = shutil.which("docker")
    if not docker:
        raise RuntimeError("Docker no está instalado o no está disponible en PATH.")
    try:
        with tempfile.TemporaryFile() as output:
            process = subprocess.run(
                [docker, "image", "ls", "--no-trunc", "--format", "{{json .}}"],
                stdout=output, stderr=subprocess.PIPE, timeout=30, check=False,
            )
            if process.returncode:
                raise RuntimeError("No se pudieron consultar las imágenes de Docker. Comprueba que Docker esté iniciado y accesible.")
            if output.tell() > MAX_REPORT:
                raise RuntimeError("La lista de imágenes de Docker supera el tamaño permitido.")
            output.seek(0)
            images = []
            for line in output:
                item = json.loads(line)
                repository, tag, image_id, size = (item[key] for key in ("Repository", "Tag", "ID", "Size"))
                if not all(isinstance(value, str) and value for value in (repository, tag, image_id, size)):
                    raise ValueError("Invalid image record")
                reference = f"{repository}:{tag}" if repository != "<none>" and tag != "<none>" else image_id
                images.append({"reference": reference, "id": image_id, "size": size})
            return {"images": images[:500], "total": len(images), "truncated": len(images) > 500}
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("La consulta de imágenes de Docker excedió el tiempo máximo de 30 segundos.") from exc
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise RuntimeError("No se pudo leer la lista de imágenes de Docker.") from exc


def scan_image(image, scanner="trivy", source="auto"):
    if not isinstance(image, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/@-]{0,254}", image):
        raise ValueError("Nombre de imagen inválido.")
    if source not in ("auto", "local"):
        raise ValueError("Origen de imagen no admitido.")
    if source == "local" and scanner != "trivy":
        raise ValueError("Para analizar la imagen local seleccionada, utiliza Trivy. Docker Scout consulta el registro.")
    if scanner == "scout":
        return scan_public_image_with_scout(image)
    if scanner != "trivy":
        raise ValueError("Analizador no admitido.")
    trivy = shutil.which("trivy")
    if not trivy:
        raise RuntimeError("Trivy no está instalado o no está disponible en PATH. Consulta el README.")
    try:
        with tempfile.TemporaryFile() as output:
            process = subprocess.run(
                [trivy, "image", "--format", "json", "--scanners", "vuln", "--quiet", "--timeout", "2m"]
                + (["--offline-scan", "--disable-telemetry", "--server", "", "--cache-backend", "fs", "--image-src", "docker"] if source == "local" else []) + [image],
                stdout=output, stderr=subprocess.PIPE, timeout=150, check=False,
            )
            if process.returncode:
                detail = process.stderr.decode("utf-8", errors="replace").strip()[-2000:]
                raise RuntimeError(f"Trivy no pudo analizar la imagen: {detail or 'error desconocido'}")
            if output.tell() > MAX_REPORT:
                raise RuntimeError("El informe de Trivy supera el tamaño permitido.")
            output.seek(0)
            report = json.load(output)
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("El análisis excedió el tiempo máximo de 150 segundos.") from exc
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise RuntimeError("Trivy devolvió un informe inválido.") from exc

    return trivy_findings(image, report)


def scan_public_image_with_scout(image):
    allowed = r"(?:alpine|ubuntu|amazoncorretto|eclipse-temurin|mcr\.microsoft\.com/dotnet/(?:sdk|aspnet)|dhi\.io/(?:amazoncorretto|dotnet|aspnetcore)):[A-Za-z0-9][A-Za-z0-9._-]*"
    if not re.fullmatch(allowed, image):
        raise ValueError("Docker Scout solo está habilitado para imágenes base públicas compatibles.")
    docker = shutil.which("docker")
    if not docker:
        raise RuntimeError("Docker Scout requiere Docker y el complemento Scout instalados.")
    try:
        with tempfile.TemporaryDirectory() as directory:
            report_path = f"{directory}/report.sarif"
            process = subprocess.run(
                [docker, "scout", "cves", "--format", "sarif", "--output", report_path, f"registry://{image}"],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180, check=False,
            )
            if process.returncode:
                detail = process.stderr.decode("utf-8", errors="replace").strip()[-2000:]
                raise RuntimeError(f"Docker Scout no pudo analizar la imagen: {detail or 'revisa la instalación y la autenticación.'}")
            with open(report_path, "rb") as report_file:
                content = report_file.read(MAX_REPORT + 1)
            if len(content) > MAX_REPORT:
                raise RuntimeError("El informe de Docker Scout supera el tamaño permitido.")
            report = json.loads(content)
        return scout_findings(image, report)
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("El análisis de Docker Scout excedió el tiempo máximo de 180 segundos.") from exc
    except (OSError, ValueError, KeyError, TypeError, IndexError, json.JSONDecodeError) as exc:
        raise RuntimeError("Docker Scout devolvió un informe inválido o no se pudo leer.") from exc


