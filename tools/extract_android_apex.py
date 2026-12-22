#!/usr/bin/env python3
"""Extract selected Android APEX payload images from a mounted GSI system tree."""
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
        with zipfile.ZipFile(io.BytesIO(outer.read(original))) as inner:
            payload = next((n for n in inner.namelist()
                            if Path(n).name == "apex_payload.img"), None)
            if not payload:
                raise ValueError(f"{apex_path.name}: original_apex has no payload")
            with inner.open(payload) as src, output_path.open("wb") as dst:
                while True:
                    data = src.read(1024 * 1024)
                    if not data:
                        break
                    dst.write(data)

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--system-apex-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--modules", nargs="+", default=[
        "com.android.runtime", "com.android.art", "com.android.i18n",
        "com.android.tzdata", "com.android.conscrypt"])
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    available = sorted(p.name for ext in ("*.apex", "*.capex")
                       for p in args.system_apex_dir.glob(ext))
    print("APEX packages present:")
    for name in available:
        print("  " + name)
    failed = []
    for module in args.modules:
        candidates = [args.system_apex_dir / f"{module}.apex",
                      args.system_apex_dir / f"{module}.capex"]
        source = next((p for p in candidates if p.is_file()), None)
        if source is None:
            print(f"MISSING APEX: {module}", file=sys.stderr)
            failed.append(module)
            continue
        directory = args.output_dir / module
        directory.mkdir(parents=True, exist_ok=True)
        payload = directory / "apex_payload.img"
        raw = directory / "apex_payload.raw.img"
        try:
            extract_payload(source, payload)
            print(f"{module}: {convert(payload, raw)}")
        except (OSError, ValueError, zipfile.BadZipFile) as exc:
            print(f"FAILED APEX {module}: {exc}", file=sys.stderr)
            failed.append(module)
    if failed:
        print("APEX extraction failed: " + ", ".join(failed), file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
