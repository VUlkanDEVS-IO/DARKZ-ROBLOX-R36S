#!/bin/sh
# Native ARM64 Alpine builder for DARKZ-AR. Does not access or modify an R36S.
set -eu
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
mkdir -p "$OUT_ROOT"
exec > >(tee -a "$OUT_ROOT/build.log") 2>&1
echo "DARKZ-AR ARM64 runtime; page_size=$PAGE_SIZE; output=$OUT_ROOT"
case "$(uname -s):$(uname -m)" in Linux:aarch64|Linux:arm64) ;; *) echo "ERROR: native ARM64 Linux required" >&2; exit 10 ;; esac
[ -f /etc/alpine-release ] || { echo "ERROR: Alpine/musl build host required" >&2; exit 11; }
export DARKZ_TARGET_PAGE_SIZE="$PAGE_SIZE"
export SOURCE_DATE_EPOCH=1790718764
printf '%s\n' "https://dl-cdn.alpinelinux.org/alpine/edge/main" "https://dl-cdn.alpinelinux.org/alpine/edge/community" "https://dl-cdn.alpinelinux.org/alpine/edge/testing" > /etc/apk/repositories
apk update
apk add --no-cache bash build-base ca-certificates curl git make patch pkgconf python3 zip gc-dev bionic_translation-dev bsd-compat-headers expat-dev icu-dev java-common libbsd-dev libcap-dev libpng-dev libselinux-dev libunwind-dev lz4-dev meson openjdk8-jdk openssl-dev valgrind-dev wolfssl-jni-dev xz-dev zlib-dev vixl-dev alsa-lib-dev android-build-tools art_standalone-dev libandroidfw-dev gtk4.0-dev libgudev-dev libsecret-dev libdrm-dev libportal-dev ffmpeg-dev mesa-dev openxr-dev sqlite-dev vulkan-loader-dev wayland-dev wayland-protocols webkit2gtk-6.0-dev openjdk17-jre-headless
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
if [ ! -x /opt/vlang/v ]; then mkdir -p /opt/vlang; git clone https://github.com/vlang/v.git /opt/vlang; git -C /opt/vlang checkout --detach "$VLANG_COMMIT"; make -C /opt/vlang; fi
export VINIX_V_COMPILER="/opt/vlang/v"
/opt/vlang/v version
if [ ! -d "$VINIX_SOURCE/.git" ]; then git clone https://github.com/vinixorg/vinix.git "$VINIX_SOURCE"; fi
git -C "$VINIX_SOURCE" fetch --depth 1 origin "$VINIX_COMMIT"
git -C "$VINIX_SOURCE" checkout --detach "$VINIX_COMMIT"
test "$(git -C "$VINIX_SOURCE" rev-parse HEAD)" = "$VINIX_COMMIT"
test -z "$(git -C "$VINIX_SOURCE" status --porcelain)"
python3 "$DARKZ_ROOT/darkz-ar/tools/patch_vinix_page_size.py" --source-root "$VINIX_SOURCE" --page-size "$PAGE_SIZE"
mkdir -p "$BUILD_ROOT"
cd "$VINIX_SOURCE"
./build-support/android/build-art.sh --build-dir "$BUILD_ROOT/art-build" --output "$ART_RUNTIME" --jobs 2
./build-support/android/build-bionic.sh --build-dir "$BUILD_ROOT/bionic-build" --output "$BIONIC_RUNTIME" --jobs 2
./build-support/android/build-atl.sh --build-dir "$BUILD_ROOT/atl-build" --output "$ATL_RUNTIME" --jobs 2 --art-runtime "$ART_RUNTIME" --java "$JAVA17"
./build-support/android/art-bootclasspath --build-dir "$BUILD_ROOT/java-build" --art-runtime "$ART_RUNTIME"
export VINIX_ANDROID_ART_RUNTIME="$ART_RUNTIME"
export VINIX_ANDROID_BIONIC_RUNTIME="$BIONIC_RUNTIME"
export VINIX_ANDROID_ATL_RUNTIME="$ATL_RUNTIME"
./scripts/build-android-aarch64.sh --art-runtime "$ART_RUNTIME" --bionic-runtime "$BIONIC_RUNTIME" --atl-runtime "$ATL_RUNTIME"
STAGING="$VINIX_SOURCE/build-aarch64-android/aarch64/staging"
RUNTIME="$STAGING/opt/vinix-android-aarch64"
[ -x "$RUNTIME/lib/ld-musl-aarch64.so.1" ] || { echo "private Android musl loader missing" >&2; exit 20; }
[ -x "$RUNTIME/usr/bin/android-translation-layer" ] || { echo "ATL launcher missing" >&2; exit 20; }
python3 "$DARKZ_ROOT/darkz-ar/tools/verify_runtime_candidate.py" "$RUNTIME" "$PAGE_SIZE"
mkdir -p "$OUT_ROOT/package"
cp -a "$RUNTIME" "$OUT_ROOT/package/vinix-android-aarch64"
if [ -f "$STAGING/usr/bin/run-android" ]; then mkdir -p "$OUT_ROOT/package/usr/bin"; cp -a "$STAGING/usr/bin/run-android" "$OUT_ROOT/package/usr/bin/"; fi
printf 'page_size=%s\narchitecture=aarch64\nvinix_commit=%s\nvlang_commit=%s\nhost=Alpine native ARM64 musl\n' "$PAGE_SIZE" "$VINIX_COMMIT" "$VLANG_COMMIT" > "$OUT_ROOT/package/build-info.txt"
tar -C "$OUT_ROOT/package" -czf "$OUT_ROOT/darkz-ar-android-runtime-aarch64-page-$PAGE_SIZE.tar.gz" .
sha256sum "$OUT_ROOT/darkz-ar-android-runtime-aarch64-page-$PAGE_SIZE.tar.gz" > "$OUT_ROOT/darkz-ar-android-runtime-aarch64-page-$PAGE_SIZE.tar.gz.sha256"
echo "BUILD COMPLETE: $OUT_ROOT/darkz-ar-android-runtime-aarch64-page-$PAGE_SIZE.tar.gz"
