"""Use cases coordinating Dockerfile and image analysis."""

if __package__:
    from .analysis import analyze_dockerfile
    from .docker_access import local_scan
    from .scanning import scan_image
else:
    from analysis import analyze_dockerfile
    from docker_access import local_scan
    from scanning import scan_image


def analyze_content(content):
    if not isinstance(content, str) or not content.strip():
        raise ValueError("El Dockerfile está vacío.")
    return {"findings": analyze_dockerfile(content)}


def analyze_image(image, scanner="trivy", source="auto"):
    if source == "local" and scanner == "trivy":
        return local_scan(image)
    return scan_image(image, scanner, source)
