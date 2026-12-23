#!/bin/sh
# DARKZ Roblox runtime launcher for ArkOS / R36S.
# Install this file and the sibling roblox/ folder under /roms/ports/.
set -eu

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
PORT="$ROOT/roblox"
RUNTIME="$PORT/runtime"
BIN="$PORT/bin"
APK_DIR="$PORT/apk"
DATA="$PORT/data"
LOGS="$PORT/logs"
REPORTS="$PORT/reports"
LOG="$LOGS/launcher.log"

mkdir -p "$DATA" "$LOGS" "$REPORTS" "$PORT/cache" "$DATA/home" "$DATA/runtime" "$DATA/xdg-data"
chmod 700 "$DATA" "$LOGS" "$DATA/home" "$DATA/runtime" "$DATA/xdg-data"
: > "$LOG"

say() {
    printf '%s\n' "$*" | tee -a "$LOG"
}

probe() {
    PROBE="$BIN/darkz-ar-r36s-probe"
    [ -x "$PROBE" ] || {
        say "DARKZ-AR: platform probe binary missing: $PROBE"
        return 1
    }
    REPORT="$REPORTS/r36s-platform-$(date +%Y%m%d-%H%M%S 2>/dev/null || echo latest).txt"
    "$PROBE" > "$REPORT" 2>&1 || {
        cat "$REPORT"
        return 1
    }
    cat "$REPORT"
    say "DARKZ-AR: platform report saved to $REPORT"
}

list_controls() {
    INPUT="$BIN/darkz-ar-evdev-vni1"
    [ -x "$INPUT" ] || { say "DARKZ-AR: input bridge missing"; return 1; }
    "$INPUT" --list | tee "$REPORTS/evdev-devices.txt"
}

audio_test() {
    LOADER="$RUNTIME/lib/ld-musl-aarch64.so.1"
    AUDIO="$BIN/darkz-ar-alsa-probe"
    [ -x "$LOADER" ] || { say "DARKZ-AR: private musl loader missing"; return 1; }
    [ -x "$AUDIO" ] || { say "DARKZ-AR: ALSA probe missing"; return 1; }
    ALSA_CONFIG_DIR="$RUNTIME/usr/share/alsa" ALSA_PLUGIN_DIR="$RUNTIME/usr/lib/alsa-lib" \\\n        "$LOADER" --library-path "$RUNTIME/lib:$RUNTIME/usr/lib" "$AUDIO" --tone 2>&1 | tee -a "$LOG"
}

capture_controls() {
    INPUT="$BIN/darkz-ar-evdev-vni1"
    [ -x "$INPUT" ] || { say "DARKZ-AR: input bridge missing"; return 1; }
    DEV="\${DARKZ_GAMEPAD_DEV:-}"
    if [ -z "$DEV" ]; then
        list_controls >/dev/null
        DEV="$(awk -F '\t' '$3 == "gamepad=yes" { print $1; exit }' "$REPORTS/evdev-devices.txt")"
    fi
    [ -n "$DEV" ] || { say "DARKZ-AR: no readable gamepad found; set DARKZ_GAMEPAD_DEV"; return 1; }
    say "Press the R36S buttons and move both sticks. Press Ctrl-C to stop capture."
    exec "$INPUT" --device "$DEV" --capture 2>&1 | tee "$REPORTS/controls-capture.log"
}

usage() {
    cat <<EOF
DARKZ Roblox for ArkOS / R36S

Usage:
  roblox.sh                 Start Roblox from apk/base.apk and apk/config.arm64_v8a.apk
  roblox.sh --diagnostics   Read-only kernel, GPU, Wi-Fi, input and storage report
  roblox.sh --list-controls List detected Linux input devices
  roblox.sh --capture-controls Capture physical button/axis codes
  roblox.sh --audio-test    Play a short, quiet 440 Hz ALSA test tone
  roblox.sh --help          Show this help

APK files are user-supplied and must be an unchanged, matching ARM64 pair.
EOF
}

case "\${1:-run}" in
    --help|-h) usage; exit 0 ;;
    --diagnostics) probe; exit $? ;;
    --list-controls) list_controls; exit $? ;;
    --capture-controls) capture_controls; exit $? ;;
    --audio-test) audio_test; exit $? ;;
    run|"") ;;
    *) usage >&2; exit 2 ;;
esac

ARCH="$(uname -m 2>/dev/null || echo unknown)"
case "$ARCH" in
    aarch64|arm64) ;;
    *) say "DARKZ-AR: expected ARM64, detected $ARCH"; exit 20 ;;
esac

LOADER="$RUNTIME/lib/ld-musl-aarch64.so.1"
NATIVE="$RUNTIME/usr/bin/run-android-native"
ROBLOX="$RUNTIME/usr/bin/run-roblox"
INPUT="$BIN/darkz-ar-evdev-vni1"
PRESENTER="$BIN/darkz-ar-fbdev-surface"
PROBE="$BIN/darkz-ar-r36s-probe"
BASE="$APK_DIR/base.apk"
SPLIT="$APK_DIR/config.arm64_v8a.apk"

