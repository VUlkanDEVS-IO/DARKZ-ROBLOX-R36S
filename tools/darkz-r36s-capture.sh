#!/bin/sh
# DARKZ-AR R36S capture. Read-only apart from output under /tmp.
set -eu
OUT="${1:-/tmp/darkz-r36s-capture}"
mkdir -p "$OUT"
REPORT="$OUT/report.txt"
: > "$REPORT"
echo "DARKZ-AR R36S CAPTURE" >> "$REPORT"
date >> "$REPORT" 2>&1 || true
uname -a >> "$REPORT" 2>&1 || true
for f in /proc/cpuinfo /proc/meminfo /etc/os-release; do
  echo "\n### $f" >> "$REPORT"
  cat "$f" >> "$REPORT" 2>&1 || true
done
echo "\n### FILESYSTEM" >> "$REPORT"; df -h >> "$REPORT" 2>&1 || true
echo "\n### GLIBC" >> "$REPORT"; (ldd --version || true) >> "$REPORT" 2>&1
echo "\n### DYNAMIC LINKER" >> "$REPORT"; (ls -l /lib/ld-linux* /lib/ld-* /usr/lib/ld-linux* 2>/dev/null || true) >> "$REPORT" 2>&1
echo "\n### LINKER CACHE" >> "$REPORT"; (ldconfig -p 2>/dev/null || true) >> "$REPORT" 2>&1
echo "\n### GRAPHICS DEVICES" >> "$REPORT"; (ls -l /dev/mali* /dev/dri/* /dev/fb* 2>/dev/null || true) >> "$REPORT" 2>&1
echo "\n### GPU SYSFS" >> "$REPORT"; (find /sys/class/misc /sys/devices/platform -maxdepth 5 \( -iname '*mali*' -o -iname '*gpu*' \) -print 2>/dev/null || true) >> "$REPORT" 2>&1
echo "\n### GPU DRIVER LOG" >> "$REPORT"; (dmesg 2>/dev/null | grep -iE 'mali|gpu|panfrost|kbase|drm|egl|vulkan' | tail -n 300 || true) >> "$REPORT" 2>&1
echo "\n### GRAPHICS TOOLS" >> "$REPORT"
for x in eglinfo es2_info glxinfo kmsprint modetest vulkaninfo; do command -v "$x" 2>/dev/null || true; done >> "$REPORT"
if command -v eglinfo >/dev/null 2>&1; then echo "\n### EGLINFO" >> "$REPORT"; eglinfo >> "$REPORT" 2>&1 || true; fi
echo "\n### GRAPHICS LIBRARIES" >> "$REPORT"
(find /lib /usr/lib -maxdepth 3 \( -name 'libEGL.so*' -o -name 'libGLES*.so*' -o -name '*mali*.so*' -o -name 'libvulkan.so*' -o -name 'libgbm.so*' -o -name 'libdrm.so*' \) -print 2>/dev/null || true) >> "$REPORT" 2>&1
echo "\n### GRAPHICS HEADERS" >> "$REPORT"
(find /usr/include -maxdepth 3 \( -iname '*egl*' -o -iname '*gles*' -o -iname '*gbm*' -o -iname '*drm*' \) -print 2>/dev/null || true) >> "$REPORT" 2>&1
ARCHIVE="$OUT/arkos-runtime-sysroot.tar.gz"
PATHS=""
for p in lib usr/lib usr/include etc/ld.so.conf etc/ld.so.conf.d etc/os-release; do [ ! -e "/$p" ] || PATHS="$PATHS $p"; done
if command -v tar >/dev/null 2>&1 && [ -n "$PATHS" ]; then
  # shellcheck disable=SC2086
  tar -czf "$ARCHIVE" -C / $PATHS 2>>"$REPORT" || echo "WARN: archive incomplete" >> "$REPORT"
else echo "WARN: tar unavailable or paths missing" >> "$REPORT"; fi
echo "Capture complete: $OUT" >> "$REPORT"
echo "Report: $REPORT"
[ ! -f "$ARCHIVE" ] || echo "Archive: $ARCHIVE"
