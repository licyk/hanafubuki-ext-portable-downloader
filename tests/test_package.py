"""Verify native v2 manifest, archive and update feed."""

from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path

import jsonschema

from scripts.package import build

ROOT = Path(__file__).resolve().parent.parent


def test_v2_package(tmp_path):
    manifest = json.loads((ROOT / "extension.json").read_text(encoding="utf-8"))
    schema = json.loads(
        (
            ROOT / "web/node_modules/@hanafubuki/extension-sdk/schemas/extension.schema.json"
        ).read_text(encoding="utf-8")
    )
    jsonschema.validate(manifest, schema)
    assert manifest["engines"]["hanafubuki"] == ">=0.5.4"
    assert manifest["backend"]["sdWebuiAllInOne"] is True
    package = build(tmp_path)
    assert package.name == f"{manifest['id']}-{manifest['version']}.zip"
    feed = json.loads((tmp_path / "latest.json").read_text(encoding="utf-8"))[0]
    assert feed["version"] == manifest["version"]
    assert feed["sha256"] == hashlib.sha256(package.read_bytes()).hexdigest()
    assert feed["download_url"].endswith(f"/v{manifest['version']}/{package.name}")
    with zipfile.ZipFile(package) as archive:
        names = archive.namelist()
        assert archive.testzip() is None
        assert {
            "extension.json",
            "backend/main.py",
            "dist/index.js",
            "dist/style.css",
            "requirements.txt",
        } <= set(names)
        assert not any("__pycache__" in n or "node_modules" in n or "\\" in n for n in names)
        assert json.loads(archive.read("extension.json")) == manifest
