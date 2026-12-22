
#!/usr/bin/env bash
set -Eeuo pipefail
WORKSPACE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$WORKSPACE/out"
GSI_ZIP="$RUNNER_TEMP/darkz-gsi-cache/aosp-arm64-cp4a.zip"
ROOT="$RUNNER_TEMP/darkz-android17-userspace"
SYSTEM_SPARSE="$ROOT/system.img"
SYSTEM_RAW="$ROOT/system.raw.img"
SYSTEM_MOUNT="$ROOT/system"
APEX_IMAGES="$ROOT/apex-images"
DATA_DIR="$ROOT/data"
BIONIC_BIN="$OUT/native/darkz-bionic-smoke"
DEX_FILE="$OUT/dex/classes.dex"
GSI_SHA256="d7a143cd766466469078c68bad82ab4e97d0276b4c6da5059875692108ce98db"

mkdir -p "$OUT" "$ROOT" "$SYSTEM_MOUNT" "$APEX_IMAGES" "$DATA_DIR"
: > "$OUT/bionic-linker.log"
: > "$OUT/art-runtime.log"
REPORT="$OUT/runtime-report.md"
bionic_status="NOT_RUN"
art_status="NOT_RUN"

cleanup() {
  set +e
  for target in /bionic/lib64/libdl.so /bionic/lib64/libm.so /bionic/lib64/libc.so /bionic/bin/linker64; do
    sudo umount -lf "$target" >/dev/null 2>&1
  done
  for module in com.android.adbd com.android.neuralnetworks com.android.tethering com.android.os.statsd com.android.conscrypt com.android.tzdata com.android.i18n com.android.art com.android.runtime; do
    sudo umount -lf "/apex/$module" >/dev/null 2>&1
  done
  sudo umount -lf /linkerconfig >/dev/null 2>&1
  sudo umount -lf /data >/dev/null 2>&1
  sudo umount -lf /system_ext >/dev/null 2>&1
  sudo umount -lf /system >/dev/null 2>&1
  if mountpoint -q "$SYSTEM_MOUNT"; then sudo umount -lf "$SYSTEM_MOUNT" >/dev/null 2>&1; fi
}
trap cleanup EXIT

fail() {
  echo "ERROR: $*" | tee -a "$OUT/bionic-linker.log" >&2
  exit 1
}
[ -s "$GSI_ZIP" ] || fail "Official AOSP GSI archive not found at $GSI_ZIP"
[ -s "$BIONIC_BIN" ] || fail "Bionic test executable missing: $BIONIC_BIN"
chmod +x "$BIONIC_BIN"
[ -s "$DEX_FILE" ] || fail "DEX test payload missing: $DEX_FILE"
echo "$GSI_SHA256  $GSI_ZIP" | sha256sum --check - || fail "GSI SHA-256 mismatch"

echo "[1/5] Extracting the GSI system image"
python3 - "$GSI_ZIP" "$SYSTEM_SPARSE" <<'PY'
import sys, zipfile
from pathlib import Path
archive, destination = Path(sys.argv[1]), Path(sys.argv[2])
with zipfile.ZipFile(archive) as z:
    candidates = [n for n in z.namelist() if n.endswith("/system.img") or n == "system.img"]
    if not candidates:
        raise SystemExit("GSI ZIP contains no system.img")
    member = min(candidates, key=len)
    print(f"Using {member}; uncompressed bytes={z.getinfo(member).file_size}")
    with z.open(member) as src, destination.open("wb") as dst:
        while True:
            block = src.read(1024 * 1024)
            if not block:
                break
            dst.write(block)
PY
file "$SYSTEM_SPARSE" | tee -a "$OUT/bionic-linker.log"
python3 "$WORKSPACE/tools/android_sparse.py" "$SYSTEM_SPARSE" "$SYSTEM_RAW" | tee -a "$OUT/bionic-linker.log"
file "$SYSTEM_RAW" | tee -a "$OUT/bionic-linker.log"

echo "[2/5] Mounting the system partition"
sudo mount -t ext4 -o loop,ro,noload "$SYSTEM_RAW" "$SYSTEM_MOUNT" \
  || fail "Could not mount GSI system.img as ext4"
echo "System image mounted; linker validation follows after runtime APEX extraction."

echo "[3/5] Extracting and mounting Bionic/ART APEX modules"
python3 "$WORKSPACE/tools/extract_android_apex.py" \
  --system-apex-dir "$SYSTEM_MOUNT" \
  --output-dir "$APEX_IMAGES" \
  --modules com.android.runtime com.android.art com.android.i18n com.android.tzdata com.android.conscrypt com.android.os.statsd com.android.tethering com.android.neuralnetworks com.android.adbd \
  | tee -a "$OUT/bionic-linker.log"

