#!/bin/sh
# DARKZ ROBLOX R36S launcher for ArkOS EmulationStation Ports.
set -u
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT="$SCRIPT_DIR/DARKZ-ROBLOX"
BIN="$ROOT/bin/darkz-r36s"
BOOTSTRAP="$ROOT/compat/bootstrap.luau"
DEMO="$ROOT/examples/darkz-roblox-demo.luau"
LOG="$ROOT/darkz_r36s_log.txt"
mkdir -p "$ROOT/logs" "$ROOT/cache" 2>/dev/null || true
: > "$LOG"
exec >>"$LOG" 2>&1

echo "============================================================"
echo "DARKZ ROBLOX R36S v1.0-BETA1"
date 2>/dev/null || true
echo "Kernel: $(uname -a 2>/dev/null || echo unknown)"
echo "Architecture: $(uname -m 2>/dev/null || echo unknown)"
echo "--- Memory ---"
grep -E 'MemTotal|MemAvailable|MemFree' /proc/meminfo 2>/dev/null || true
echo "--- Display / GPU nodes ---"
for node in /dev/dri/card* /dev/fb*; do [ -e "$node" ] && ls -l "$node"; done
echo "--- SDL2 libraries ---"
for lib in /usr/lib/libSDL2-2.0.so.0 /usr/lib/aarch64-linux-gnu/libSDL2-2.0.so.0; do [ -e "$lib" ] && ls -l "$lib"; done

ARCH="$(uname -m 2>/dev/null || echo unknown)"
case "$ARCH" in aarch64|arm64) ;; *) echo "[ERROR] Expected ARM64, found $ARCH"; exit 20 ;; esac
if [ ! -x "$BIN" ]; then echo "[ERROR] Runtime missing or not executable: $BIN"; exit 21; fi
if [ ! -s "$BOOTSTRAP" ] || [ ! -s "$DEMO" ]; then echo "[ERROR] Luau bootstrap or demo script missing."; exit 22; fi
cd "$ROOT" || exit 23
echo "--- Starting native Luau + SDL2/GLES runtime ---"
echo "Binary: $BIN"
echo "Bootstrap: $BOOTSTRAP"
echo "Demo: $DEMO"
"$BIN" "$BOOTSTRAP" "$DEMO"
STATUS=$?
echo "[DARKZ] Runtime exited with status $STATUS"
date 2>/dev/null || true
echo "--- Final memory ---"
grep -E 'MemTotal|MemAvailable|MemFree' /proc/meminfo 2>/dev/null || true
exit "$STATUS"
