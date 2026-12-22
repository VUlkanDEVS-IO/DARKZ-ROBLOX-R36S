#!/usr/bin/env python3
"""Find and stage compressed or flattened Android APEX modules from a GSI tree."""
from __future__ import annotations

import argparse
import io
import sys
import zipfile
from pathlib import Path

from android_sparse import convert


def extract_payload(apex_path: Path, output_path: Path) -> None:
    with zipfile.ZipFile(apex_path) as outer:
        names = outer.namelist()
        payload = next((n for n in names if Path(n).name == "apex_payload.img"), None)
        if payload:
            with outer.open(payload) as src, output_path.open("wb") as dst:
                while True:
                    data = src.read(1024 * 1024)
                    if not data:
                        break
                    dst.write(data)
            return

        original = next((n for n in names if Path(n).name == "original_apex"), None)
        if not original:
            raise ValueError(f"{apex_path.name}: no apex_payload.img or original_apex")

        original_bytes = outer.read(original)
        try:
            with zipfile.ZipFile(io.BytesIO(original_bytes)) as inner:
                payload = next(
                    (n for n in inner.namelist() if Path(n).name == "apex_payload.img"),
                    None,
                )
                if payload is None:
                    raise ValueError(f"{apex_path.name}: original_apex has no payload")
                with inner.open(payload) as src, output_path.open("wb") as dst:
                    while True:
                        data = src.read(1024 * 1024)
                        if not data:
                            break
                        dst.write(data)
        except zipfile.BadZipFile as exc:
            raise ValueError(f"{apex_path.name}: original_apex is not a nested APEX zip") from exc


def find_archive(root: Path, module: str) -> Path | None:
    candidates = []
    for ext in (".apex", ".capex"):
        candidates.extend(root.rglob(module + ext))
    if not candidates:
        return None
    return min(candidates, key=lambda p: (len(p.parts), p.as_posix()))


def find_flattened(root: Path, module: str) -> Path | None:
    candidates = []
    for candidate in root.rglob(module):
        if not candidate.is_dir():
            continue
        # A flattened APEX is the mounted payload tree itself.
        if (candidate / "bin").is_dir() or (candidate / "lib64").is_dir() or (candidate / "etc").is_dir():
            candidates.append(candidate)
    if not candidates:
        return None
    return min(candidates, key=lambda p: (len(p.parts), p.as_posix()))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--system-apex-dir", type=Path, required=True,
                        help="Root of the mounted GSI system image; search is recursive.")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--modules", nargs="+", default=[
        "com.android.runtime", "com.android.art", "com.android.i18n",
        "com.android.tzdata", "com.android.conscrypt", "com.android.os.statsd", "com.android.tethering", "com.android.neuralnetworks", "com.android.adbd", "com.android.resolv",
    ])
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)

    archives = sorted(
        p.relative_to(args.system_apex_dir).as_posix()
        for ext in ("*.apex", "*.capex")
        for p in args.system_apex_dir.rglob(ext)
        if p.is_file()
    )
    flattened = sorted(
        p.relative_to(args.system_apex_dir).as_posix()
        for p in args.system_apex_dir.rglob("*")
        if p.is_dir() and p.name.startswith("com.android.")
        and ((p / "bin").is_dir() or (p / "lib64").is_dir() or (p / "etc").is_dir())
    )

    print("APEX archives found (recursive):")
    for name in archives:
        print("  " + name)
    print("Flattened APEX trees found (recursive):")
    for name in flattened:
        print("  " + name)

    failed = []
    for module in args.modules:
        directory = args.output_dir / module
        directory.mkdir(parents=True, exist_ok=True)
        source_archive = find_archive(args.system_apex_dir, module)
        if source_archive is not None:
            payload = directory / "apex_payload.img"
            raw = directory / "apex_payload.raw.img"
            try:
                extract_payload(source_archive, payload)
                print(f"{module}: archive {source_archive.relative_to(args.system_apex_dir)}")
                print("  " + convert(payload, raw))
                continue
            except (OSError, ValueError, zipfile.BadZipFile) as exc:
                print(f"FAILED APEX archive {module}: {exc}", file=sys.stderr)
                failed.append(module)
                continue

        source_flat = find_flattened(args.system_apex_dir, module)
        if source_flat is not None:
            marker = directory / "flattened-source.txt"
            marker.write_text(str(source_flat.resolve()), encoding="utf-8")
            print(f"{module}: flattened tree {source_flat.relative_to(args.system_apex_dir)}")
            continue

        print(f"MISSING APEX: {module}", file=sys.stderr)
        failed.append(module)

    if failed:
        print("APEX extraction failed: " + ", ".join(failed), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
