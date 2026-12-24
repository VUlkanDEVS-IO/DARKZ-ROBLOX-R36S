#!/usr/bin/env python3
"""Use Vinix's portable descriptor-close fallback on the native musl build host."""
from __future__ import annotations
import argparse
import pathlib
import subprocess
import sys

VINIX_COMMIT = "a153aced8f8590c3af3c77f647b009bd2c379ddd"

class PatchError(RuntimeError):
    pass

def git(root: pathlib.Path, *args: str) -> str:
    result = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if result.returncode:
        raise PatchError(result.stderr.strip() or "git command failed")
    return result.stdout.strip()

def replace_once(path: pathlib.Path, old: str, new: str) -> None:
    source = path.read_text(encoding="utf-8")
    count = source.count(old)
    if count != 1:
        raise PatchError(f"{path}: expected one patch anchor, found {count}")
    path.write_text(source.replace(old, new), encoding="utf-8", newline="\n")

def patch(root: pathlib.Path) -> None:
    head = git(root, "rev-parse", "HEAD")
    if head != VINIX_COMMIT:
        raise PatchError(f"expected Vinix {VINIX_COMMIT}, got {head}")

    source = root / "tests/qemu-core/fixturehost/io.v"
    old = """\t$if linux {
\t\tif own_group {
\t\t\t// glibc's child-side closefrom action avoids the same descriptor
\t\t\t// snapshot race while preserving the dup2/chdir actions above.
\t\t\tstatus := C.posix_spawn_file_actions_addclosefrom_np(action_pointer, 3)
\t\t\tif status != 0 { return file_error('', status) }
\t\t\tatomic_close = true
\t\t}
\t}
"""
    new = """\t// DARKZ builds this fixture host with Alpine/musl. musl does not
\t// implement glibc's addclosefrom_np extension, so retain atomic_close=false
\t// and let the portable /proc/self/fd fallback below add close actions.
"""
    replace_once(source, old, new)
    print(f"Applied DARKZ musl posix_spawn compatibility patch to Vinix {VINIX_COMMIT}")

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=pathlib.Path, required=True)
    args = parser.parse_args()
    try:
        patch(args.source_root.resolve())
    except (OSError, PatchError) as exc:
        print(f"patch-vinix-musl-spawn: {exc}", file=sys.stderr)
        return 2
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
