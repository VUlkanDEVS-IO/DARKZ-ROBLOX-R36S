#!/bin/sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
HOST="$ROOT/bin/darkz-luau-host"
BOOTSTRAP="$ROOT/compat/bootstrap.luau"
SCRIPT_PATH="${1:-$ROOT/examples/compat-smoke.luau}"
MEMORY_LIMIT_MB="${DARKZ_MEMORY_LIMIT_MB:-64}"
EXECUTION_LIMIT_MS="${DARKZ_EXECUTION_LIMIT_MS:-5000}"

if [ ! -x "$HOST" ]; then
    echo "DARKZ: ARM64 runtime not found or not executable: $HOST" >&2
    exit 127
fi
if [ ! -f "$BOOTSTRAP" ]; then
    echo "DARKZ: compatibility bootstrap is missing: $BOOTSTRAP" >&2
    exit 2
fi
if [ ! -f "$SCRIPT_PATH" ]; then
    echo "DARKZ: script file not found: $SCRIPT_PATH" >&2
    exit 2
fi

exec "$HOST" "$BOOTSTRAP" "$SCRIPT_PATH" "$MEMORY_LIMIT_MB" "$EXECUTION_LIMIT_MS"