for target in /system /apex /data /linkerconfig; do
  if mountpoint -q "$target"; then fail "Refusing to replace existing mount at $target"; fi
done
sudo mkdir -p /system /apex /data
for module in com.android.runtime com.android.art com.android.i18n com.android.tzdata com.android.conscrypt com.android.os.statsd com.android.tethering com.android.neuralnetworks com.android.adbd; do
  module_dir="$APEX_IMAGES/$module"
  image="$module_dir/apex_payload.raw.img"
  flat_marker="$module_dir/flattened-source.txt"
  target="/apex/$module"
  sudo mkdir -p "$target"
  if [ -s "$image" ]; then
    sudo mount -t ext4 -o loop,ro,noload "$image" "$target" \
      || fail "Could not mount APEX payload for $module"
  elif [ -s "$flat_marker" ]; then
    source_dir="$(cat "$flat_marker")"
    [ -d "$source_dir" ] || fail "Flattened APEX source missing for $module: $source_dir"
    sudo mount --bind "$source_dir" "$target" \
      || fail "Could not bind flattened APEX tree for $module"
  else
    fail "No archive payload or flattened APEX tree staged for $module"
  fi
done

[ -x /apex/com.android.runtime/bin/linker64 ] || fail "Runtime APEX does not contain bin/linker64"
echo "[3b/5] Creating Android init Bionic bind mounts"
sudo mkdir -p /bionic/bin /bionic/lib64
sudo touch /bionic/bin/linker64
for libname in libc.so libm.so libdl.so; do sudo touch "/bionic/lib64/$libname"; done
sudo mount --bind /apex/com.android.runtime/bin/linker64 /bionic/bin/linker64 \
  || fail "Cannot bind runtime linker to /bionic/bin/linker64"
for libname in libc.so libm.so libdl.so; do
  source="/apex/com.android.runtime/lib64/bionic/$libname"
  [ -e "$source" ] || fail "Runtime APEX Bionic library missing: $source"
  sudo mount --bind "$source" "/bionic/lib64/$libname" \
    || fail "Cannot bind runtime Bionic library: $libname"
done
echo "[4/5] Binding Android absolute paths for native Linux ARM64 execution"
[ -d "$SYSTEM_MOUNT/system" ] || fail "GSI system-as-root image has no top-level system/ directory"
sudo mount --bind "$SYSTEM_MOUNT/system" /system
if [ -d "$SYSTEM_MOUNT/system/system_ext" ]; then
  sudo mkdir -p /system_ext
  sudo mount --bind "$SYSTEM_MOUNT/system/system_ext" /system_ext
fi
sudo mount --bind "$DATA_DIR" /data
mkdir -p "$DATA_DIR/dalvik-cache" "$DATA_DIR/local/tmp" "$DATA_DIR/misc/apexdata/com.android.art"
chmod -R u+rwX "$DATA_DIR"

echo "[4b/5] Generating isolated ART linker namespaces"
mkdir -p "$ROOT/linkerconfig"
cat > "$ROOT/linkerconfig/ld.config.txt" <<'EOF'
# DARKZ ART smoke configuration based on the AOSP ART APEX ld.config.txt.
# Test-only: this is not a production Android policy.
dir.art = /apex/com.android.art/bin/

[art]
additional.namespaces = system,conscrypt,art,neuralnetworks,adbd

# dalvikvm starts in the default namespace; actual ART libraries live in art.
namespace.default.isolated = true
namespace.default.links = art,system,adbd
namespace.default.link.art.allow_all_shared_libs = true
namespace.default.link.system.allow_all_shared_libs = true
namespace.default.link.adbd.shared_libs = libadbconnection_client.so

# ART APEX libraries have their own namespace and delegate platform libs to system.
namespace.art.isolated = true
namespace.art.visible = true
namespace.art.search.paths = /apex/com.android.art/lib64
namespace.art.permitted.paths = /data:/system/framework:/apex/com.android.art/javalib:/system/lib64:/apex/com.android.runtime/lib64/bionic
namespace.art.links = system,neuralnetworks,adbd
namespace.art.link.system.allow_all_shared_libs = true
namespace.art.link.neuralnetworks.shared_libs = libneuralnetworks.so
namespace.art.link.adbd.shared_libs = libadbconnection_client.so

