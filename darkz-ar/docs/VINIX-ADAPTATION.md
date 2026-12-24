# DARKZ-AR: Vinix runtime adaptation

## Purpose

DARKZ-AR is a runtime project for launching an unmodified, user-supplied Android ARM64 APK from ArkOS. It must not replace ArkOS, alter the boot chain, replace the system GPU driver, or modify the APK.

This is a porting effort inspired by the current Vinix implementation, not a copy of the Vinix operating system. Keep upstream attribution and preserve each upstream component's license and source provenance.

## What current Vinix demonstrates

As documented by \`vinixorg/vinix\` on 22 December 2026:

- ART executes DEX bytecode.
- The Android Translation Layer (ATL) implements a subset of Android framework APIs.
- A native ARM64 Android library loader loads the APK's JNI libraries.
- Vinix provides a backend that presents Android views and surfaces and forwards host input.
- The Roblox launch path loads the ARM64 engine, completes JNI_OnLoad, starts the Roblox Lua application and draws the welcome/sign-in screen.
- Login and actual gameplay are not yet qualified.
- The published runtime is a coherent build: ART, Bionic/musl runtime pieces, native linker and ATL are staged and checked with manifests and hashes.

Upstream references:
- https://github.com/vinixorg/vinix
- https://github.com/vinixorg/vinix/blob/master/docs/android.md
- https://github.com/vinixorg/vinix/blob/master/docs/roblox.md
- https://gitlab.com/android_translation_layer/android_translation_layer
- https://gitlab.com/android_translation_layer/art_standalone

## What must not be copied blindly

Vinix documents a private runtime based on musl 1.2.6 and ART/Bionic adaptations for 16 KiB memory pages. The R36S ArkOS image has historically been reported to use a 4 KiB page size and an older vendor kernel; this must be confirmed by the on-device probe. Runtime ELF alignment, ART heap configuration, linker page rounding and APK native-library alignment must all be built and tested for the actual page size.

Vinix uses an Android window/surface backend in its own desktop environment. DARKZ-AR must instead present into ArkOS without owning the desktop or starting a new OS session. The first target is the graphics stack already shipped by ArkOS; do not assume Panfrost/DRM, GBM or Vulkan is available.

## Component boundaries

| Component | Vinix reference | DARKZ-AR direction |
| --- | --- | --- |
| DEX execution | ART standalone | Build a target-page-size ART runtime; test DEX independently |
| Android libc | private Android-compatible runtime | Isolate Bionic from host glibc; never dlopen APK Bionic libraries into the glibc host |
| Android framework | ATL | Pin upstream ATL commit, audit LICENSE.txt and dependencies, stage only required framework services |
| APK/ELF loader | native Android loader | Port/adapt the ARM64 linker and JNI loading contract; verify PT_LOAD alignment and DT_NEEDED |
| Window/surface | Vinix WS backend | Backend for the actual ArkOS display path; preserve existing display ownership |
| Graphics | EGL-backed Android surfaces | Probe host EGL/GLES/libmali and kernel driver before selecting EGL bridge |
| Input | native Vinix WS input | Read evdev and translate physical R36S keys/sticks into Android key/motion events |
| Audio | host sound integration | Probe ALSA/SDL device and format; do not assume PulseAudio/PipeWire |
| App data | per-app private data directory | \`/roms/ports/roblox/data\` and cache, no system partition writes |

## GPU strategy

The Mali-G31 is a Bifrost GPU. Mesa documents Panfrost for Bifrost; however, driver availability depends on the kernel-side interface. The historic R36S ArkOS combination has been reported with the vendor \`mali_kbase\` job-manager driver, not the upstream DRM Panfrost driver. Therefore the first DARKZ backend must prefer existing ArkOS EGL/GLES userspace when present and report capabilities rather than replacing it.

Do not enable PanVK or assume Vulkan works. First test an EGL display, choose an EGL config, create a 640x480 pbuffer or native surface, compile a tiny GLES shader and record the GL vendor/renderer/version. A software path is a diagnostic fallback, not a viable full Roblox performance target.

References:
- https://docs.mesa3d.org/drivers/panfrost.html
- https://docs.mesa3d.org/drivers/lima.html
- https://github.com/christianhaitian/arkos/wiki/Building

## Build stages

1. Platform probe: kernel, page size, RAM, board compatible, GPU nodes/driver, EGL/GLES library candidates, evdev controls, Wi-Fi interface/route and writable port storage.
2. Target ABI qualification: ELF64 AArch64, page-size compatibility, private linker path, DT_NEEDED and symbol inventory.
3. Bionic + ART: build a coherent userspace for the target page size. Execute Bionic ELF and a tiny DEX without Android framework.
4. ATL subset: add only Android classes/services required by a minimal APK; keep source revisions and licenses recorded.
5. Graphics bridge: prove EGL/GLES presentation to the existing ArkOS display at 640x480.
6. Input/audio: implement evdev translation, focus/lifecycle and audio output with bounded memory.
7. Roblox: test a verified, user-supplied, unmodified base APK plus matching ARM64 split; retain logs and screenshots. Startup screen, login and gameplay are separate acceptance gates.

## Current state

The initial DARKZ-AR source milestone provides a read-only C probe and a deterministic fixture test suite. It is not an Android runtime and does not launch an APK. No device configuration is modified. The first probe report from the physical R36S is a hard prerequisite before selecting the ART build configuration or GPU backend.
