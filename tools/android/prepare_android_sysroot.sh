#!/usr/bin/env bash
set -euo pipefail

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
SYSROOT="${1:-$PWD/out/android-rootfs}"
IMAGE="$SDK_ROOT/system-images/android-35/default/arm64-v8a/system.img"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SPARSE_CONVERTER="$SCRIPT_DIR/sparse_image.py"
GPT_EXTRACTOR="$SCRIPT_DIR/extract_gpt_partition.py"
LP_EXTRACTOR="$SCRIPT_DIR/extract_logical_partition.py"
WORK="$PWD/out/android-image-work"

for tool in debugfs unzip file; do
  command -v "$tool" >/dev/null || { echo "Missing required tool: $tool" >&2; exit 2; }
done
if ! command -v qemu-aarch64 >/dev/null && ! command -v qemu-aarch64-static >/dev/null; then
  echo "Missing required tool: qemu-aarch64 or qemu-aarch64-static" >&2
  exit 2
fi
[[ -f "$IMAGE" ]] || { echo "Android 35 ARM64 system image not found: $IMAGE" >&2; exit 2; }

rm -rf "$SYSROOT" "$WORK"
mkdir -p "$SYSROOT/system" "$SYSROOT/apex" "$WORK"

materialize_image() {
  local input="$1" output="$2"
  python3 "$SPARSE_CONVERTER" "$input" "$output" 2>/dev/null || cp --reflink=auto "$input" "$output"
}

extract_filesystem() {
  local image="$1" destination="$2" log="$3"
  mkdir -p "$destination"
  local desc
  desc="$(file -b "$image")"
  echo "Filesystem: $image :: $desc"
  case "$desc" in
    *ext4*|*ext2*|*ext3*)
      debugfs -R "rdump / $destination" "$image" >"$log" 2>&1 || {
        cat "$log" >&2
        return 1
      }
      ;;
    *EROFS*)
      command -v fsck.erofs >/dev/null || { echo "fsck.erofs missing (install erofs-utils)" >&2; return 1; }
      fsck.erofs --extract="$destination" "$image" >"$log" 2>&1 || {
        cat "$log" >&2
        return 1
      }
      ;;
    *)
      echo "Unsupported Android filesystem image: $desc" >&2
      return 1
      ;;
  esac
}

echo "[1/3] Expanding Android 15 ARM64 system image"
materialize_image "$IMAGE" "$WORK/system.disk.raw"
SYSTEM_FS="$WORK/system.disk.raw"
SYSTEM_DESC="$(file -b "$SYSTEM_FS")"
case "$SYSTEM_DESC" in
  *ext4*|*ext2*|*ext3*|*EROFS*)
    ;;
  *)
    echo "System image is a partitioned disk: $SYSTEM_DESC"
    if python3 "$GPT_EXTRACTOR" "$SYSTEM_FS" "$WORK/system.partition.raw" --label system >"$WORK/gpt-system.log" 2>&1; then
      SYSTEM_FS="$WORK/system.partition.raw"
    else
      cat "$WORK/gpt-system.log"
      echo "No direct GPT system partition; extracting super and decoding liblp metadata."
      python3 "$GPT_EXTRACTOR" "$SYSTEM_FS" "$WORK/super.partition.raw" --label super
      python3 "$LP_EXTRACTOR" "$WORK/super.partition.raw" "$WORK/system.logical.raw" --partition system
      SYSTEM_FS="$WORK/system.logical.raw"
    fi
    ;;
esac
SYSTEM_TREE="$WORK/system-tree"
extract_filesystem "$SYSTEM_FS" "$SYSTEM_TREE" "$WORK/system-extract.log"

# Modern Android SDK images use system-as-root: the system partition contains
# a top-level /system directory and is mounted at /. Older layouts contain the
# /system payload directly and must be placed under the /system mountpoint.
if [[ -d "$SYSTEM_TREE/system/bin" || -d "$SYSTEM_TREE/system/apex" ]]; then
  echo "Detected system-as-root image; placing filesystem root at QEMU root."
  cp -a "$SYSTEM_TREE/." "$SYSROOT/"
else
  echo "Detected legacy system partition layout; placing contents at /system."
  cp -a "$SYSTEM_TREE/." "$SYSROOT/system/"
