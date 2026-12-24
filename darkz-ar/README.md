# DARKZ-AR — Android ARM64 runtime for ArkOS

DARKZ-AR is a native Linux ARM64 runtime research project for the R36S. It aims to run user-supplied, unmodified Android APKs without installing Android or replacing ArkOS.

This project is inspired by the current Android runtime work in [Vinix](https://github.com/vinixorg/vinix), including ART, Bionic isolation, Android Translation Layer (ATL), native ARM64 APK loading, and the surface/input integration. It does not copy or redistribute Vinix binaries or proprietary Android/Roblox files.

## First milestone: R36S probe

The \`platform/r36s_probe.c\` program is a read-only diagnostic. It reports:

- CPU architecture, kernel release, runtime page size and memory totals.
- Device-tree board compatibility.
- Mali, DRM and framebuffer nodes; kernel GPU module versions and candidate EGL/GLES libraries.
- Read-only evdev device names and gamepad/analog capabilities.
- Wi-Fi interface state, SSID through Wireless Extensions, IPv4 address and default route (no credentials or settings changes).
- \`/roms/ports\` storage and write access.

Build on the target or with an AArch64 cross compiler:

\`\`\`sh
cc -O2 -Wall -Wextra -Werror platform/r36s_probe.c -o darkz-ar-r36s-probe
./darkz-ar-r36s-probe
\`\`\`

The probe never configures Wi-Fi, changes credentials, opens a graphics context, writes to input devices, changes GPU drivers, mounts filesystems or modifies ArkOS.

`tools/inspect_elf.py` reads ELF64/AArch64 headers and checks the Android dynamic dependencies and PT_LOAD alignment against a 4 KiB or 16 KiB target. The 8 host fixture tests pass in CI. A static AArch64 build of the probe also passes its QEMU smoke test. This artifact is a hardware diagnostic, not the Android runtime.

## Measured GPU qualification

The physical R36S has a 4 KiB page size, a 640x480x32 framebuffer, DRM nodes and a Mali-G31 Bifrost GPU. The exact Mali blob in `/usr/local/lib/aarch64-linux-gnu` passes EGL 1.4 / GLES 3.2 off-screen rendering and a GBM 640x480 XRGB8888 window-surface test with `eglSwapBuffers` plus front-buffer lock. The GBM test did not perform KMS modeset/pageflip or produce visible panel output. The different blob under `/usr/lib` fails with a userspace/kernel API-version mismatch. See `docs/ARKOS-GPU-BACKEND.md` and the reproducible `tools/egl_gbm_smoke.py` and `tools/gbm_window_surface_swap.py` tests. No visible panel presentation or Roblox execution has been qualified yet.

## Controls

\`config/controls.r36s.json\` records the intended mapping: physical B confirms (Android BUTTON_A), physical A backs out (BUTTON_B), X/Y pass through, FN maps to BUTTON_MODE. The left stick's vertical inversion is provisional and must be validated against actual evdev axis values. No uinput event injection is enabled yet.

## Status

- [x] Establish Vinix-based architecture and porting boundaries.
- [x] Add read-only R36S hardware/driver/network/input/storage probe.
- [x] Add fixture tests for deterministic host CI.
- [x] Capture the real R36S hardware report over USB SSH.
- [x] Qualify the 4 KiB target, Mali-G31 userspace selection and off-screen EGL/GLES rendering.
- [x] Qualify GBM window-surface creation, eglSwapBuffers and front-buffer lock without modeset.
- [ ] Qualify visible KMS scanout/pageflip without disrupting EmulationStation.
- [ ] Complete and validate the isolated Bionic + ART build for the measured 4 KiB page size.
- [ ] Port a minimal ATL framework subset.
- [ ] Implement the ArkOS surface and input bridges.
- [ ] Validate APK startup, sign-in and gameplay separately.

### Runtime CI note (2026-12-23)

The first native ARM64 Alpine runtime job reached Bionic configuration, then Meson stopped because `libelf` pkg-config metadata was missing. The build environment now installs Alpine `elfutils-dev`, which provides `pc:libelf`; the artifact upload paths are also aligned with the builder output. The corrected run is queued behind the older matrix run. No complete ART/Bionic/ATL runtime archive has been produced yet.

**No Roblox client compatibility is claimed at this stage.** The project will not bypass authentication, integrity or anti-cheat controls and will not redistribute the proprietary APK.


## Vinix adaptation references

- `docs/VINIX-ADAPTATION.md` describes the Android runtime architecture and components.
- `docs/R36S-4K-PORTING.md` records the page-size build contract and pinned source revisions.
- `docs/ARKOS-GPU-BACKEND.md` defines the no-driver-replacement Mali-G31 graphics qualification path.
- `config/upstream-pins.json` preserves source commit and patch provenance.
