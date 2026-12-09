#!/usr/bin/env python3
"""Static checks for configuration files that do not need Android, a watch, or Docker.

Usage (repository root):
    python -m pip install --user pyyaml
    python scripts/check-config.py

This validates syntax and a few structural invariants. It is not a substitute
for `docker compose config`, a real build, or a device test.
"""

from __future__ import annotations

import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

try:
    import yaml
except ImportError:  # pragma: no cover - guidance rather than a stack trace
    sys.exit("PyYAML is required: python -m pip install --user pyyaml")

ROOT = Path(__file__).resolve().parents[1]
errors: list[str] = []


def check(condition: bool, message: str) -> None:
    if not condition:
        errors.append(message)


def load_json(relative: str) -> dict | list:
    path = ROOT / relative
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001 - report the file and reason
        errors.append(f"{relative}: invalid JSON: {exc}")
        return {}


def load_yaml(relative: str) -> dict:
    path = ROOT / relative
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        errors.append(f"{relative}: invalid YAML: {exc}")
        return {}


# JSON files
app = load_json("watch/app.json")
schema = load_json("shared/protocol/schema/v1.json")
load_json("shared/protocol/examples/route.sample.json")
style = load_json("backend/styles/osm-raster.json")

check(app.get("app", {}).get("appId") == 1030001, "watch/app.json: appId changed")
targets = app.get("targets", {})
check("active-2" in targets, "watch/app.json: missing active-2 target")
active = targets.get("active-2", {})
check(active.get("designWidth") == 466, "watch/app.json: designWidth must be 466")
platforms = active.get("platforms", [])
check(
    any(p.get("deviceSource") == 8913159 for p in platforms),
    "watch/app.json: missing deviceSource 8913159",
)
runtime = app.get("runtime", {}).get("apiVersion", {})
check(runtime.get("target") == "4.2", "watch/app.json: target API must be 4.2")
check(runtime.get("minVersion") == "3.6", "watch/app.json: min API must be 3.6")
envelope = schema.get("$defs", {}).get("envelope", {})
check(envelope.get("properties", {}).get("v", {}).get("const") == 1, "schema: v must be 1")
check(style.get("version") == 8, "style: MapLibre style version must be 8")

# YAML files
ci = load_yaml(".github/workflows/ci.yml")
check(
    {"protocol", "watch", "android"} <= set(ci.get("jobs", {})),
    "ci.yml: expected protocol, watch and android jobs",
)
compose = load_yaml("backend/docker-compose.yml")
services = compose.get("services", {})
required = {"osrm-foot", "osrm-bike", "osrm-car", "photon", "tiles", "tiles-import"}
check(required <= set(services), f"compose: missing services {sorted(required - set(services))}")
ports = [port for svc in services.values() for port in svc.get("ports", [])]
check(len(ports) == len(set(ports)), "compose: duplicate host ports")

# Android manifest
try:
    ET.parse(ROOT / "android/app/src/main/AndroidManifest.xml")
except Exception as exc:  # noqa: BLE001
    errors.append(f"AndroidManifest.xml: invalid XML: {exc}")

if errors:
    print("Config check FAILED")
    for error in errors:
        print(f" - {error}")
    sys.exit(1)

print("Config check OK")
print(" watch target: active-2, designWidth 466, API 3.6-4.2, source 8913159")
print(f" compose services: {', '.join(sorted(services))}")
print(f" CI jobs: {', '.join(sorted(ci.get('jobs', {})))}")