# Platform system namespace owns the one shared copy of Bionic libc/libm/libdl.
namespace.system.isolated = true
namespace.system.visible = true
namespace.system.search.paths = /system/lib64:/system_ext/lib64:/data/darkz-loader/lib64:/apex/com.android.tethering/lib64:/apex/com.android.os.statsd/lib64
namespace.system.permitted.paths = /apex/com.android.runtime/lib64/bionic:/data:/apex
namespace.system.links = art
namespace.system.link.art.shared_libs = libandroidicu.so:libdexfile_external.so:libdexfiled_external.so:libicui18n.so:libicuuc.so:libnativebridge.so:libnativehelper.so:libnativeloader.so:libpac.so

# Conscrypt APEX namespace.
namespace.conscrypt.isolated = true
namespace.conscrypt.visible = true
namespace.conscrypt.search.paths = /apex/com.android.conscrypt/lib64
namespace.conscrypt.permitted.paths = /system/lib64:/data
namespace.conscrypt.links = art,system
namespace.conscrypt.link.art.shared_libs = libandroidio.so
namespace.conscrypt.link.system.shared_libs = libc.so:libm.so:libdl.so:liblog.so

# Neural Networks APEX namespace.
namespace.neuralnetworks.isolated = true
namespace.neuralnetworks.visible = true
namespace.neuralnetworks.search.paths = /apex/com.android.neuralnetworks/lib64
namespace.neuralnetworks.permitted.paths = /system/lib64:/data
namespace.neuralnetworks.links = system
namespace.neuralnetworks.link.system.shared_libs = libc.so:libcgrouprc.so:libdl.so:liblog.so:libm.so:libnativewindow.so:libneuralnetworks_packageinfo.so:libsync.so:libvndksupport.so

# ADB daemon APEX namespace.
namespace.adbd.isolated = true
namespace.adbd.visible = true
namespace.adbd.search.paths = /apex/com.android.adbd/lib64
namespace.adbd.links = system
namespace.adbd.link.system.shared_libs = libc.so:libm.so:libdl.so:liblog.so
EOF
sudo mkdir -p /linkerconfig
sudo mount --bind "$ROOT/linkerconfig" /linkerconfig
echo "Generated isolated linker config:" | tee -a "$OUT/bionic-linker.log"
sed -n '1,8p' /linkerconfig/ld.config.txt | tee -a "$OUT/bionic-linker.log"

echo "Android system-as-root mapping: $SYSTEM_MOUNT/system -> /system" | tee -a "$OUT/bionic-linker.log"
echo "[3c/5] Building a writable merged Bionic library view under /data"
MERGED_LIB_DIR=/data/darkz-loader/lib64
mkdir -p "$MERGED_LIB_DIR"
MERGED_LIB_COUNT=0
for root in \
  /apex/com.android.art/lib64 \
  /apex/com.android.runtime/lib64/bionic \
  /apex/com.android.runtime/lib64 \
  /apex/com.android.i18n/lib64 \
  /apex/com.android.conscrypt/lib64 \
  /apex/com.android.os.statsd/lib64 \
  /apex/com.android.tethering/lib64 \
  /apex/com.android.neuralnetworks/lib64 \
  /apex/com.android.adbd/lib64 \
  /system/lib64 \
  /system_ext/lib64; do
  [ -d "$root" ] || continue
  while IFS= read -r -d "" library; do
    name="$(basename "$library")"
    case "$name" in libc.so|libm.so|libdl.so) continue ;; esac
    destination="$MERGED_LIB_DIR/$name"
    if [ ! -e "$destination" ] && [ ! -L "$destination" ]; then
      ln -s "$library" "$destination"
      MERGED_LIB_COUNT=$((MERGED_LIB_COUNT + 1))
    fi
  done < <(find "$root" -name "*.so" -print0 2>/dev/null)