for required in "$LOADER" "$NATIVE" "$ROBLOX" "$INPUT" "$PRESENTER" "$PROBE"; do
    [ -x "$required" ] || { say "DARKZ-AR: required executable missing: $required"; exit 21; }
done
[ -r "$BASE" ] || {
    say "DARKZ-AR: missing APK: $BASE"
    say "Place your unchanged base.apk in roblox/apk/ and the matching ARM64 split as config.arm64_v8a.apk."
    exit 22
}
[ -r "$SPLIT" ] || {
    say "DARKZ-AR: missing ARM64 split: $SPLIT"
    say "Roblox must use a matching base.apk and config.arm64_v8a.apk from the same release."
    exit 23
}

# Capture live target facts before starting the runtime. This never changes Wi-Fi.
probe || say "DARKZ-AR: diagnostic probe returned an error; continuing only if required devices exist."
list_controls || true

GAMEPAD="\${DARKZ_GAMEPAD_DEV:-}"
if [ -z "$GAMEPAD" ]; then
    GAMEPAD="$(awk -F '\t' '$3 == "gamepad=yes" { print $1; exit }' "$REPORTS/evdev-devices.txt" 2>/dev/null || true)"
fi
[ -n "$GAMEPAD" ] || {
    say "DARKZ-AR: no gamepad device found under /dev/input. Use --list-controls and set DARKZ_GAMEPAD_DEV=/dev/input/eventN."
    exit 24
}
[ -r "$GAMEPAD" ] || {
    say "DARKZ-AR: cannot read input device $GAMEPAD"
    exit 25
}

# Runtime state lives entirely under the port folder, never in ArkOS system paths.
FIFO="$DATA/input.vni1"
SURFACE="$DATA/surface.vsf1"
rm -f "$FIFO" "$SURFACE"
mkfifo "$FIFO"
VINIX_ANDROID_ROOT="$RUNTIME"
VINIX_SURFACE_PATH="$SURFACE"
VINIX_SURFACE_WIDTH=640
VINIX_SURFACE_HEIGHT=480
ANDROID_APP_DATA_DIR="$DATA/android"
VINIX_ROBLOX_APK="$BASE"
VINIX_ROBLOX_SPLIT_APKS="$SPLIT"
HOME="$DATA/home"
XDG_DATA_HOME="$DATA/xdg-data"
XDG_RUNTIME_DIR="$DATA/runtime"
export VINIX_ANDROID_ROOT VINIX_SURFACE_PATH VINIX_SURFACE_WIDTH VINIX_SURFACE_HEIGHT
export ANDROID_APP_DATA_DIR VINIX_ROBLOX_APK VINIX_ROBLOX_SPLIT_APKS
export HOME XDG_DATA_HOME XDG_RUNTIME_DIR
export VINIX_ANDROID_STACK_KB="\${DARKZ_ANDROID_STACK_KB:-16384}"

APP_PID=""
INPUT_PID=""
PRESENTER_PID=""
cleanup() {
    [ -z "$INPUT_PID" ] || kill "$INPUT_PID" 2>/dev/null || true
    [ -z "$PRESENTER_PID" ] || kill "$PRESENTER_PID" 2>/dev/null || true
    [ -z "$APP_PID" ] || kill "$APP_PID" 2>/dev/null || true
    [ -z "$INPUT_PID" ] || wait "$INPUT_PID" 2>/dev/null || true
    [ -z "$PRESENTER_PID" ] || wait "$PRESENTER_PID" 2>/dev/null || true
    [ -z "$APP_PID" ] || wait "$APP_PID" 2>/dev/null || true
    rm -f "$FIFO" "$SURFACE"
}
trap cleanup EXIT HUP INT TERM

say "DARKZ-AR: launching native Android runtime"
say "Target: ARM64; framebuffer: 640x480; runtime page size is checked by its build receipt"
say "Gamepad: $GAMEPAD"
say "APK: $BASE"
say "Split: $SPLIT"
say "No ArkOS system files, Wi-Fi settings or GPU drivers will be modified."

"$PRESENTER" --surface "$SURFACE" --timeout 90 >> "$LOG" 2>&1 &
PRESENTER_PID=$!

# The native Android launcher reads VNI1 records from stdin. The FIFO joins the
# gamepad producer and app consumer without an X11 or Wayland session.
"$ROBLOX" "$BASE" --split-apk "$SPLIT" < "$FIFO" >> "$LOG" 2>&1 &
APP_PID=$!

"$INPUT" --device "$GAMEPAD" --output-fd 1 > "$FIFO" 2>> "$LOG" &
INPUT_PID=$!

set +e
wait "$APP_PID"
STATUS=$?
set -e
APP_PID=""
say "DARKZ-AR: native Android launcher exited with status $STATUS"
exit "$STATUS"