fi

echo "[2/4] Expanding optional Android logical partitions that may hold APEX packages"
if [[ -f "$WORK/super.partition.raw" ]]; then
  for logical in system_ext product vendor; do
    logical_image="$WORK/$logical.logical.raw"
    if python3 "$LP_EXTRACTOR" "$WORK/super.partition.raw" "$logical_image" --partition "$logical" >"$WORK/$logical-lp.log" 2>&1; then
      extract_filesystem "$logical_image" "$SYSROOT/$logical" "$WORK/$logical-extract.log" || {
        echo "Optional partition $logical could not be expanded."
        cat "$WORK/$logical-extract.log" >&2
      }
    else
      echo "Optional logical partition $logical is absent or unavailable."
      cat "$WORK/$logical-lp.log"
    fi
  done
fi

echo "[3/4] Locating and extracting isolated Android runtime APEX modules"
for module in com.android.runtime com.android.art com.android.i18n com.android.conscrypt com.android.tzdata; do
  out="$SYSROOT/apex/$module"
  mkdir -p "$out"
  flat=""
  package=""
  for root in "$SYSROOT/system" "$SYSROOT/system_ext" "$SYSROOT/product" "$SYSROOT/vendor"; do
    [[ -d "$root" ]] || continue
    if [[ -z "$flat" ]]; then
      flat="$(find -L "$root" -type d \( -name "$module" -o -name "$module@*" \) -print -quit 2>/dev/null || true)"
    fi
    if [[ -z "$package" ]]; then
      package="$(find "$root" -type f \( -name "$module.apex" -o -name "$module.capex" -o -name "$module@*.apex" -o -name "$module@*.capex" \) -print -quit 2>/dev/null || true)"
    fi
  done

  if [[ -n "$flat" ]]; then
    echo "Using flattened APEX directory: $flat"
    cp -a "$flat/." "$out/"
    continue
  fi

  [[ -n "$package" ]] || {
    echo "Required APEX not found: $module" >&2
    echo "APEX-related paths under extracted partitions:" >&2
    for root in "$SYSROOT/system" "$SYSROOT/system_ext" "$SYSROOT/product" "$SYSROOT/vendor"; do
      [[ -d "$root" ]] && find -L "$root" -maxdepth 5 \( -iname '*apex*' -o -iname '*runtime*' -o -iname '*art*' \) -print 2>/dev/null | head -n 160 >&2
    done
    exit 3
  }
  echo "Using APEX package: $package"
  apex="$WORK/$module.apex"
  if [[ "$package" == *.capex ]]; then
    unzip -p "$package" original_apex > "$apex"
  else
    cp "$package" "$apex"
  fi
  payload="$WORK/$module.payload"
  unzip -p "$apex" apex_payload.img > "$payload"
  [[ -s "$payload" ]] || { echo "APEX payload missing: $module" >&2; exit 3; }
  payload_raw="$WORK/$module.payload.raw"
  materialize_image "$payload" "$payload_raw"
  extract_filesystem "$payload_raw" "$out" "$WORK/$module-extract.log"
done

echo "[4/4] Validating runtime layout"
# The linker is part of the runtime APEX. SDK system images do not always
# materialize the /system/bin/linker64 compatibility symlink. QEMU resolves
# the ELF PT_INTERP from the rootfs, so recreate this Android mount-time link.
mkdir -p "$SYSROOT/system/bin"
if [[ -L "$SYSROOT/system/bin/linker64" ]] && ! [[ -e "$SYSROOT/system/bin/linker64" ]]; then
  echo "Replacing dangling system/bin/linker64 symlink: $(readlink "$SYSROOT/system/bin/linker64")"
  rm "$SYSROOT/system/bin/linker64"
fi
if [[ ! -e "$SYSROOT/system/bin/linker64" ]]; then
  # Relative link stays within the extracted rootfs when validated on the host
  # and resolves to /apex/com.android.runtime/bin/linker64 inside Android.
  ln -s ../../apex/com.android.runtime/bin/linker64 "$SYSROOT/system/bin/linker64"
fi
LINKER="$SYSROOT/system/bin/linker64"
[[ -e "$LINKER" ]] || { echo "Resolved linker64 path is still missing: $LINKER -> $(readlink "$LINKER")" >&2; exit 4; }

