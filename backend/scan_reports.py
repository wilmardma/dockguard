"""Convert scanner reports into DockGuard findings."""

from urllib.parse import unquote


def trivy_findings(image, report):
    vulnerabilities = []
    counts = {severity: 0 for severity in ("CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN")}
    for result in report.get("Results") or []:
        source_type = ("alpine" if result.get("Type") == "alpine" else "os") if result.get("Class") == "os-pkgs" else "application" if result.get("Class") == "lang-pkgs" else "unknown"
        for vuln in result.get("Vulnerabilities") or []:
            severity = str(vuln.get("Severity", "UNKNOWN")).upper()
            if severity not in counts:
                severity = "UNKNOWN"
            counts[severity] += 1
            vulnerabilities.append({
                "id": vuln.get("VulnerabilityID", ""),
                "package": vuln.get("PkgName", ""),
                "installed": vuln.get("InstalledVersion", ""),
                "fixed": vuln.get("FixedVersion", ""),
                "severity": severity,
                "title": vuln.get("Title", ""),
                "target": result.get("Target", ""),
                "sourceType": source_type,
            })
    order = {severity: index for index, severity in enumerate(counts)}
    vulnerabilities.sort(key=lambda vuln: order[vuln["severity"]])
    return {"image": image, "counts": counts, "vulnerabilities": vulnerabilities[:300],
            "total": sum(counts.values()), "truncated": len(vulnerabilities) > 300}


def scout_findings(image, report):
    runs = report["runs"]
    if not isinstance(runs, list) or not runs:
        raise ValueError("Informe sin ejecuciones")
    vulnerabilities = []
    counts = {severity: 0 for severity in ("CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN")}
    for run in runs:
        rules = run["tool"]["driver"]["rules"]
        for result in run["results"]:
            rule = rules[result["ruleIndex"]]
            properties = rule.get("properties", {})
            severity = str(properties.get("cvssV3_severity", "UNKNOWN")).upper()
            if severity not in counts:
                severity = "UNKNOWN"
            counts[severity] += 1
            purls = properties.get("purls") or []
            package = unquote(purls[0].split("?", 1)[0].rsplit("/", 1)[-1]) if purls else ""
            purl = purls[0] if purls else ""
            source_type = "alpine" if purl.startswith("pkg:apk/alpine/") else "os" if purl.startswith(("pkg:apk/", "pkg:deb/", "pkg:rpm/")) else "application" if purl.startswith(("pkg:maven/", "pkg:nuget/", "pkg:npm/", "pkg:pypi/")) else "unknown"
            name, separator, installed = package.rpartition("@")
            vulnerabilities.append({
                "id": rule["id"], "package": name if separator else package,
                "installed": installed if separator else "", "fixed": properties.get("fixed_version", ""),
                "severity": severity, "title": rule.get("shortDescription", {}).get("text", ""), "target": image, "sourceType": source_type,
            })
    order = {severity: index for index, severity in enumerate(counts)}
    vulnerabilities.sort(key=lambda vuln: order[vuln["severity"]])
    return {"image": image, "counts": counts, "vulnerabilities": vulnerabilities[:300],
            "total": sum(counts.values()), "truncated": len(vulnerabilities) > 300}
