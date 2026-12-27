#!/bin/sh
# DARKZ Runtime ArkOS launcher with persistent diagnostics.
set -u
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
HOST="$ROOT/bin/darkz-luau-host"
BOOTSTRAP="$ROOT/compat/bootstrap.luau"
DEMO="$ROOT/demo-world.luau"
LOG="$ROOT/darkz_r36s_log.txt"
MEMORY_LIMIT_MB="${DARKZ_MEMORY_LIMIT_MB:-64}"
EXECUTION_LIMIT_MS="${DARKZ_EXECUTION_LIMIT_MS:-15000}"

{
    echo "============================================================"
    echo "DARKZ Runtime - R36S / ArkOS diagnostic"
    date 2>/dev/null || true
    echo "Kernel: $(uname -a 2>&1)"
    echo "Architecture: $(uname -m 2>&1)"
    echo "Memory:"
    if [ -r /proc/meminfo ]; then head -n 8 /proc/meminfo; fi
    if command -v free >/dev/null 2>&1; then free -m; fi
    echo "Framebuffer / graphics nodes:"
    for node in /dev/fb0 /dev/dri/card0 /dev/mali0; do
        [ ! -e "$node" ] || ls -l "$node"
    done
    echo "Runtime binary:"
    if [ -e "$HOST" ]; then
        ls -l "$HOST"
        if command -v file >/dev/null 2>&1; then file "$HOST"; fi
        if command -v ldd >/dev/null 2>&1; then ldd "$HOST" 2>&1 || true; fi
    else
        echo "MISSING: $HOST"
    fi
    echo "============================================================"
} >"$LOG" 2>&1

if [ ! -x "$HOST" ]; then
    echo "[DARKZ] ARM64 runtime missing or not executable: $HOST" | tee -a "$LOG"
    exit 127
fi
if [ ! -f "$BOOTSTRAP" ] || [ ! -f "$DEMO" ]; then
    echo "[DARKZ] bootstrap or demo script missing" | tee -a "$LOG"
    exit 2
fi

echo "[DARKZ] Starting offline Luau scene validation (headless build)." | tee -a "$LOG"
"$HOST" "$BOOTSTRAP" "$DEMO" "$MEMORY_LIMIT_MB" "$EXECUTION_LIMIT_MS" >>"$LOG" 2>&1
STATUS=$?
echo "[DARKZ] Exit status: $STATUS" | tee -a "$LOG"
echo "[DARKZ] Diagnostic log: $LOG"
exit "$STATUS"
