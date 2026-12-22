#!/usr/bin/env bash
set -euo pipefail
SYSROOT="${1:?sysroot path required}"
ELF="${2:?Bionic ELF path required}"
DEX="${3:?DEX path required}"
REPORT="${4:-$PWD/out/android-runtime-report.txt}"
QEMU="$(command -v qemu-aarch64 || command -v qemu-aarch64-static)"
DALVIK="$SYSROOT/apex/com.android.art/bin/dalvikvm64"
if [[ ! -e "$DALVIK" ]]; then DALVIK="$SYSROOT/system/bin/dalvikvm64"; fi
[[ -e "$DALVIK" ]] || { echo "dalvikvm64 executable not found" >&2; exit 10; }

mkdir -p "$(dirname "$REPORT")" "$SYSROOT/data/local/tmp/darkz-art-data/dalvik-cache/arm64"
DEX_GUEST=/data/local/tmp/darkz-art-smoke.dex
cp "$DEX" "$SYSROOT$DEX_GUEST"
: > "$REPORT"

echo "=== BIONIC ARM64 / LINKER64 ===" | tee -a "$REPORT"
readelf -l "$ELF" | grep -E 'INTERP|Requesting program interpreter' | tee -a "$REPORT"
readelf -d "$ELF" | grep -E 'NEEDED|SONAME' | tee -a "$REPORT" || true
readelf -l "$ELF" | grep -q '/system/bin/linker64'
ANDROID_ROOT=/system ANDROID_RUNTIME_ROOT=/apex/com.android.runtime \
LD_LIBRARY_PATH=/system/lib64:/apex/com.android.runtime/lib64/bionic \
  "$QEMU" -L "$SYSROOT" "$ELF" 2>&1 | tee -a "$REPORT"
grep -q "RESULT: Android/Bionic executable reached main()" "$REPORT"
grep -q "pointer_bits=64" "$REPORT"
grep -q "libc_dlsym_getpid=PASS" "$REPORT"

echo "=== ART VERSION / ARM64 ===" | tee -a "$REPORT"
ANDROID_ROOT=/system ANDROID_DATA=/data/local/tmp/darkz-art-data \
ANDROID_ART_ROOT=/apex/com.android.art ANDROID_RUNTIME_ROOT=/apex/com.android.runtime \
ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata \
LD_LIBRARY_PATH=/system/lib64:/apex/com.android.art/lib64:/apex/com.android.i18n/lib64:/apex/com.android.conscrypt/lib64:/apex/com.android.runtime/lib64:/apex/com.android.runtime/lib64/bionic LD_USE_LOAD_BIAS=1 \
"$QEMU" -L "$SYSROOT" "$DALVIK" -showversion 2>&1 | tee -a "$REPORT"

BOOT_IMAGE_HOST="$(find "$SYSROOT/system/framework" -type f \( -name boot.art -o -name core.art \) -print | head -n1)"
[[ -n "$BOOT_IMAGE_HOST" ]] || { echo "Boot image not found under system/framework" | tee -a "$REPORT"; exit 20; }
BOOT_IMAGE_GUEST="/system/framework/${BOOT_IMAGE_HOST#"$SYSROOT/system/framework/"}"
BOOT_CP="/apex/com.android.art/javalib/core-oj.jar:/apex/com.android.art/javalib/core-libart.jar:/apex/com.android.art/javalib/okhttp.jar:/apex/com.android.art/javalib/bouncycastle.jar:/apex/com.android.art/javalib/apache-xml.jar:/apex/com.android.i18n/javalib/core-icu4j.jar:/apex/com.android.conscrypt/javalib/conscrypt.jar"

echo "=== ART DEX EXECUTION ===" | tee -a "$REPORT"
echo "boot_image=$BOOT_IMAGE_GUEST" | tee -a "$REPORT"
ANDROID_ROOT=/system ANDROID_DATA=/data/local/tmp/darkz-art-data \
ANDROID_ART_ROOT=/apex/com.android.art ANDROID_RUNTIME_ROOT=/apex/com.android.runtime \
ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata \
LD_LIBRARY_PATH=/system/lib64:/apex/com.android.art/lib64:/apex/com.android.i18n/lib64:/apex/com.android.conscrypt/lib64:/apex/com.android.runtime/lib64:/apex/com.android.runtime/lib64/bionic LD_USE_LOAD_BIAS=1 ANDROID_LOG_TAGS='*:w' \
"$QEMU" -L "$SYSROOT" "$DALVIK" -XXlib:libart.so -Xnorelocate \
  "-Ximage:$BOOT_IMAGE_GUEST" "-Xbootclasspath:$BOOT_CP" \
  "-Xbootclasspath-locations:$BOOT_CP" -XjdwpProvider:none \
  -cp "$DEX_GUEST" org.darkz.feasibility.ArtSmoke 2>&1 | tee -a "$REPORT"
grep -q "DARKZ ART DEX SMOKE TEST" "$REPORT"
grep -q "checksum=150015000" "$REPORT"
grep -q "vm_name=Dalvik" "$REPORT"
echo "RESULT: Bionic linker and ART ARM64 smoke tests passed under QEMU user-mode." | tee -a "$REPORT"
