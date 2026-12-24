#!/usr/bin/env python3
"""Patch pinned Vinix ART/Bionic/ATL builders and validators for 4K or 16K pages."""
from __future__ import annotations
import argparse
import pathlib
import subprocess
import sys

PIN = "a153aced8f8590c3af3c77f647b009bd2c379ddd"
DOLLAR = chr(36)

class PatchError(RuntimeError):
    pass

def git(root: pathlib.Path, *args: str) -> str:
    p = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if p.returncode:
        raise PatchError(p.stderr.strip() or "git command failed")
    return p.stdout.strip()

def replace_once(path: pathlib.Path, old: str, new: str) -> None:
    text = path.read_text(encoding="utf-8")
    n = text.count(old)
    if n != 1:
        raise PatchError(f"{path}: expected one patch anchor, found {n}")
    path.write_text(text.replace(old, new), encoding="utf-8", newline="\n")

def replace_all(path: pathlib.Path, old: str, new: str) -> None:
    source = path.read_text(encoding="utf-8")
    count = source.count(old)
    if count < 1:
        raise PatchError(f"{path}: expected at least one patch anchor, found 0")
    path.write_text(source.replace(old, new), encoding="utf-8", newline="\n")

def patch(root: pathlib.Path, page: int) -> None:
    if page not in (4096, 16384):
        raise PatchError("page size must be 4096 or 16384")
    head = git(root, "rev-parse", "HEAD")
    if head != PIN:
        raise PatchError(f"expected Vinix {PIN}, got {head}")
    if git(root, "status", "--porcelain"):
        raise PatchError("Vinix checkout must be clean before patching")

    p = root / "build-support/android/build-art.sh"
    replace_once(p, 'SOURCE_DIR="$BUILD_DIR/art_standalone-$COMMIT"',
        'TARGET_PAGE_SIZE="$DARKZ_TARGET_PAGE_SIZE"\n'
        'case "$TARGET_PAGE_SIZE" in 4096|16384) ;; *) echo "invalid DARKZ_TARGET_PAGE_SIZE" >&2; exit 2 ;; esac\n'
        'SOURCE_DIR="$BUILD_DIR/art_standalone-$COMMIT-$TARGET_PAGE_SIZE"')
    replace_once(p,
        'INPUT_KEY=$("$SCRIPT_DIR/native-tool" source-key "$SOURCE_SHA512" "" "$SCRIPT_DIR/art16k.patch" "$0")',
        'INPUT_KEY=$("$SCRIPT_DIR/native-tool" source-key "$SOURCE_SHA512:$TARGET_PAGE_SIZE" "" "$SCRIPT_DIR/art16k.patch" "$0")')
    replace_once(p,
        'BUILDSPEC="$BUILD_DIR/art16k-buildspec.mk"\n'
        "printf '%s\\n' \\\n"
        "    'COMMON_GLOBAL_CFLAGS += -DART_PAGE_SIZE=16384' \\\n"
        "    'COMMON_GLOBAL_CPPFLAGS += -DART_PAGE_SIZE=16384' > \"$BUILDSPEC\"",
        'BUILDSPEC="$BUILD_DIR/art-$TARGET_PAGE_SIZE-buildspec.mk"\n'
        "printf '%s\\n' \\\n"
        '    "COMMON_GLOBAL_CFLAGS += -DART_PAGE_SIZE=$TARGET_PAGE_SIZE" \\\n'
        '    "COMMON_GLOBAL_CPPFLAGS += -DART_PAGE_SIZE=$TARGET_PAGE_SIZE" > "$BUILDSPEC"')
    replace_once(p, 'echo "Building native ARM64 ART with 16 KiB pages in $SOURCE_DIR"',
        'echo "Building native ARM64 ART with $TARGET_PAGE_SIZE-byte pages in $SOURCE_DIR"')

    p = root / "build-support/android/build-bionic.sh"
    replace_once(p, 'SOURCE_DIR="$BUILD_DIR/bionic_translation-$COMMIT"',
        'TARGET_PAGE_SIZE="$DARKZ_TARGET_PAGE_SIZE"\n'
        'case "$TARGET_PAGE_SIZE" in 4096|16384) ;; *) echo "invalid DARKZ_TARGET_PAGE_SIZE" >&2; exit 2 ;; esac\n'
        'SOURCE_DIR="$BUILD_DIR/bionic_translation-$COMMIT-$TARGET_PAGE_SIZE"')
    replace_once(p,
        'INPUT_KEY=$("$SCRIPT_DIR/native-tool" source-key "$SOURCE_SHA512" "" "$SCRIPT_DIR/bionic16k.patch" "$0")',
        'INPUT_KEY=$("$SCRIPT_DIR/native-tool" source-key "$SOURCE_SHA512:$TARGET_PAGE_SIZE" "" "$SCRIPT_DIR/bionic16k.patch" "$0")')
    replace_once(p,
        'meson setup "$BUILD_OUTPUT" "$SOURCE_DIR" --prefix /usr --libdir lib \\\n'
        '        --buildtype release -Dc_args=-DBIONIC_PAGE_SIZE=16384 \\\n'
        '        -Dcpp_args=-DBIONIC_PAGE_SIZE=16384 \\\n'
        '        -Dc_link_args=-Wl,-z,max-page-size=65536 \\\n'
        '        -Dcpp_link_args=-Wl,-z,max-page-size=65536',
        'meson setup "$BUILD_OUTPUT" "$SOURCE_DIR" --prefix /usr --libdir lib \\\n'
        '        --buildtype release "-Dc_args=-DBIONIC_PAGE_SIZE=$TARGET_PAGE_SIZE" \\\n'
        '        "-Dcpp_args=-DBIONIC_PAGE_SIZE=$TARGET_PAGE_SIZE" \\\n'
        '        -Dc_link_args=-Wl,-z,max-page-size=65536 \\\n'
        '        -Dcpp_link_args=-Wl,-z,max-page-size=65536')
    replace_once(p, 'echo "Building native ARM64 bionic loader with 16 KiB pages in $SOURCE_DIR"',
        'echo "Building native ARM64 bionic loader with $TARGET_PAGE_SIZE-byte pages in $SOURCE_DIR"')

    p = root / "build-support/android/build-atl.sh"
    replace_once(p, 'SOURCE_DIR="$BUILD_DIR/android_translation_layer-$COMMIT"',
        'TARGET_PAGE_SIZE="$DARKZ_TARGET_PAGE_SIZE"\n'
        'case "$TARGET_PAGE_SIZE" in 4096|16384) ;; *) echo "invalid DARKZ_TARGET_PAGE_SIZE" >&2; exit 2 ;; esac\n'
        'SOURCE_DIR="$BUILD_DIR/android_translation_layer-$COMMIT-$TARGET_PAGE_SIZE"')
    replace_once(p,
        'INPUT_KEY=$("$SCRIPT_DIR/native-tool" source-key "$SOURCE_SHA512" "$ART_RUNTIME" "$0"',
        'INPUT_KEY=$("$SCRIPT_DIR/native-tool" source-key "$SOURCE_SHA512:$TARGET_PAGE_SIZE" "$ART_RUNTIME" "$0"')

    # Tar archives retain their upstream top-level directory names. The
    # per-page-size SOURCE_DIR values above are intentionally distinct, so
    # move each freshly extracted source tree into the selected target path.
    for relative, extracted_name, label in [
        ("build-support/android/build-art.sh", "art_standalone", "ART"),
        ("build-support/android/build-bionic.sh", "bionic_translation", "Bionic"),
        ("build-support/android/build-atl.sh", "android_translation_layer", "ATL"),
    ]:
        builder = root / relative
        replace_once(
            builder,
            '    tar -xzf "$SOURCE_ARCHIVE" -C "$BUILD_DIR"',
            '    tar -xzf "$SOURCE_ARCHIVE" -C "$BUILD_DIR"\\n'
            f'    EXTRACTED_DIR="$BUILD_DIR/{extracted_name}-$COMMIT"\\n'
            '    if [ -d "$EXTRACTED_DIR" ] && [ ! -d "$SOURCE_DIR" ]; then mv "$EXTRACTED_DIR" "$SOURCE_DIR"; fi\\n'
            f'    [ -d "$SOURCE_DIR" ] || {{ echo "{label} source directory missing after extraction" >&2; exit 1; }}',
        )

    p = root / "build-support/android/androidhost/files.v"
    replace_once(p, 'pub fn check_elf(path string, required bool) ! {',
        'pub fn android_target_page_size() !u64 {\n'
        '\tvalue := os.getenv("DARKZ_TARGET_PAGE_SIZE")\n'
        '\treturn match value {\n'
        "\t\t'4096' { u64(4096) }\n"
        "\t\t'16384' { u64(16384) }\n"
        '\t\telse { return error("DARKZ_TARGET_PAGE_SIZE must be 4096 or 16384") }\n'
        '\t}\n'
        '}\n\n'
        'pub fn check_elf(path string, required bool) ! {')
    replace_once(p, '\tmut loads := 0\n\tfor index in 0 .. int(count) {',
        '\tpage_size := android_target_page_size()!\n\tmut loads := 0\n\tfor index in 0 .. int(count) {')
    replace_once(p, 'memory_size > ~u64(0) - address || address % 16384 != file_offset % 16384 {',
        'memory_size > ~u64(0) - address || address % page_size != file_offset % page_size {')
    old_path_error = "return error('ART overlay ELF cannot load with 16 KiB pages: " + DOLLAR + "{path}')"
    replace_once(p, old_path_error, "return error('Android overlay ELF cannot load with target page-size alignment')")

    p = root / "build-support/android/androidhost/advanced_probe.v"
    replace_once(p, '\tmut loads := 0\n\tfor index := u64(0); index < count; index++ {',
        '\tpage_size := android_target_page_size()!\n\tmut loads := 0\n\tfor index := u64(0); index < count; index++ {')
    replace_once(p, 'if align < 16384 || offset % 16384 != address % 16384 {',
        'if align < page_size || offset % page_size != address % page_size {')
    replace_once(p, "return ProbeExit{'fixture native library cannot load with 16 KiB pages'}",
        "return ProbeExit{'fixture native library cannot load with selected page size'}")
    replace_once(p, "'-Wl,-z,max-page-size=16384', '-I' + jni,",
        "'-Wl,-z,max-page-size=' + page_size.str(), '-I' + jni,")
    replace_once(p, 'native_command := if split {',
        '\tpage_size := android_target_page_size()!\n\tnative_command := if split {')

    p = root / "build-support/android/androidhost/runtime.v"
    replace_once(p, '\tpatch  string\n\tflag   string',
        '\tpatch     string\n\tpage_size u64\n\tflag      string')
    replace_once(p, 'fn runtime_policy(bionic bool, atl bool) RuntimePolicy {',
        'fn runtime_policy(bionic bool, atl bool, page_size u64) RuntimePolicy {')
    replace_once(p,
        "return RuntimePolicy{'ATL', 'aa80e7405436fb4b442b7c90abefd2d526f8543a', '20c1ce3890d416099fd446d299eb58069ee41d38c1a412e2e331b91c07aca9f1', '3e274fd63f3eec25fd83efddc8c5135c494bb978c0a481a75ca703779e63a85ffe8d50047d73a29fdf68a4fb08c0c283339517afe8f82214e289b64037e88221', 'atl-configuration.patch', '-Wl,-z,max-page-size=65536'}",
        "return RuntimePolicy{'ATL', 'aa80e7405436fb4b442b7c90abefd2d526f8543a', '20c1ce3890d416099fd446d299eb58069ee41d38c1a412e2e331b91c07aca9f1', '3e274fd63f3eec25fd83efddc8c5135c494bb978c0a481a75ca703779e63a85ffe8d50047d73a29fdf68a4fb08c0c283339517afe8f82214e289b64037e88221', 'atl-configuration.patch', page_size, '-Wl,-z,max-page-size=65536'}")
    replace_once(p,
        "return RuntimePolicy{'Bionic', 'ee37eb21c91409fe0eed833d0a5a0aa6b931bb7b', 'b1b2fa762485c1f33e71c0de6a4cbf4ca7006cfaec9c4c9cc20949393cbf49ef', '713f3a7c147e06781eb60f352d2c801b1b661e52bd33aa627ec1bbcb3587f15af33393f8068d9e341f6869777ac008bee6c8ef8a26f0826049a9fa226dcdbeac', 'bionic16k.patch', '-DBIONIC_PAGE_SIZE=16384'}",
        "return RuntimePolicy{'Bionic', 'ee37eb21c91409fe0eed833d0a5a0aa6b931bb7b', 'b1b2fa762485c1f33e71c0de6a4cbf4ca7006cfaec9c4c9cc20949393cbf49ef', '713f3a7c147e06781eb60f352d2c801b1b661e52bd33aa627ec1bbcb3587f15af33393f8068d9e341f6869777ac008bee6c8ef8a26f0826049a9fa226dcdbeac', 'bionic16k.patch', page_size, '-DBIONIC_PAGE_SIZE=' + page_size.str()}")
    replace_once(p,
        "return RuntimePolicy{'ART', 'e78bf68917bcaaf58fef3960cd88793b3b7f39cc', '2efcaf77d1c3e08dc738b7d1d38ad789b0a0fc729612fb67169d0b2c250b61d7', '75ef56d63dfc7661a7928191441d4672d612b6a8d27c3957764d324e4f622a42c132c34540f6a89556b1971964df8be2eced0b8a599d5a793ab3039cfb9c48a2', 'art16k.patch', '-DART_PAGE_SIZE=16384'}",
        "return RuntimePolicy{'ART', 'e78bf68917bcaaf58fef3960cd88793b3b7f39cc', '2efcaf77d1c3e08dc738b7d1d38ad789b0a0fc729612fb67169d0b2c250b61d7', '75ef56d63dfc7661a7928191441d4672d612b6a8d27c3957764d324e4f622a42c132c34540f6a89556b1971964df8be2eced0b8a599d5a793ab3039cfb9c48a2', 'art16k.patch', page_size, '-DART_PAGE_SIZE=' + page_size.str()}")
    replace_once(p, 'pub fn runtime_constants(support string) map[string]Value {\n\tmut result := map[string]Value{',
        'pub fn runtime_constants(support string) map[string]Value {\n\tpage_size := android_target_page_size() or { u64(16384) }\n\tmut result := map[string]Value{')
    replace_once(p, "'PAGE_SIZE': Value(16384)", "'PAGE_SIZE': Value(page_size)")
    replace_once(p, "\t\tpolicy := runtime_policy(prefix == 'BIONIC_', prefix == 'ATL_')",
        "\t\tpolicy := runtime_policy(prefix == 'BIONIC_', prefix == 'ATL_', page_size)")
    replace_once(p, '\tpolicy := runtime_policy(bionic, atl)',
        '\tpage_size := android_target_page_size()!\n\tpolicy := runtime_policy(bionic, atl, page_size)')
    replace_once(p, '\tlabel := runtime_policy(bionic, atl).label',
        '\tpage_size := android_target_page_size()!\n\tlabel := runtime_policy(bionic, atl, page_size).label')
    replace_once(p, "!number_equals(field(row, 'page_size'), 16384)",
        "!number_equals(field(row, 'page_size'), page_size)")
    old_runtime_error = "return error('" + DOLLAR + "{label} runtime must be format 1, native ARM64, and built for 16 KiB pages')"
    replace_once(p, old_runtime_error, "return error('Runtime must match selected DARKZ target page size')")
    old_flag_error = "return error('" + DOLLAR + "{label} runtime manifest is missing its 16 KiB compiler flag')"
    replace_once(p, old_flag_error, "return error('Runtime manifest is missing its page-size compiler flag')")

    # Avoid V's private imported C.sigset_t type while preserving the
    # 128-byte Linux POSIX sigset_t ABI used by posix_spawnattr_setsigdefault.
    probe_build = root / "build-support/android/androidhost/probe_build.v"
    spawn_header = root / "build-support/android/androidhost/probe_spawn_abi.h"
    header_anchor = "#endif\n\n#endif\n"
    header_helpers = """#endif

static inline int vinix_probe_sigemptyset(void *set) {
    return sigemptyset((sigset_t *)set);
}
static inline int vinix_probe_sigaddset(void *set, int signal_number) {
    return sigaddset((sigset_t *)set, signal_number);
}

#endif
"""
    replace_once(spawn_header, header_anchor, header_helpers)
    replace_once(probe_build, 'fn C.posix_spawn(&i32, &char, voidptr, voidptr, &&char, &&char) i32',
        'struct ProbeSigSet { words [16]u64 }\n\n'
        'fn C.vinix_probe_sigemptyset(voidptr) int\n'
        'fn C.vinix_probe_sigaddset(voidptr, int) int\n'
        'fn C.posix_spawn(&i32, &char, voidptr, voidptr, &&char, &&char) i32')
    replace_once(
        probe_build,
        "\t\tmut defaults := C.sigset_t{}\n"
        "\t\tC.sigemptyset(&defaults)\n\t\tC.sigaddset(&defaults, C.SIGPIPE)\n"
        "\t\tif C.VINIX_PROBE_SIGXFZ != 0 { C.sigaddset(&defaults, C.VINIX_PROBE_SIGXFZ) }\n"
        "\t\tif C.VINIX_PROBE_SIGXFSZ != 0 { C.sigaddset(&defaults, C.VINIX_PROBE_SIGXFSZ) }",
        "\t\tmut defaults := ProbeSigSet{}\n"
        "\t\tC.vinix_probe_sigemptyset(&defaults)\n\t\tC.vinix_probe_sigaddset(&defaults, C.SIGPIPE)\n"
        "\t\tif C.VINIX_PROBE_SIGXFZ != 0 { C.vinix_probe_sigaddset(&defaults, C.VINIX_PROBE_SIGXFZ) }\n"
        "\t\tif C.VINIX_PROBE_SIGXFSZ != 0 { C.vinix_probe_sigaddset(&defaults, C.VINIX_PROBE_SIGXFSZ) }")
 
    p = root / "tests/native-android-tools/androidtools/build_metadata.v"
    replace_once(p, 'fn builder_elf(data []u8, path string, kind string) ! {',
        'fn target_page_size() !u64 {\n'
        '\tvalue := os.getenv("DARKZ_TARGET_PAGE_SIZE")\n'
        '\treturn match value {\n'
        "\t\t'4096' { u64(4096) }\n"
        "\t\t'16384' { u64(16384) }\n"
        '\t\telse { return error("DARKZ_TARGET_PAGE_SIZE must be 4096 or 16384") }\n'
        '\t}\n'
        '}\n\n'
        'fn builder_elf(data []u8, path string, kind string) ! {')
    replace_once(p, '\tmut loads := 0\n\tfor index := u64(0); index < count; index++ {',
        '\tpage_size := target_page_size()!\n\tmut loads := 0\n\tfor index := u64(0); index < count; index++ {')
    replace_once(p,
        "memory_size > u64(0xffffffffffffffff) - address || address % 16384 != file_offset % 16384 { return error(label + ': output cannot load with 16 KiB pages: ' + path) }",
        "memory_size > u64(0xffffffffffffffff) - address || address % page_size != file_offset % page_size { return error(label + ': output cannot load with selected page-size alignment: ' + path) }")
    replace_once(p,
        "\tmut manifest := map[string]ah.Value{'format': ah.Value(1), 'architecture': ah.Value('aarch64'), 'page_size': ah.Value(16384),",
        "\tpage_size := target_page_size()!\n\tmut manifest := map[string]ah.Value{'format': ah.Value(1), 'architecture': ah.Value('aarch64'), 'page_size': ah.Value(page_size),")
    replace_once(p,
        "manifest['build_flags'] = ah.Value(['-DART_PAGE_SIZE=16384', 'ART_BUILD_HOST_DEBUG=false'].map(ah.Value(it)))",
        "manifest['build_flags'] = ah.Value(['-DART_PAGE_SIZE=' + page_size.str(), 'ART_BUILD_HOST_DEBUG=false'].map(ah.Value(it)))")
    replace_once(p,
        "manifest['build_flags'] = ah.Value(['-DBIONIC_PAGE_SIZE=16384', '-Wl,-z,max-page-size=65536'].map(ah.Value(it)))",
        "manifest['build_flags'] = ah.Value(['-DBIONIC_PAGE_SIZE=' + page_size.str(), '-Wl,-z,max-page-size=65536'].map(ah.Value(it)))")

    p = root / "tests/native-android-tools/androidtools/runtime_stage.v"
    replace_once(p,
        "\tif manifest !is map[string]ah.Value { return false }\n\trow := manifest.object()\n\tif field_text(row, 'architecture') != 'aarch64' || os.read_file(runtime + '/architecture')!.trim_space() != 'aarch64' || field_text(row, 'execution') != 'native' || !boothost.receipt_equal(ah.field(row, 'page_size'), ah.Value(16384)) || field_text(row, 'runtime_prefix') != runtime_prefix { return false }",
        "\tif manifest !is map[string]ah.Value { return false }\n\trow := manifest.object()\n\tpage_size := target_page_size()!\n\tif field_text(row, 'architecture') != 'aarch64' || os.read_file(runtime + '/architecture')!.trim_space() != 'aarch64' || field_text(row, 'execution') != 'native' || !boothost.receipt_equal(ah.field(row, 'page_size'), ah.Value(page_size)) || field_text(row, 'runtime_prefix') != runtime_prefix { return false }")
    replace_once(p,
        "\tfor name, value in {'runtime_prefix': ah.Value(runtime_prefix), 'execution': ah.Value('native'), 'page_size': ah.Value(16384), 'art': art,",
        "\tpage_size := target_page_size()!\n\tfor name, value in {'runtime_prefix': ah.Value(runtime_prefix), 'execution': ah.Value('native'), 'page_size': ah.Value(page_size), 'art': art,")

    # The Roblox staging receipt must validate against the same target page size.
    roblox = root / "tests/native-android-run/androidrun/roblox.v"
    replace_once(
        roblox,
        "'page_size':      ah.Value(16384)",
        "'page_size':      ah.Value(ah.android_target_page_size()!)",
    )
    replace_once(
        roblox,
        "'page_size':                       ah.Value(16384)",
        "'page_size':                       ah.Value(ah.android_target_page_size()!)",
    )

    # The launch surface is the R36S panel, not Vinix desktop's 1280x720.
    launcher = root / "build-support/roblox/run-roblox"
    replace_once(launcher, "[ -x /usr/bin/run-android ] \\\n    || { echo 'run-roblox: native Android runtime launcher is missing' >&2; exit 127; }",
        'runtime="${VINIX_ANDROID_ROOT:-/opt/vinix-android-aarch64}"' + chr(10) +
        'loader="$runtime/lib/ld-musl-aarch64.so.1"' + chr(10) +
        'native_launcher="$runtime/usr/bin/run-android"' + chr(10) +
        '[ -x "$loader" ] && [ -x "$native_launcher" ] || { echo "run-roblox: private musl loader or run-android wrapper is missing" >&2; exit 127; }')
    replace_once(launcher,
        'exec /usr/bin/run-android "$apk" -l com/roblox/client/startup/ActivitySplash -w 1280 -h 720 "$@"',
        'exec "$loader" --library-path "$runtime/lib:$runtime/usr/lib:$runtime/usr/lib/art:$runtime/usr/lib/art/native-ws:$runtime/usr/lib/java/dex/art/natives" "$native_launcher" "$apk" -l com/roblox/client/startup/ActivitySplash -w 640 -h 480 "$@"')

    client_launcher = root / "build-support/roblox/run-roblox-client"
    replace_once(client_launcher, 'exec /usr/bin/run-roblox "$apk" "$@"',
        'runtime="${VINIX_ANDROID_ROOT:-/opt/vinix-android-aarch64}"' + chr(10) +
        'exec "$runtime/usr/bin/run-roblox" "$apk" "$@"')


    print(f"Applied DARKZ-AR {page}-byte page-size patch to Vinix {PIN}")

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source-root", type=pathlib.Path, required=True)
    ap.add_argument("--page-size", type=int, required=True, choices=(4096, 16384))
    args = ap.parse_args()
    try:
        patch(args.source_root.resolve(), args.page_size)
    except (OSError, PatchError) as exc:
        print(f"patch-vinix-page-size: {exc}", file=sys.stderr)
        return 2
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
