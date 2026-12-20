"""Explicit build inputs and deterministic output inspection."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
from urllib.parse import urlsplit
from pathlib import Path


def npt_today() -> date:
    """Return today's date in Nepal time without requiring a timezone database."""
    return (datetime.now(timezone.utc) + timedelta(hours=5, minutes=45)).date()


@dataclass(frozen=True)
class BuildContext:
    """All paths and variable inputs used by one site build."""

    root: Path
    archives: Path
    site: Path
    archive_base: str = ""
    build_date: date = date.min
    reader_assistance: bool = False
    reader_endpoint: str = ""
    draft_profiles: bool = False

    @classmethod
    def for_root(
        cls,
        root: Path,
        *,
        output_dir: Path | None = None,
        archive_base: str = "",
        build_date: date | None = None,
        reader_assistance: bool = False,
        reader_endpoint: str = "",
        draft_profiles: bool = False,
    ) -> "BuildContext":
        root = Path(root).resolve()
        site = Path(output_dir).resolve() if output_dir else root / "site"
        if reader_endpoint:
            url = urlsplit(reader_endpoint)
            local = url.hostname in {"localhost", "127.0.0.1", "::1"}
            if (not url.hostname or not (url.scheme == "https" or (local and url.scheme == "http"))
                    or url.username is not None or url.password is not None or url.query or url.fragment
                    or url.path != "/api/explain"):
                raise ValueError("Use an HTTPS /api/explain URL, or HTTP on localhost.")
        return cls(
            root=root,
            archives=root / "archives",
            site=site,
            archive_base=archive_base,
            build_date=build_date or npt_today(),
            reader_assistance=reader_assistance or bool(reader_endpoint),
            reader_endpoint=reader_endpoint,
            draft_profiles=draft_profiles,
        )


@dataclass(frozen=True)
class BuildStats:
    """Facts returned by a successful build and printed by the CLI."""

    pages: int
    works: int
    authors: int
    genres: int
    collections: int
    search_index_bytes: int


@dataclass(frozen=True)
class OutputManifest:
    """Content-only manifest of a generated tree."""

    files: tuple[dict[str, object], ...]
    total_bytes: int
    sha256: str


def output_manifest(root: Path) -> OutputManifest:
    """Hash every generated file in stable path order.

    Timestamps and filesystem metadata are deliberately excluded so manifests
    compare generated content rather than the machine that produced it.
    """
    root = Path(root)
    rows: list[dict[str, object]] = []
    for path in sorted(p for p in root.rglob("*") if p.is_file()):
        data = path.read_bytes()
        rows.append(
            {
                "path": path.relative_to(root).as_posix(),
                "size": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            }
        )
    encoded = json.dumps(
        rows, ensure_ascii=False, separators=(",", ":")
    ).encode("utf-8")
    return OutputManifest(
        files=tuple(rows),
        total_bytes=sum(int(row["size"]) for row in rows),
        sha256=hashlib.sha256(encoded).hexdigest(),
    )
