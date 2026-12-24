#!/bin/bash
# Native ARM64 Alpine builder for DARKZ-AR. Never accesses or modifies an R36S.
set -euo pipefail
if [ "$#" -ne 2 ]; then echo "usage: build-vinix-runtime.sh PAGE_SIZE OUTPUT_DIRECTORY" >&2; exit 2; fi
PAGE_SIZE="$1"
OUT_ROOT="$2"
case "$PAGE_SIZE" in 4096|16384) ;; *) echo "PAGE_SIZE must be 4096 or 16384" >&2; exit 2 ;; esac
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
DARKZ_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)"
VINIX_COMMIT="a153aced8f8590c3af3c77f647b009bd2c379ddd"
VLANG_COMMIT="761b7e48d3a5fbf46912f9e0d6552ec386ddf85c"
VINIX_SOURCE="$OUT_ROOT/source"
BUILD_ROOT="$OUT_ROOT/build"
ART_RUNTIME="$OUT_ROOT/art-runtime"
BIONIC_RUNTIME="$OUT_ROOT/bionic-runtime"
ATL_RUNTIME="$OUT_ROOT/atl-runtime"
ROBLOX_BUILD="$BUILD_ROOT/roblox"
PACKAGE="$OUT_ROOT/package"
mkdir -p "$OUT_ROOT"
exec > >(tee -a "$OUT_ROOT/build.log") 2>&1

echo "DARKZ-AR ARM64 runtime build; target_page_size=$PAGE_SIZE"
case "$(uname -s):$(uname -m)" in Linux:aarch64|Linux:arm64) ;; *) echo "ERROR: native ARM64 Linux required" >&2; exit 10 ;; esac
[ -f /etc/alpine-release ] || { echo "ERROR: Alpine/musl build host required" >&2; exit 11; }

export DARKZ_TARGET_PAGE_SIZE="$PAGE_SIZE"
export SOURCE_DATE_EPOCH=1790718764
export VINIX_V_COMPILER="/opt/vlang/v"
printf '%s\n' "https://dl-cdn.alpinelinux.org/alpine/edge/main" "https://dl-cdn.alpinelinux.org/alpine/edge/community" "https://dl-cdn.alpinelinux.org/alpine/edge/testing" > /etc/apk/repositories
apk update
apk add --no-cache bash build-base ca-certificates curl git make patch pkgconf python3 zip libarchive-dev gc-dev bionic_translation-dev bsd-compat-headers expat-dev elfutils-dev icu-dev java-common libbsd-dev libcap-dev libpng-dev libselinux-dev libunwind-dev lz4-dev meson openjdk8-jdk openssl-dev valgrind-dev wolfssl-jni-dev xz-dev zlib-dev vixl-dev alsa-lib-dev android-build-tools art_standalone-dev libandroidfw-dev gtk4.0-dev libgudev-dev libsecret-dev libdrm-dev libportal-dev ffmpeg-dev mesa-dev openxr-dev sqlite-dev vulkan-loader-dev wayland-dev wayland-protocols webkit2gtk-6.0-dev openjdk17-jre-headless
echo "=== Verify libelf pkg-config dependency ==="
pkg-config --exists libelf
pkg-config --modversion libelf
ln -sf /usr/bin/python3 /usr/bin/python
[ -x /usr/lib/jvm/java-8-openjdk/bin/javac ] || { echo "OpenJDK 8 compiler missing" >&2; exit 12; }
JAVA17="/usr/lib/jvm/java-17-openjdk/bin/java"
[ -x "$JAVA17" ] || { echo "OpenJDK 17 missing" >&2; exit 12; }
export PATH="/usr/lib/jvm/java-8-openjdk/bin:$PATH"
export VINIX_ATL_JAVA_D8="$JAVA17"
export JAVA_HOME="/usr/lib/jvm/java-8-openjdk"

gcc --version
gcc -dumpmachine
case "$(gcc -dumpmachine)" in aarch64*musl*) ;; *) echo "native compiler must target AArch64 musl" >&2; exit 13 ;; esac
ln -sf "$(command -v gcc)" /usr/bin/aarch64-linux-musl-gcc
if [ ! -x /opt/vlang/v ]; then
    mkdir -p /opt/vlang
    git clone https://github.com/vlang/v.git /opt/vlang
    git -C /opt/vlang checkout --detach "$VLANG_COMMIT"
    make -C /opt/vlang
fi
/opt/vlang/v version

if [ ! -d "$VINIX_SOURCE/.git" ]; then git clone https://github.com/vinixorg/vinix.git "$VINIX_SOURCE"; fi
git -C "$VINIX_SOURCE" fetch --depth 1 origin "$VINIX_COMMIT"
git -C "$VINIX_SOURCE" checkout --detach "$VINIX_COMMIT"
test "$(git -C "$VINIX_SOURCE" rev-parse HEAD)" = "$VINIX_COMMIT"
test -z "$(git -C "$VINIX_SOURCE" status --porcelain)"