done
echo "Merged library symlinks created: $MERGED_LIB_COUNT"
ls -l "$MERGED_LIB_DIR/libartpalette.so" 2>/dev/null || true
echo "Scanning Android shared libraries for the isolated loader path:"
find /system /system_ext /apex -name "*.so" -printf "%h\n" 2>/dev/null | sort -u > "$ROOT/android-lib-dirs.txt" || true
ANDROID_NATIVE_LIB_DIRS="$(paste -sd: "$ROOT/android-lib-dirs.txt")"
DARKZ_LD_LIBRARY_PATH="/data/darkz-loader/lib64:/bionic/lib64:/system/lib64:/system_ext/lib64:/apex/com.android.runtime/lib64/bionic:/apex/com.android.runtime/lib64:/apex/com.android.art/lib64:/apex/com.android.i18n/lib64:/apex/com.android.conscrypt/lib64:$ANDROID_NATIVE_LIB_DIRS"
echo "libartpalette locations:" | tee -a "$OUT/bionic-linker.log"
find /system /system_ext /apex -name libartpalette.so -print 2>/dev/null | tee -a "$OUT/bionic-linker.log" || true
echo "Android shared-library directories: $(wc -l < "$ROOT/android-lib-dirs.txt")" | tee -a "$OUT/bionic-linker.log"
echo "Bionic runtime mounts:" | tee -a "$OUT/bionic-linker.log"
for path in /bionic/bin/linker64 /bionic/lib64/libc.so /bionic/lib64/libm.so /bionic/lib64/libdl.so /system/bin/linker64 /system/etc/ld.config.txt /apex/com.android.art/bin/dalvikvm /apex/com.android.art/bin/dalvikvm64; do
  if [ -L "$path" ]; then echo "$path -> $(readlink "$path")" | tee -a "$OUT/bionic-linker.log";
  elif [ -e "$path" ]; then ls -ld "$path" | tee -a "$OUT/bionic-linker.log";
  else echo "$path: MISSING" | tee -a "$OUT/bionic-linker.log"; fi
done
echo "Host arch: $(uname -m)" | tee -a "$OUT/bionic-linker.log"
echo "Host kernel: $(uname -r)" | tee -a "$OUT/bionic-linker.log"
echo "Android linker: $(readlink -f /apex/com.android.runtime/bin/linker64)" | tee -a "$OUT/bionic-linker.log"
for path in /system/lib64/libc.so /system/lib64/libm.so /system/lib64/libdl.so; do
  echo "$path -> $(readlink -f "$path" || true)" | tee -a "$OUT/bionic-linker.log"
done
for config in /system/etc/ld.config.arm64-v8a.txt /system/etc/ld.config.txt /apex/com.android.runtime/etc/ld.config.txt /apex/com.android.art/etc/ld.config.txt; do
  if [ -f "$config" ]; then echo "linker config present: $config" | tee -a "$OUT/bionic-linker.log"; fi
done
readelf -l "$BIONIC_BIN" | grep -F "/bionic/bin/linker64" | tee -a "$OUT/bionic-linker.log"
if env ANDROID_ROOT=/system ANDROID_RUNTIME_ROOT=/apex/com.android.runtime ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata LD_LIBRARY_PATH="$DARKZ_LD_LIBRARY_PATH" "$BIONIC_BIN" >>"$OUT/bionic-linker.log" 2>&1; then
  bionic_status="PASS"
else
  bionic_rc=$?
  bionic_status="FAIL (exit $bionic_rc)"
fi
cat "$OUT/bionic-linker.log"

echo "ART dependency diagnostics:" | tee -a "$OUT/art-runtime.log"
echo "liblog candidates in mounted system and APEX trees:" | tee -a "$OUT/art-runtime.log"
find /system /apex -name liblog.so -print 2>/dev/null | tee -a "$OUT/art-runtime.log" || true
for path in /system/lib64/liblog.so /system/lib64/bootstrap/liblog.so /apex/com.android.os.statsd/lib64/liblog.so /apex/com.android.runtime/lib64/liblog.so /apex/com.android.runtime/lib64/bionic/liblog.so; do
  if [ -L "$path" ]; then echo "$path -> $(readlink "$path")" | tee -a "$OUT/art-runtime.log";
  elif [ -e "$path" ]; then ls -l "$path" | tee -a "$OUT/art-runtime.log";
  else echo "$path: MISSING" | tee -a "$OUT/art-runtime.log"; fi
done
echo "[5/5] Launching ART dalvikvm with the generated DEX"
DALVIKVM=""
for candidate in \
  /apex/com.android.art/bin/dalvikvm \
  /apex/com.android.art/bin/dalvikvm64 \
  /system/bin/dalvikvm \
  /system/bin/dalvikvm64; do
  if [ -x "$candidate" ]; then DALVIKVM="$candidate"; break; fi
done
if [ -z "$DALVIKVM" ]; then
  echo "No dalvikvm executable found in system or ART APEX" > "$OUT/art-runtime.log"
  art_status="NOT_AVAILABLE"
