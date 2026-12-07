"""Heuristic Dockerfile analysis."""

import re


def analyze_dockerfile(content):
    instructions = []
    current = ""
    start = 0
    for number, line in enumerate(content.splitlines(), 1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if not current:
            start = number
        current += stripped.rstrip("\\").strip() + " "
        if not stripped.endswith("\\"):
            match = re.match(r"([a-z]+)\s+(.*)", current.strip(), re.I)
            if match:
                instructions.append((match.group(1).upper(), match.group(2), start))
            current = ""

    findings = []

    def add(status, title, detail, line=None):
        findings.append({"status": status, "title": title, "detail": detail, "line": line})

    stages = [i for i, item in enumerate(instructions) if item[0] == "FROM"]
    if not stages:
        add("bad", "No se encontró FROM", "Un Dockerfile necesita al menos una imagen base.")
        return findings

    final = instructions[stages[-1]:]
    users = [item for item in final if item[0] == "USER"]
    if not users:
        add("bad", "Sin usuario de ejecución", "La etapa final puede ejecutarse como root. Define un usuario no privilegiado.")
    elif re.match(r"^(root|0)(?::\S+)?$", users[-1][1], re.I):
        add("bad", "La etapa final usa root", "Configura USER con un usuario sin privilegios.", users[-1][2])
    elif "$" in users[-1][1]:
        add("warn", "Usuario definido mediante variable", "Verifica que la variable se resuelva a un usuario no privilegiado.", users[-1][2])
    else:
        add("good", "Usuario de ejecución definido", "Comprueba que el usuario configurado no tenga privilegios.", users[-1][2])

    if len(stages) > 1:
        add("good", "Construcción multietapa", "Las herramientas de compilación pueden permanecer fuera de la imagen final.")
    else:
        add("warn", "Una sola etapa", "Considera usar varias etapas para separar compilación y ejecución.")

    for op, value, line in instructions:
        if op == "FROM":
            parts = value.split()
            if parts and parts[0].lower().startswith("--platform="):
                parts = parts[1:]
            if not parts:
                add("bad", "Imagen base ausente", "Indica una imagen después de FROM y sus opciones.", line)
                continue
            image = parts[0]
            if "@sha256:" not in image:
                add("warn", "Imagen base sin digest", f"Fija {image} por digest para obtener builds reproducibles; actualízalo periódicamente.", line)
            if image.lower().endswith(":latest") or (":" not in image.rsplit("/", 1)[-1] and "@" not in image and "$" not in image):
                add("warn", "Etiqueta de imagen no fijada", "Evita latest o etiquetas implícitas; selecciona una versión concreta.", line)
        if op == "ADD":
            add("warn", "Uso de ADD", "Prefiere COPY salvo que necesites las funciones específicas de ADD.", line)
        if op in ("ENV", "ARG") and re.search(r"\b(?:password|passwd|secret|token|api[_-]?key)\b\s*[= ]\s*\S+", value, re.I):
            add("bad", "Posible secreto en el Dockerfile", "No almacenes credenciales en ARG o ENV; usa secretos del entorno de ejecución o BuildKit.", line)
        if op == "RUN" and re.search(r"\b(?:curl|wget)\b.*\|\s*(?:ba)?sh\b", value, re.I):
            add("bad", "Descarga ejecutada directamente", "Verifica el origen y la integridad del archivo antes de ejecutarlo.", line)
        if op == "RUN" and re.search(r"chmod\s+(?:-R\s+)?(?:777|a\+rwx)\b", value, re.I):
            add("bad", "Permisos excesivos", "Evita permisos de escritura y ejecución para todos.", line)
    if not any(item[0] == "HEALTHCHECK" for item in final):
        add("warn", "Sin HEALTHCHECK en el Dockerfile", "Considera una comprobación de salud en la imagen o en el orquestador.")
    add("info", "El análisis estático tiene límites", "No verifica CVE, sintaxis completa, dependencias ni el comportamiento de la imagen. Escanea la imagen y prueba el contenedor.")
    return findings


