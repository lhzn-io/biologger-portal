# Copyright (c) 2026 Long Horizon Observatory
# Licensed under the Apache License, Version 2.0. See LICENSE file for details.

"""The sample files of a track bundle, as biologger-sim ``io/track_bundle.py`` writes them.

``track-bundle-v1`` keeps every sample in one ``track.f32``. ``track-bundle-v2`` splits them into
``samples/<yyyy-mm-dd>.f32``, one file per UTC day (``<yyyy-mm-dd>-<k>.f32`` parts for a day too
large for one file), each listed in ``track.json`` under ``data.chunks`` with its byte count and
SHA-256, so every file stays under a static host's per-file limit (Cloudflare's is 25 MiB).
"""

import hashlib
import re
from pathlib import Path
from typing import Any

SCHEMAS = ("track-bundle-v1", "track-bundle-v2")
# A chunk's file name inside samples/: the UTC day, and a part number when a day was split.
CHUNK_NAME = re.compile(r"^\d{4}-\d{2}-\d{2}(?:-\d{1,3})?\.f32$")
# Cloudflare Workers static assets refuse larger files (the published viewer's host).
PUBLISH_MAX_BYTES = 25 * 1024 * 1024


class BundleDataError(ValueError):
    """The sample files do not match track.json."""


def data_files(meta: dict[str, Any]) -> list[str]:
    """The bundle's sample files, relative to its folder."""
    if meta.get("schema") == "track-bundle-v1":
        return ["track.f32"]
    chunks = (meta.get("data") or {}).get("chunks")
    if not isinstance(chunks, list) or not chunks:
        raise BundleDataError("track.json lists no sample chunks")
    out = []
    for chunk in chunks:
        name = chunk.get("file") if isinstance(chunk, dict) else None
        if not isinstance(name, str) or not name.startswith("samples/") or not CHUNK_NAME.match(name[8:]):
            raise BundleDataError(f"track.json names a chunk file {name!r} outside samples/<day>.f32")
        out.append(name)
    return out


def check_data(meta: dict[str, Any], folder: Path, *, hashes: bool = True) -> None:
    """Raises BundleDataError unless every sample file is there with the size (and for v2 the
    SHA-256, unless ``hashes`` is false) that track.json gives."""
    schema = meta.get("schema")
    if schema not in SCHEMAS:
        raise BundleDataError(f"track.json is not one of {', '.join(SCHEMAS)}")
    data = meta.get("data") or {}
    if schema == "track-bundle-v1":
        path = folder / "track.f32"
        if data.get("file") != "track.f32" or not path.is_file() or data.get("bytes") != path.stat().st_size:
            raise BundleDataError("track.f32 does not have the size track.json gives")
        return
    for name, chunk in zip(data_files(meta), data["chunks"], strict=True):
        path = folder / name
        if not path.is_file():
            raise BundleDataError(f"{name} is missing")
        if path.stat().st_size != chunk.get("bytes"):
            raise BundleDataError(f"{name} does not have the size track.json gives")
        if hashes and hashlib.sha256(path.read_bytes()).hexdigest() != chunk.get("sha256"):
            raise BundleDataError(f"{name} does not have the SHA-256 track.json gives")