else
  ART_LIB=/apex/com.android.art/lib64/libart.so
  ART_BOOT_IMAGE=""
  for candidate in /system/framework/arm64/core.art /system/framework/arm64/boot.art; do
    if [ -s "$candidate" ]; then ART_BOOT_IMAGE="$candidate"; break; fi
  done
  if [ -z "$ART_BOOT_IMAGE" ]; then
    ART_BOOT_IMAGE="$(find /system/framework -maxdepth 3 -type f \( -path "*/arm64/core.art" -o -path "*/arm64/boot.art" \) -print -quit)"
  fi
  if [ ! -s "$ART_LIB" ]; then
    echo "ART JNI provider missing: $ART_LIB" > "$OUT/art-runtime.log"
    art_status="NOT_AVAILABLE"
  elif [ -z "$ART_BOOT_IMAGE" ] || [ ! -s "$ART_BOOT_IMAGE" ]; then
    echo "ART boot image missing: $ART_BOOT_IMAGE" > "$OUT/art-runtime.log"
    art_status="NOT_AVAILABLE"
  else
    BOOTCLASSPATH="/apex/com.android.art/javalib/core-oj.jar:/apex/com.android.art/javalib/core-libart.jar:/apex/com.android.art/javalib/okhttp.jar:/apex/com.android.art/javalib/bouncycastle.jar:/apex/com.android.art/javalib/apache-xml.jar:/apex/com.android.i18n/javalib/core-icu4j.jar:/apex/com.android.conscrypt/javalib/conscrypt.jar"
    echo "Detected boot images:"
    find /system/framework -maxdepth 3 -type f \( -name core.art -o -name boot.art \) -print || true
    echo "Boot class path JAR availability:"
    oldifs="$IFS"; IFS=:; for jar in $BOOTCLASSPATH; do [ -s "$jar" ] && echo "OK $jar" || echo "MISSING $jar"; done; IFS="$oldifs"
    {
      echo "dalvikvm=$DALVIKVM"
      echo "ART JNI provider=$ART_LIB"
      echo "ART boot image=$ART_BOOT_IMAGE"
      echo "BOOTCLASSPATH=$BOOTCLASSPATH"
      echo "ART JNI provider DT_NEEDED:"
      readelf -d "$ART_LIB" | grep NEEDED || true
      echo "dalvikvm DT_NEEDED:"
      readelf -d "$DALVIKVM" | grep NEEDED || true
      env ANDROID_ROOT=/system ANDROID_DATA=/data ANDROID_ART_ROOT=/apex/com.android.art ANDROID_RUNTIME_ROOT=/apex/com.android.runtime ANDROID_I18N_ROOT=/apex/com.android.i18n ANDROID_TZDATA_ROOT=/apex/com.android.tzdata BOOTCLASSPATH="$BOOTCLASSPATH" LD_USE_LOAD_BIAS=1 PATH="/system/bin:$PATH" LD_LIBRARY_PATH="$DARKZ_LD_LIBRARY_PATH" ANDROID_LOG_TAGS="*:e" /bionic/bin/linker64 "$DALVIKVM" "-XXlib:$ART_LIB" -Xnorelocate "-Ximage:$ART_BOOT_IMAGE" "-Xbootclasspath:$BOOTCLASSPATH" -cp "$DEX_FILE" org.darkz.feasibility.ArtSmoke
    } >"$OUT/art-runtime.log" 2>&1
    art_rc=$?
    if [ "$art_rc" -eq 0 ]; then art_status="PASS"; else art_status="FAIL (exit $art_rc)"; fi
  fi
fi
cat "$OUT/art-runtime.log"

{
  echo "# DARKZ isolated Android userspace report"
  echo
  echo "- GSI: Android 17 QPR2 AOSP ARM64, CP4A.261205.010"
  echo "- GSI SHA-256: $GSI_SHA256"
  echo "- Execution CPU: $(uname -m) (native ARM64; no QEMU)"
  echo "- Host kernel: $(uname -r) (not the R36S kernel)"
  echo "- Android system partition: mounted read-only"
  echo "- APEX modules: com.android.runtime, com.android.art, com.android.i18n, com.android.tzdata, com.android.conscrypt, com.android.os.statsd, com.android.tethering, com.android.neuralnetworks, com.android.adbd"
  echo "- Bionic linker smoke: $bionic_status"
  echo "- ART DEX execution: $art_status"
  echo
  echo "This test does not boot Android, emulate Android Framework services, test Mali/GLES, or prove compatibility with the R36S kernel."
} > "$REPORT"
echo "Bionic: $bionic_status"
echo "ART: $art_status"
[ "$bionic_status" = "PASS" ] && [ "$art_status" = "PASS" ] || exit 1
