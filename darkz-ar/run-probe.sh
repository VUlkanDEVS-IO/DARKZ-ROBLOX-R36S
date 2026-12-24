#!/bin/sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
PROBE="$ROOT/bin/darkz-ar-r36s-probe"
REPORT_DIR="\${DARKZ_AR_REPORT_DIR:-$ROOT/reports}"
mkdir -p "$REPORT_DIR"
if [ ! -x "$PROBE" ]; then
  echo "DARKZ-AR: ARM64 probe missing or not executable: $PROBE" >&2
  exit 127
fi
REPORT="$REPORT_DIR/r36s-platform-$(date +%Y%m%d-%H%M%S 2>/dev/null || echo latest).txt"
"$PROBE" | tee "$REPORT"
echo
echo "DARKZ-AR: report saved to $REPORT"