echo "=== Apply DARKZ page-size and native-input adaptations ==="
python3 "$DARKZ_ROOT/darkz-ar/tools/patch_vinix_page_size.py" --source-root "$VINIX_SOURCE" --page-size "$PAGE_SIZE"
python3 "$DARKZ_ROOT/darkz-ar/tools/patch_vinix_r36s.py" --source-root "$VINIX_SOURCE"
python3 "$DARKZ_ROOT/darkz-ar/tools/patch_vinix_splits.py" --source-root "$VINIX_SOURCE"
python3 "$DARKZ_ROOT/darkz-ar/tools/patch_vinix_musl_spawn.py" --source-root "$VINIX_SOURCE"

mkdir -p "$BUILD_ROOT"
cd "$VINIX_SOURCE"
echo "=== Build ART ($PAGE_SIZE byte pages) ==="
./build-support/android/build-art.sh --build-dir "$BUILD_ROOT/art-build" --output "$ART_RUNTIME" --jobs 2
echo "=== Build Bionic ($PAGE_SIZE byte pages) ==="
./build-support/android/build-bionic.sh --build-dir "$BUILD_ROOT/bionic-build" --output "$BIONIC_RUNTIME" --jobs 2
echo "=== Desugar and receipt ART boot class path ==="
./build-support/android/art-bootclasspath --build-dir "$BUILD_ROOT/java-build" --art-runtime "$ART_RUNTIME" --java "$JAVA17"

echo "=== Build ATL / JNI / EGL / GLES layer against finalized ART receipt ==="
./build-support/android/build-atl.sh --build-dir "$BUILD_ROOT/atl-build" --output "$ATL_RUNTIME" --jobs 2 --art-runtime "$ART_RUNTIME" --java "$JAVA17"

export VINIX_ANDROID_ART_RUNTIME="$ART_RUNTIME"
export VINIX_ANDROID_BIONIC_RUNTIME="$BIONIC_RUNTIME"
export VINIX_ANDROID_ATL_RUNTIME="$ATL_RUNTIME"
echo "=== Stage coherent private Android userspace ==="
./scripts/build-android-aarch64.sh --art-runtime "$ART_RUNTIME" --bionic-runtime "$BIONIC_RUNTIME" --atl-runtime "$ATL_RUNTIME"
STAGING="$VINIX_SOURCE/build-aarch64-android/aarch64/staging"
RUNTIME="$STAGING/opt/vinix-android-aarch64"
[ -x "$RUNTIME/lib/ld-musl-aarch64.so.1" ] || { echo "private Android musl loader missing" >&2; exit 20; }
[ -x "$RUNTIME/usr/bin/vinix-android-native" ] || { echo "native Android WS executable missing" >&2; exit 20; }
[ -x "$STAGING/usr/bin/run-android" ] || { echo "run-android APK wrapper missing" >&2; exit 20; }
python3 "$DARKZ_ROOT/darkz-ar/tools/verify_runtime_candidate.py" "$RUNTIME" "$PAGE_SIZE"

echo "=== Stage ALSA runtime provider/config for optional hardware test ==="
mkdir -p "$RUNTIME/usr/lib" "$RUNTIME/usr/lib/alsa-lib" "$RUNTIME/usr/share/alsa"
if [ ! -e "$RUNTIME/usr/lib/libasound.so.2" ]; then
    [ -e /usr/lib/libasound.so.2 ] || { echo "libasound.so.2 is missing from Alpine build host" >&2; exit 22; }
    cp -L /usr/lib/libasound.so.2 "$RUNTIME/usr/lib/libasound.so.2"
fi
if [ -d /usr/lib/alsa-lib ]; then
    cp -an /usr/lib/alsa-lib/. "$RUNTIME/usr/lib/alsa-lib/"
fi
if [ -d /usr/share/alsa ]; then
    cp -an /usr/share/alsa/. "$RUNTIME/usr/share/alsa/"
fi
[ -e "$RUNTIME/usr/lib/libasound.so.2" ] || { echo "ALSA playback provider was not staged" >&2; exit 22; }

echo "=== Build Roblox APK launchers against the exact same runtime ==="
export VINIX_ANDROID_STAGING="$STAGING"
export VINIX_ROBLOX_STAGING="$ROBLOX_BUILD/staging"
./scripts/build-roblox-aarch64.sh --android-staging "$STAGING" --build-dir "$ROBLOX_BUILD"
ROBLOX_STAGE="$ROBLOX_BUILD/staging"
[ -x "$ROBLOX_STAGE/usr/bin/run-roblox" ] || { echo "run-roblox launcher missing" >&2; exit 21; }
[ -x "$ROBLOX_STAGE/usr/bin/run-roblox-client" ] || { echo "run-roblox-client launcher missing" >&2; exit 21; }
sh -n "$ROBLOX_STAGE/usr/bin/run-roblox"
sh -n "$ROBLOX_STAGE/usr/bin/run-roblox-client"
grep -q 'run-android-native' "$ROBLOX_STAGE/usr/bin/run-roblox"
grep -q -- '-w 640 -h 480' "$ROBLOX_STAGE/usr/bin/run-roblox"

