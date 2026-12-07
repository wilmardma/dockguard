"""Official operating-system and image catalog lookups."""

import io
import json
import re
import tarfile
from datetime import date
from urllib.error import HTTPError, URLError
from urllib.request import urlopen


def fetch_url(url, limit=5_000_000):
    with urlopen(url, timeout=15) as response:
        content = response.read(limit + 1)
    if len(content) > limit:
        raise RuntimeError("La respuesta del proveedor supera el límite permitido.")
    return content


def fetch_json(url):
    return json.loads(fetch_url(url))


def docker_tag_exists(repository, tag):
    try:
        fetch_json(f"https://hub.docker.com/v2/repositories/library/{repository}/tags/{tag}")
        return True
    except HTTPError as exc:
        if exc.code == 404:
            return False
        raise


def alpine_package_exists(branch, java_version):
    required = {f"openjdk{java_version}-{suffix}" for suffix in ("jdk", "jmods", "jre")}
    for arch in ("x86_64", "aarch64"):
        url = f"https://dl-cdn.alpinelinux.org/alpine/v{branch}/community/{arch}/APKINDEX.tar.gz"
        with tarfile.open(fileobj=io.BytesIO(fetch_url(url)), mode="r:gz") as archive:
            member = archive.getmember("APKINDEX")
            if member.size > 60_000_000:
                raise RuntimeError("El índice de paquetes de Alpine supera el límite permitido.")
            index = archive.extractfile(member)
            if index is None:
                raise RuntimeError("El índice de paquetes de Alpine no está disponible.")
            names = {line[2:] for line in index.read().decode("utf-8").splitlines() if line.startswith("P:")}
        if not required.issubset(names):
            return False
    return True


def available_os_versions(platform, distribution, runtime_version, os_name):
    if platform not in ("java", "dotnet") or os_name not in ("alpine", "ubuntu"):
        raise ValueError("Plataforma o sistema operativo no admitido.")
    if platform == "java" and (distribution not in ("corretto", "temurin", "openjdk") or runtime_version not in ("21", "25")):
        raise ValueError("Distribución o versión Java no admitida.")
    if platform == "dotnet" and runtime_version not in ("8.0", "9.0", "10.0"):
        raise ValueError("Versión .NET no admitida.")
    if platform == "java" and os_name == "ubuntu" and distribution != "temurin":
        raise ValueError("Ubuntu requiere Eclipse Temurin.")

    try:
        sdk_tags = aspnet_tags = set()
        if platform == "dotnet":
            sdk_tags = set(fetch_json("https://mcr.microsoft.com/v2/dotnet/sdk/tags/list")["tags"])
            aspnet_tags = set(fetch_json("https://mcr.microsoft.com/v2/dotnet/aspnet/tags/list")["tags"])

        if os_name == "ubuntu":
            available = date.today() <= date(2029, 5, 31) and docker_tag_exists("ubuntu", "24.04")
            if platform == "java":
                available = available and docker_tag_exists("eclipse-temurin", f"{runtime_version}-jdk-noble")
            else:
                tag = f"{runtime_version}-noble"
                available = available and tag in sdk_tags and tag in aspnet_tags
            return ["24.04"] if available else []

        releases = fetch_json("https://alpinelinux.org/releases.json")["release_branches"]
        branches = []
        for release in releases:
            branch = release.get("rel_branch", "")
            eol = release.get("eol_date", "")
            community = next((repo for repo in release.get("repos", []) if repo.get("name") == "community"), None)
            community_eol = community.get("eol_date", eol) if community else None
            if (re.fullmatch(r"v3\.(?:2[2-9]|[3-9]\d)", branch) and eol and date.fromisoformat(eol) >= date.today()
                    and (platform != "java" or distribution != "openjdk"
                         or (community_eol and date.fromisoformat(community_eol) >= date.today()))):
                branches.append(branch[1:])
        branches.sort(key=lambda item: tuple(map(int, item.split("."))), reverse=True)
        if len(branches) > 8:
            raise RuntimeError("El catálogo de Alpine supera el límite esperado.")

        versions = []
        for branch in branches:
            if not docker_tag_exists("alpine", branch):
                continue
            if platform == "dotnet":
                tag = f"{runtime_version}-alpine{branch}"
                available = tag in sdk_tags and tag in aspnet_tags
            elif distribution == "openjdk":
                available = int(branch.split(".")[1]) >= 23 and alpine_package_exists(branch, runtime_version)
            else:
                repository = "amazoncorretto" if distribution == "corretto" else "eclipse-temurin"
                tag = f"{runtime_version}-alpine{branch}" if distribution == "corretto" else f"{runtime_version}-jdk-alpine-{branch}"
                available = docker_tag_exists(repository, tag)
            if available:
                versions.append(branch)
        return versions
    except (OSError, URLError, ValueError, KeyError, TypeError, json.JSONDecodeError, tarfile.TarError) as exc:
        raise RuntimeError("No se pudieron consultar las fuentes oficiales. Verifica la conexión y los certificados TLS de Python.") from exc


