#!/bin/sh
# DARKZ Roblox R36S launcher - diagnostic scaffold.
set -eu
PORT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/roblox" 2>/dev/null && pwd)"
APK="$PORT_DIR/apk/Roblox.apk"
RUNTIME="$PORT_DIR/bin/roblox-runtime"
mkdir -p "$PORT_DIR/logs" "$PORT_DIR/cache" "$PORT_DIR/data"
LOG="$PORT_DIR/logs/launcher.log"
exec >>"$LOG" 2>&1
echo "=== DARKZ ROBLOX / R36S ==="
date 2>/dev/null || true
echo "Kernel: $(uname -a 2>/dev/null || echo unknown)"
ARCH="$(uname -m 2>/dev/null || echo unknown)"
echo "Machine: $ARCH"
grep -E 'MemTotal|MemAvailable' /proc/meminfo 2>/dev/null || true
case "$ARCH" in
  aarch64|arm64) ;;
  *) echo "[ERROR] Expected ARM64; detected: $ARCH"; exit 20 ;;
esac
if [ ! -f "$APK" ]; then
  echo "[ERROR] Official APK missing: $APK"
  echo "Place a legally obtained, unmodified ARM64 APK at roblox/apk/Roblox.apk."
  exit 21
fi
if [ ! -x "$RUNTIME" ]; then
  echo "[BLOCKED] Compatible Android runtime is not implemented yet."
  echo "APK requires ART, Android framework, Bionic and system services."
  echo "ArkOS uses Linux/glibc; copying .so files does not bridge this gap."
  exit 22
fi
exec "$RUNTIME" --apk "$APK" --data "$PORT_DIR/data" --cache "$PORT_DIR/cache" "$@"