echo "=== Build DARKZ ARM64 utilities ==="
mkdir -p "$PACKAGE/roblox/bin" "$PACKAGE/roblox/config" "$PACKAGE/roblox/apk" \
    "$PACKAGE/roblox/data" "$PACKAGE/roblox/cache" "$PACKAGE/roblox/logs" "$PACKAGE/roblox/reports"
cc -O2 -Wall -Wextra -Werror -static "$DARKZ_ROOT/darkz-ar/input/evdev_vni1_bridge.c" -o "$PACKAGE/roblox/bin/darkz-ar-evdev-vni1"
cc -O2 -Wall -Wextra -Werror -static "$DARKZ_ROOT/darkz-ar/surface/fbdev_surface.c" -o "$PACKAGE/roblox/bin/darkz-ar-fbdev-surface"
cc -O2 -Wall -Wextra -Werror "$DARKZ_ROOT/darkz-ar/audio/alsa_probe.c" -lasound -lm -o "$PACKAGE/roblox/bin/darkz-ar-alsa-probe"
cc -O2 -Wall -Wextra -Werror -static "$DARKZ_ROOT/darkz-ar/platform/r36s_probe.c" -o "$PACKAGE/roblox/bin/darkz-ar-r36s-probe"

echo "=== Verify ARM64 helpers and packaged ALSA output ==="
file "$PACKAGE/roblox/bin/"*
readelf -h "$PACKAGE/roblox/bin/darkz-ar-evdev-vni1" | grep -E 'Class:|Machine:'
readelf -h "$PACKAGE/roblox/bin/darkz-ar-fbdev-surface" | grep -E 'Class:|Machine:'
"$RUNTIME/lib/ld-musl-aarch64.so.1" --library-path "$RUNTIME/lib:$RUNTIME/usr/lib" "$PACKAGE/roblox/bin/darkz-ar-alsa-probe" --help

echo "=== Assemble /roms/ports/Roblox ==="
mkdir -p "$PACKAGE/roblox/runtime"
cp -a "$RUNTIME/." "$PACKAGE/roblox/runtime/"
install -m 0755 "$STAGING/usr/bin/run-android" "$PACKAGE/roblox/runtime/usr/bin/run-android"
install -m 0755 "$ROBLOX_STAGE/usr/bin/run-roblox" "$PACKAGE/roblox/runtime/usr/bin/run-roblox"
install -m 0755 "$ROBLOX_STAGE/usr/bin/run-roblox-client" "$PACKAGE/roblox/runtime/usr/bin/run-roblox-client"
install -m 0644 "$DARKZ_ROOT/darkz-ar/config/controls.r36s.json" "$PACKAGE/roblox/config/controls.r36s.json"
install -m 0755 "$DARKZ_ROOT/darkz-ar/ports/roblox.sh" "$PACKAGE/roblox.sh"
install -m 0644 "$DARKZ_ROOT/darkz-ar/README.md" "$PACKAGE/roblox/README-DARKZ-AR.md"
install -m 0644 "$DARKZ_ROOT/darkz-ar/docs/ARKOS-GPU-BACKEND.md" "$PACKAGE/roblox/ARKOS-GPU-BACKEND.md"
install -m 0644 "$DARKZ_ROOT/darkz-ar/docs/R36S-4K-PORTING.md" "$PACKAGE/roblox/R36S-4K-PORTING.md"
printf 'page_size=%s\narchitecture=aarch64\nvinix_commit=%s\nvlang_commit=%s\nhost=Alpine native ARM64 musl\nsurface=VSF1 640x480 XRGB8888 to existing fbdev\ninput=VNI1 Android KeyEvent and MotionEvent over evdev FIFO\naudio=Vinix OpenSL ES provider; ALSA hardware probe included\n' "$PAGE_SIZE" "$VINIX_COMMIT" "$VLANG_COMMIT" > "$PACKAGE/roblox/build-info.txt"

sh -n "$PACKAGE/roblox.sh"
"$PACKAGE/roblox/bin/darkz-ar-evdev-vni1" --help
"$PACKAGE/roblox/bin/darkz-ar-fbdev-surface" --help
"$PACKAGE/roblox/bin/darkz-ar-r36s-probe" --help

tar -C "$PACKAGE" -czf "$OUT_ROOT/darkz-roblox-r36s-runtime-aarch64-page-$PAGE_SIZE.tar.gz" roblox.sh roblox
sha256sum "$OUT_ROOT/darkz-roblox-r36s-runtime-aarch64-page-$PAGE_SIZE.tar.gz" > "$OUT_ROOT/darkz-roblox-r36s-runtime-aarch64-page-$PAGE_SIZE.tar.gz.sha256"
echo "=== BUILD COMPLETE ==="
ls -lh "$OUT_ROOT/darkz-roblox-r36s-runtime-aarch64-page-$PAGE_SIZE.tar.gz"
cat "$OUT_ROOT/darkz-roblox-r36s-runtime-aarch64-page-$PAGE_SIZE.tar.gz.sha256"