# Android init normally mounts the runtime APEX and exports its Bionic libraries
# through /system/lib64. Recreate those compatibility links in this rootfs.
mkdir -p "$SYSROOT/system/lib64"
for lib in libc.so libdl.so libm.so libdl_android.so; do
  source="../../apex/com.android.runtime/lib64/bionic/$lib"
  link="$SYSROOT/system/lib64/$lib"
  if [[ -L "$link" ]] && ! [[ -e "$link" ]]; then rm "$link"; fi
  if [[ ! -e "$link" ]]; then ln -s "$source" "$link"; fi
  [[ -e "$link" ]] || { echo "Could not resolve Bionic library link: /system/lib64/$lib -> $(readlink "$link")" >&2; exit 6; }
done
for lib in libc++.so libbase.so liblzma.so libprocinfo.so libunwindstack.so; do
  source="../../apex/com.android.runtime/lib64/$lib"
  link="$SYSROOT/system/lib64/$lib"
  if [[ -L "$link" ]] && ! [[ -e "$link" ]]; then rm "$link"; fi
  if [[ ! -e "$link" ]]; then ln -s "$source" "$link"; fi
done
if [[ ! -e "$LINKER" ]]; then
  LINKER="$SYSROOT/apex/com.android.runtime/bin/linker64"
fi
[[ -e "$LINKER" ]] || { echo "Android 64-bit linker not found" >&2; exit 4; }
find "$SYSROOT/apex/com.android.art/bin" -maxdepth 1 \( -type f -o -type l \) 2>/dev/null | sort > "$WORK/art-binaries.txt"
DALVIK="$(find "$SYSROOT/apex/com.android.art/bin" "$SYSROOT/system/bin" \( -type f -o -type l \) 2>/dev/null | grep -E '/dalvikvm64?$' | head -n1 || true)"
[[ -n "$DALVIK" ]] || { echo "ART dalvikvm binary not found in ART APEX" >&2; cat "$WORK/art-binaries.txt"; exit 5; }

mkdir -p "$SYSROOT/data/local/tmp" "$SYSROOT/dev"
for spec in "null:1:3" "zero:1:5" "random:1:8" "urandom:1:9"; do
  IFS=: read -r node major minor <<< "$spec"
  if [[ ! -e "$SYSROOT/dev/$node" ]]; then sudo mknod -m 666 "$SYSROOT/dev/$node" c "$major" "$minor"; fi
done

{
  echo "system_image=android-35;default;arm64-v8a"
  echo "linker=$LINKER"
  echo "dalvikvm=$DALVIK"
  echo "linker64_symlink=$(readlink "$SYSROOT/system/bin/linker64" || true)"
  echo "system_lib64_core:"
  for lib in libc.so libdl.so libm.so libdl_android.so libc++.so libbase.so liblog.so libandroid.so; do
    if [[ -e "$SYSROOT/system/lib64/$lib" ]]; then
      ls -l "$SYSROOT/system/lib64/$lib"
    fi
  done
  echo "runtime_apex_lib64:"
  find "$SYSROOT/apex/com.android.runtime/lib64" -maxdepth 3 -type f -o -type l 2>/dev/null | sort | head -n 100
  echo "runtime_apex=$SYSROOT/apex/com.android.runtime"
  echo "art_apex=$SYSROOT/apex/com.android.art"
  echo "system_framework=$SYSROOT/system/framework"
  echo "boot_images:"
  find "$SYSROOT/system/framework" "$SYSROOT/apex/com.android.art" -type f \( -name boot.art -o -name core.art \) -print | sort
  echo "art_boot_jars:"
  find "$SYSROOT/apex/com.android.art/javalib" "$SYSROOT/apex/com.android.i18n/javalib" "$SYSROOT/apex/com.android.conscrypt/javalib" -maxdepth 1 -type f -name '*.jar' -print 2>/dev/null | sort
} | tee "$WORK/runtime-manifest.txt"

mkdir -p "$PWD/out"
cp "$WORK/runtime-manifest.txt" "$PWD/out/android-runtime-manifest.txt"
echo "ANDROID_SYSROOT_READY=$SYSROOT"
