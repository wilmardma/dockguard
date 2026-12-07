import json
import http.client
import os
import shutil
import ssl
import subprocess
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from backend.server import Handler
from backend.analysis import analyze_dockerfile
from backend.catalog import available_os_versions
from backend.scanning import list_local_images, scan_image
from backend import application, bridge, docker_access


class AnalysisTests(unittest.TestCase):
    def test_analysis_use_cases_validate_and_route(self):
        with self.assertRaisesRegex(ValueError, "Dockerfile está vacío"):
            application.analyze_content("  ")
        with patch("backend.application.local_scan", return_value={"local": True}) as local, \
             patch("backend.application.scan_image", return_value={"local": False}) as scan:
            self.assertEqual(application.analyze_image("example:v1", "trivy", "local"), {"local": True})
            local.assert_called_once_with("example:v1")
            scan.assert_not_called()
            self.assertEqual(application.analyze_image("alpine:3.24", "scout", "auto"), {"local": False})
            scan.assert_called_once_with("alpine:3.24", "scout", "auto")

    def test_detects_final_root_and_secret(self):
        findings = analyze_dockerfile("FROM node:20 AS build\nUSER 1000\nFROM node:20\nENV API_KEY=abc\nUSER root\n")
        titles = [finding["title"] for finding in findings]
        self.assertIn("La etapa final usa root", titles)
        self.assertIn("Posible secreto en el Dockerfile", titles)
        self.assertNotIn("Usuario de ejecución definido", titles)

    def test_multiline_and_variable_user(self):
        findings = analyze_dockerfile("FROM alpine:3.20\nRUN curl https://example.com/a \\\n          | sh\nUSER ${USER}\n")
        self.assertTrue(any(f["title"] == "Descarga ejecutada directamente" and f["line"] == 2 for f in findings))
        self.assertTrue(any(f["title"] == "Usuario definido mediante variable" for f in findings))

    def test_missing_from(self):
        self.assertEqual(analyze_dockerfile("USER 1000")[0]["status"], "bad")

    def test_from_with_only_platform_option(self):
        findings = analyze_dockerfile("FROM --platform=linux/amd64\nUSER app")
        self.assertTrue(any(f["title"] == "Imagen base ausente" for f in findings))

    def test_invalid_image_does_not_invoke_trivy(self):
        with patch("backend.scanning.shutil.which") as which:
            with self.assertRaises(ValueError):
                scan_image("--help")
            which.assert_not_called()

    def test_missing_trivy_is_explicit(self):
        with patch("backend.scanning.shutil.which", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "Trivy no está instalado"):
                scan_image("nginx:1.27")

    def test_local_scan_uses_only_docker_source(self):
        def fake_run(args, *, stdout, **_kwargs):
            self.assertEqual(args[-3:], ["--image-src", "docker", "example/app:v1"])
            self.assertIn("--offline-scan", args)
            self.assertIn("--disable-telemetry", args)
            self.assertEqual(args[args.index("--server") + 1], "")
            self.assertEqual(args[args.index("--cache-backend") + 1], "fs")
            stdout.write(b'{"Results":[]}')
            return SimpleNamespace(returncode=0)

        with patch("backend.scanning.shutil.which", return_value="/trivy"), patch("backend.scanning.subprocess.run", side_effect=fake_run):
            self.assertEqual(scan_image("example/app:v1", "trivy", "local")["total"], 0)

    def test_local_scan_rejects_scout_and_invalid_source(self):
        with patch("backend.scanning.shutil.which") as which:
            with self.assertRaisesRegex(ValueError, "imagen local seleccionada"):
                scan_image("alpine:3.24", "scout", "local")
            with self.assertRaisesRegex(ValueError, "Origen de imagen"):
                scan_image("alpine:3.24", "trivy", "invalid")
            which.assert_not_called()

    def test_lists_tagged_and_untagged_images(self):
        rows = [
            {"Repository": "example/app", "Tag": "v1", "ID": "sha256:abc", "Size": "10MB"},
            {"Repository": "<none>", "Tag": "<none>", "ID": "sha256:def", "Size": "5MB"},
        ]
        def fake_run(args, *, stdout, **_kwargs):
            self.assertEqual(args[1:3], ["image", "ls"])
            stdout.write(("\n".join(map(json.dumps, rows)) + "\n").encode())
            return SimpleNamespace(returncode=0)
        with patch("backend.scanning.shutil.which", return_value="/docker"), patch("backend.scanning.subprocess.run", side_effect=fake_run):
            result = list_local_images()
        self.assertEqual(result["total"], 2)
        self.assertEqual([image["reference"] for image in result["images"]], ["example/app:v1", "sha256:def"])
        self.assertFalse(result["truncated"])

    def test_local_image_listing_reports_errors(self):
        with patch("backend.scanning.shutil.which", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "Docker no está instalado"):
                list_local_images()
        with patch("backend.scanning.shutil.which", return_value="/docker"), patch("backend.scanning.subprocess.run", return_value=SimpleNamespace(returncode=1)):
            with self.assertRaisesRegex(RuntimeError, "Docker esté iniciado"):
                list_local_images()
        def malformed(_args, *, stdout, **_kwargs):
            stdout.write(b"not-json")
            return SimpleNamespace(returncode=0)
        with patch("backend.scanning.shutil.which", return_value="/docker"), patch("backend.scanning.subprocess.run", side_effect=malformed):
            with self.assertRaisesRegex(RuntimeError, "No se pudo leer"):
                list_local_images()

    def test_scout_rejects_non_public_images(self):
        with patch("backend.scanning.shutil.which") as which:
            with self.assertRaisesRegex(ValueError, "imágenes base públicas"):
                scan_image("private.example/app:latest", "scout")
            which.assert_not_called()

    def test_scout_parses_sarif_and_reports_failures(self):
        report = {"runs": [{"tool": {"driver": {"rules": [
            {"id": "CVE-1", "properties": {"cvssV3_severity": "HIGH", "fixed_version": "2",
                                           "purls": ["pkg:apk/alpine/pkg@1?os_name=alpine"]}}
        ]}}, "results": [{"ruleIndex": 0}]}]}
        def fake_run(args, **_kwargs):
            with open(args[args.index("--output") + 1], "w", encoding="utf-8") as file:
                json.dump(report, file)
            return SimpleNamespace(returncode=0, stderr=b"")
        with patch("backend.scanning.shutil.which", return_value="/docker"), patch("backend.scanning.subprocess.run", side_effect=fake_run):
            result = scan_image("alpine:3.24", "scout")
        self.assertEqual(result["counts"]["HIGH"], 1)
        self.assertEqual((result["vulnerabilities"][0]["package"], result["vulnerabilities"][0]["installed"]), ("pkg", "1"))
        self.assertEqual(result["vulnerabilities"][0]["sourceType"], "alpine")
        with patch("backend.scanning.shutil.which", return_value="/docker"), patch("backend.scanning.subprocess.run", return_value=SimpleNamespace(returncode=1, stderr=b"missing plugin")):
            with self.assertRaisesRegex(RuntimeError, "missing plugin"):
                scan_image("alpine:3.24", "scout")

    def test_api_security_headers_and_host_validation(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        try:
            connection = http.client.HTTPConnection("127.0.0.1", server.server_port)
            body = json.dumps({"content": "FROM alpine:3.24\nUSER app\n"})
            connection.request("POST", "/api/analyze", body, {"Host": "127.0.0.1:5173", "Origin": "http://127.0.0.1:5173", "Content-Type": "application/json"})
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(response.getheader("X-Frame-Options"), "DENY")
            self.assertEqual(response.getheader("Content-Security-Policy"), "frame-ancestors 'none'")
            response.read()
            connection.request("POST", "/api/analyze", body, {"Host": "attacker.example", "Content-Type": "application/json"})
            self.assertEqual(connection.getresponse().status, 403)
            connection.close()
        finally:
            server.shutdown()
            thread.join()
            server.server_close()

    def test_container_requires_explicit_docker_access(self):
        with patch.dict(os.environ, {}, clear=True), patch("backend.docker_access.in_container", return_value=True):
            self.assertEqual(docker_access.access_status()["access"], "unconfigured")
            with self.assertRaisesRegex(RuntimeError, "Configura el intermediario"):
                docker_access.local_images()
        with patch.dict(os.environ, {"DOCKGUARD_DOCKER_ACCESS": "direct"}, clear=True), patch("backend.docker_access.in_container", return_value=True):
            self.assertEqual(docker_access.access_status()["access"], "direct")

    @unittest.skipUnless(shutil.which("openssl"), "OpenSSL is needed for the TLS integration test")
    def test_bridge_tls_auth_and_limited_operations(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            cert, key, token = root / "cert.pem", root / "key.pem", root / "token"
            token.write_text("A" * 43)
            subprocess.run(
                ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                 "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost",
                 "-keyout", str(key), "-out", str(cert)],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            server = ThreadingHTTPServer(("127.0.0.1", 0), bridge.BridgeHandler)
            server.token = "A" * 43
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(cert, key)
            server.socket = context.wrap_socket(server.socket, server_side=True)
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            env = {"DOCKGUARD_BRIDGE_URL": f"https://localhost:{server.server_port}",
                   "DOCKGUARD_BRIDGE_TOKEN_FILE": str(token), "DOCKGUARD_BRIDGE_CA_FILE": str(cert)}
            try:
                with patch.dict(os.environ, env, clear=True), \
                     patch("backend.bridge.list_local_images", return_value={"images": [], "total": 0, "truncated": False}) as listing, \
                     patch("backend.bridge.scan_image", return_value={"total": 0}) as scanning:
                    self.assertEqual(docker_access.local_images()["total"], 0)
                    self.assertEqual(docker_access.local_scan("example/app:v1")["total"], 0)
                    listing.assert_called_once_with()
                    scanning.assert_called_once_with("example/app:v1", "trivy", "local")
                    token.write_text("B" * 43)
                    with self.assertRaisesRegex(RuntimeError, "denegado"):
                        docker_access.local_images()
                    listing.assert_called_once_with()
            finally:
                server.shutdown()
                thread.join()
                server.server_close()

    def test_prioritizes_critical_findings_before_truncation(self):
        vulnerabilities = [{"VulnerabilityID": str(i), "Severity": "LOW"} for i in range(300)]
        vulnerabilities.append({"VulnerabilityID": "critical", "Severity": "CRITICAL"})

        def fake_run(_args, *, stdout, **_kwargs):
            stdout.write(json.dumps({"Results": [{"Vulnerabilities": vulnerabilities}]}).encode())
            return SimpleNamespace(returncode=0)

        with patch("backend.scanning.shutil.which", return_value="/trivy"), patch("backend.scanning.subprocess.run", side_effect=fake_run):
            result = scan_image("alpine:3.22")
        self.assertEqual(result["total"], 301)
        self.assertTrue(result["truncated"])
        self.assertEqual(result["vulnerabilities"][0]["id"], "critical")

    def test_trivy_classifies_packages_for_remediation(self):
        report = {"Results": [
            {"Class": "os-pkgs", "Type": "alpine", "Vulnerabilities": [{"VulnerabilityID": "CVE-1"}]},
            {"Class": "lang-pkgs", "Type": "nuget", "Vulnerabilities": [{"VulnerabilityID": "CVE-2"}]},
            {"Vulnerabilities": [{"VulnerabilityID": "CVE-3"}]},
        ]}
        def fake_run(_args, *, stdout, **_kwargs):
            stdout.write(json.dumps(report).encode())
            return SimpleNamespace(returncode=0)

        with patch("backend.scanning.shutil.which", return_value="/trivy"), patch("backend.scanning.subprocess.run", side_effect=fake_run):
            result = scan_image("example/app:v1", "trivy", "local")
        self.assertEqual([v["sourceType"] for v in result["vulnerabilities"]], ["alpine", "application", "unknown"])

    def test_os_catalog_filters_support_and_matching_dotnet_images(self):
        releases = {"release_branches": [
            {"rel_branch": "v3.24", "eol_date": "2999-01-01"},
            {"rel_branch": "v3.23", "eol_date": "2999-01-01"},
            {"rel_branch": "v3.22", "eol_date": "2000-01-01"},
            {"rel_branch": "edge", "eol_date": ""},
        ]}
        def fake_json(url):
            if url.endswith("/sdk/tags/list"):
                return {"tags": ["10.0-alpine3.24", "10.0-alpine3.23"]}
            if url.endswith("/aspnet/tags/list"):
                return {"tags": ["10.0-alpine3.23"]}
            return releases
        with patch("backend.catalog.fetch_json", side_effect=fake_json), patch("backend.catalog.docker_tag_exists", return_value=True):
            self.assertEqual(available_os_versions("dotnet", None, "10.0", "alpine"), ["3.23"])

    def test_os_catalog_checks_openjdk_packages(self):
        releases = {"release_branches": [{"rel_branch": "v3.24", "eol_date": "2999-01-01", "repos": [{"name": "community"}]}]}
        with patch("backend.catalog.fetch_json", return_value=releases), patch("backend.catalog.docker_tag_exists", return_value=True), patch("backend.catalog.alpine_package_exists", return_value=False):
            self.assertEqual(available_os_versions("java", "openjdk", "25", "alpine"), [])

    def test_openjdk_excludes_alpine_with_expired_community_support(self):
        releases = {"release_branches": [{"rel_branch": "v3.24", "eol_date": "2999-01-01", "repos": [{"name": "community", "eol_date": "2000-01-01"}]}]}
        with patch("backend.catalog.fetch_json", return_value=releases), patch("backend.catalog.alpine_package_exists") as packages:
            self.assertEqual(available_os_versions("java", "openjdk", "25", "alpine"), [])
            packages.assert_not_called()

    def test_os_catalog_rejects_invalid_combinations(self):
        with patch("backend.catalog.fetch_json") as fetch:
            with self.assertRaises(ValueError):
                available_os_versions("java", "openjdk", "25", "ubuntu")
            with self.assertRaises(ValueError):
                available_os_versions("java", "../../evil", "25", "alpine")
            fetch.assert_not_called()

    def test_os_catalog_reports_network_failure(self):
        with patch("backend.catalog.fetch_json", side_effect=OSError("offline")):
            with self.assertRaisesRegex(RuntimeError, "fuentes oficiales"):
                available_os_versions("java", "temurin", "25", "alpine")


if __name__ == "__main__":
    unittest.main()
