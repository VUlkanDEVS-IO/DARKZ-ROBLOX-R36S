# DARKZ-AR — Android ARM64 runtime for ArkOS

DARKZ-AR is a native Linux ARM64 runtime research project for the R36S. It aims to run user-supplied, unmodified Android APKs without installing Android or replacing ArkOS.

This project is inspired by the current Android runtime work in [Vinix](https://github.com/vinixorg/vinix), including ART, Bionic isolation, Android Translation Layer (ATL), native ARM64 APK loading, and the surface/input integration. It does not copy or redistribute Vinix binaries or proprietary Android/Roblox files.

## First milestone: R36S probe

The \`platform/r36s_probe.c\` program is a read-only diagnostic. It reports:

- CPU architecture, kernel release, runtime page size and memory totals.
- Device-tree board compatibility.
- Mali, DRM and framebuffer nodes; kernel GPU module versions and candidate EGL/GLES libraries.
- Read-only evdev device names and gamepad/analog capabilities.
- Wi-Fi interface state, wireless-interface presence and default route.
- \`/roms/ports\` storage and write access.

Build on the target or with an AArch64 cross compiler:

\`\`\`sh
cc -O2 -Wall -Wextra -Werror platform/r36s_probe.c -o darkz-ar-r36s-probe
./darkz-ar-r36s-probe
\`\`\`

The probe never configures Wi-Fi, opens a graphics context, writes to input devices, changes GPU drivers, mounts filesystems or modifies ArkOS.

## Controls

\`config/controls.r36s.json\` records the intended mapping: physical B confirms (Android BUTTON_A), physical A backs out (BUTTON_B), X/Y pass through, FN maps to BUTTON_MODE. The left stick's vertical inversion is provisional and must be validated against actual evdev axis values. No uinput event injection is enabled yet.

## Status

- [x] Establish Vinix-based architecture and porting boundaries.
- [x] Add read-only R36S hardware/driver/network/input/storage probe.
- [x] Add fixture tests for deterministic host CI.
- [ ] Capture the real R36S report.
- [ ] Qualify target kernel, page size and EGL/GLES.
- [ ] Build isolated Bionic + ART for the detected page size.
- [ ] Port a minimal ATL framework subset.
- [ ] Implement the ArkOS surface and input bridges.
- [ ] Validate APK startup, sign-in and gameplay separately.

**No Roblox client compatibility is claimed at this stage.** The project will not bypass authentication, integrity or anti-cheat controls and will not redistribute the proprietary APK.
