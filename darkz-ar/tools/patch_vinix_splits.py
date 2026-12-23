#!/usr/bin/env python3
"""Add native base+configuration-split APK handling to the pinned Vinix WS runtime."""
from __future__ import annotations
import argparse
import pathlib
import subprocess
import sys

PIN = "a153aced8f8590c3af3c77f647b009bd2c379ddd"

class PatchError(RuntimeError):
    pass

def git(root: pathlib.Path, *args: str) -> str:
    p = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if p.returncode:
        raise PatchError(p.stderr.strip() or "git command failed")
    return p.stdout.strip()

def replace_once(path: pathlib.Path, old: str, new: str) -> None:
    source = path.read_text(encoding="utf-8")
    count = source.count(old)
    if count != 1:
        raise PatchError(f"{path}: expected one patch anchor, found {count}")
    path.write_text(source.replace(old, new), encoding="utf-8", newline="\n")

def patch(root: pathlib.Path) -> None:
    head = git(root, "rev-parse", "HEAD")
    if head != PIN:
        raise PatchError(f"expected Vinix {PIN}, got {head}")
    # This patcher runs after the page-size and R36S input patchers, so the
    # working tree is intentionally modified. The immutable upstream HEAD
    # check above is the provenance boundary for this sequence.
    runner = root / "build-support/android/native-run.v"
    replace_once(runner, "\tmut at := 2\n", "\tmut at := 2\n\tmut split_apks := []string{}\n")
    replace_once(runner,
        "\t\tif option in ['-l', '-w', '-h'] && at + 1 < os.args.len {",
        "\t\tif option == '--split-apk' && at + 1 < os.args.len {\n"
        "\t\t\tsplit_path := os.abs_path(os.args[at + 1])\n"
        "\t\t\tif !os.is_file(split_path) { return error('cannot read split APK: ' + split_path) }\n"
        "\t\t\tsplit_apks << split_path\n"
        "\t\t\tat += 2\n"
        "\t\t} else if option in ['-l', '-w', '-h'] && at + 1 < os.args.len {")
    replace_once(runner,
        "\tnative := nativeapk.install(apk, data, 'arm64-v8a')!\n",
        "\tnative := nativeapk.install(apk, data, 'arm64-v8a')!\n"
        "\tmut native_dirs := [native]\n"
        "\tfor split_path in split_apks {\n"
        "\t\tnative_dirs << nativeapk.install(split_path, data, 'arm64-v8a')!\n"
        "\t}\n"
        "\tnative_paths := native_dirs.join(':')\n"
        "\tsplit_classpath := split_apks.join(':')\n")
    replace_once(runner,
        "\tos.setenv('VINIX_ANDROID_NATIVE_DIR', native, true)\n"
        "\tos.setenv('BIONIC_LD_LIBRARY_PATH', native + ':' + data + '/*', true)",
        "\tos.setenv('VINIX_ANDROID_NATIVE_DIR', native_paths, true)\n"
        "\tos.setenv('VINIX_ANDROID_SPLIT_APKS', split_classpath, true)\n"
        "\tos.setenv('BIONIC_LD_LIBRARY_PATH', native_paths + ':' + data + '/*', true)")

    bootstrap = root / "build-support/android/nativews/bootstrap.v"
    replace_once(bootstrap,
        "\t\tC.snprintf(&buffer[8192], 8192, c'-Datl.app.class.path=%s', apk)\n",
        "\t\tsplit_apks := C.getenv(c'VINIX_ANDROID_SPLIT_APKS')\n"
        "\t\tif split_apks != nil && split_apks[0] != `0` {\n"
        "\t\t\tC.snprintf(&buffer[8192], 8192, c'-Datl.app.class.path=%s:%s', apk, split_apks)\n"
        "\t\t} else {\n"
        "\t\t\tC.snprintf(&buffer[8192], 8192, c'-Datl.app.class.path=%s', apk)\n"
        "\t\t}\n")
    print(f"Applied DARKZ base+split APK handoff to Vinix {PIN}")

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=pathlib.Path, required=True)
    args = parser.parse_args()
    try:
        patch(args.source_root.resolve())
    except (OSError, PatchError) as exc:
        print(f"patch-vinix-splits: {exc}", file=sys.stderr)
        return 2
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
