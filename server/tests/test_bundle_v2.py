# Copyright (c) 2026 Long Horizon Observatory
# Licensed under the Apache License, Version 2.0. See LICENSE file for details.

"""track-bundle-v2 (samples/ day chunks) beside v1: indexing, serving, checks and publishing."""

import json
from pathlib import Path

import pytest
from conftest import write_track
from fastapi.testclient import TestClient

from biologger_portal.app import create_app
from biologger_portal.bundle import PUBLISH_MAX_BYTES, BundleDataError, check_data, data_files
from biologger_portal.importers import import_all
from biologger_portal.settings import Settings

DEP = "WHOI.900_20250101"


def test_check_data_reads_both_schemas(tmp_path: Path) -> None:
    write_track(tmp_path / "v1", DEP, "r1")
    write_track(tmp_path / "v2", DEP, "r2", schema="track-bundle-v2")
    for name in ("v1", "v2"):
        meta = json.loads((tmp_path / name / "track.json").read_text())
        check_data(meta, tmp_path / name)
    meta = json.loads((tmp_path / "v2" / "track.json").read_text())
    assert data_files(meta) == ["samples/2025-01-01.f32"]
    chunk = tmp_path / "v2" / "samples" / "2025-01-01.f32"
    data = bytearray(chunk.read_bytes())
    data[0] ^= 1
    chunk.write_bytes(bytes(data))
    with pytest.raises(BundleDataError, match="SHA-256"):
        check_data(meta, tmp_path / "v2")
    check_data(meta, tmp_path / "v2", hashes=False)  # sizes only
    bad = {**meta, "data": {"chunks": [{"file": "../track.json"}]}}
    with pytest.raises(BundleDataError, match="outside samples"):
        data_files(bad)


def test_hub_indexes_and_serves_a_v2_bundle(settings: Settings) -> None:
    write_track(settings.datasets_root / DEP / "tracks" / "r2", DEP, "r2", schema="track-bundle-v2")
    app = create_app(settings)
    import_all(app.state.catalog, settings.datasets_root, actor="test")
    app.state.jobs.run_scan_now(hash_files=False)
    client = TestClient(app)
    runs = [t["run_id"] for t in client.get("/api/tracks").json()]
    assert "r2" in runs
    chunk = client.get(f"/tracks/{DEP}/r2/samples/2025-01-01.f32")
    assert chunk.status_code == 200 and len(chunk.content) == 4 * 8 * 4
    assert client.get(f"/tracks/{DEP}/r2/samples/notes.txt").status_code == 404
    assert client.get(f"/tracks/{DEP}/r2/samples/..%2Ftrack.json").status_code == 404
    assert client.get(f"/tracks/{DEP}/r2/track.f32").status_code == 404  # v2 has none


def test_publish_limit_is_cloudflares() -> None:
    assert PUBLISH_MAX_BYTES == 26_214_400
