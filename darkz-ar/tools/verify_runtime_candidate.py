#!/usr/bin/env python3
"""Validate the staged Vinix Android runtime as a coherent AArch64 candidate."""
from __future__ import annotations
import importlib.util
import json
import pathlib
import sys

def main() -> int:
    if len(sys.argv) != 3:
        print("usage: verify_runtime_candidate.py RUNTIME_ROOT PAGE_SIZE", file=sys.stderr)
        return 2
    root = pathlib.Path(sys.argv[1])
    page = int(sys.argv[2])
    if page not in (4096, 16384):
        print("unsupported page size", file=sys.stderr)
        return 2

    module_path = pathlib.Path(__file__).resolve().parents[1] / "tools" / "inspect_elf.py"
    spec = importlib.util.spec_from_file_location("darkz_elf", module_path)
    if spec is None or spec.loader is None:
        raise SystemExit("could not load DARKZ ELF inspector")
    elf = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(elf)

    for name in ("art-runtime-manifest.json", "bionic-runtime-manifest.json",
                 "atl-runtime-manifest.json", "runtime-manifest.json"):
        path = root / name
        if not path.is_file():
            raise SystemExit(f"missing runtime receipt: {name}")
        data = json.loads(path.read_text(encoding="utf-8"))
        actual = data.get("page_size")
        if actual != page:
            raise SystemExit(f"{name}: page_size={actual}, expected {page}")
        print(f"PASS {name}: page_size={actual}")

    checked = 0
    failures = []
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        try:
            with path.open("rb") as stream:
                magic = stream.read(4)
        except OSError as exc:
            failures.append(f"{path}: {exc}")
            continue
        if magic != b"\x7fELF":
            continue
        try:
            result = elf.inspect(path, page)
        except Exception as exc:
            failures.append(f"{path}: {exc}")
            continue
        checked += 1
        if not result["page_compatible"]:
            failures.append(f"{path}: {'; '.join(result['warnings'])}")
        if result["machine"] != "AArch64":
            failures.append(f"{path}: machine={result['machine']}")
    if failures:
        for failure in failures:
            print("FAIL " + failure, file=sys.stderr)
        return 1
    if checked < 8:
        print(f"runtime ELF inventory too small: {checked}", file=sys.stderr)
        return 1
    print(f"PASS {checked} ELF payloads: AArch64, compatible with {page}-byte pages")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
