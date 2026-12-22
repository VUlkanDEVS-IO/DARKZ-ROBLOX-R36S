# DARKZ Android Runtime (DARKZ-AR)
## ARM64 runtime research for the R36S

Status: cross-compilation and isolated Android userspace test harness implemented. Runtime execution in CI is pending validation; no R36S compatibility claim is made.

## Research findings
Sober is a useful architectural reference: it specializes a runtime for Roblox instead of booting a complete Android virtual machine. It is closed source. Its current FAQ says ARM development was discontinued in September 2026. Its installation documentation targets x86-64 and Linux kernel >= 5.11. A Sober development discussion identifies Linux Syscall User Dispatch as an x86-64-specific dependency. DARKZ-AR must use a different ARM64 design.

References:
- https://vinegarhq.org/Sober/FAQ/
- https://vinegarhq.org/Sober/Installation.html
- https://github.com/vinegarhq/sober/issues/687

## Target constraints (reported, not measured in this session)
- Rockchip RK3326, ARM64 / Cortex-A35 class
- Mali-G31 GPU
- ArkOS-derived Linux, historically kernel 4.4.189; must measure actual unit
- 640x480 display, 1 GB RAM
- Host uses glibc; Android native libraries normally target Bionic
- Real GLES version and driver extensions must be measured

Matching ARM64 instructions are necessary but insufficient. Android native libraries expect Bionic, Android linker behavior, JNI, Android framework services and platform graphics/audio interfaces.

## Proposed architecture
### A. Platform Probe
Read-only diagnostics for architecture, kernel, memory, device nodes and graphics capabilities. No kernel changes.

### B. Android ABI Layer
Keep host glibc and Android Bionic strictly isolated. Never load Android ELF libraries into the host process as ordinary glibc libraries. The current CI harness extracts a disposable AOSP ARM64 rootfs and launches Android ELF processes through QEMU user-mode.

### C. Android Runtime Host
The harness extracts the ART APEX, boot image and boot class path, then attempts to launch the ARM64 `dalvikvm64` against a generated DEX test. ART execution is separate from Android framework integration: ART executes DEX but does not provide Binder, Package Manager, Activity Manager, SurfaceFlinger or app lifecycle services.

### D. Graphics / Audio / Input Bridge
Map Android rendering and input interfaces to the real ArkOS graphics stack. First establish the Mali driver's GLES level. Do not assume Vulkan support.

### E. App Integration
Read-only APK inventory and dependency reports. No patching authentication, integrity, attestation or anti-cheat. No redistribution of proprietary APKs or assets.

## Why not embed all Android immediately?
A full Android userspace can exceed available memory and storage, and kernel 4.4.189 may lack features expected by newer Android components. The QEMU CI rootfs is a research fixture, not a package to install on the R36S. Measure before choosing ART version, framework subset, linker model or graphics bridge.

## Milestones
1. [x] Establish native Luau development baseline.
2. [x] Add portable platform diagnostic executable.
3. [ ] Run diagnostics on the actual R36S (required for hardware claims).
4. [ ] Inspect an unmodified, legitimately obtained APK read-only.
5. [x] Add NDK-based ARM64/Bionic ELF cross-compilation test.
6. [x] Add Java-to-DEX generation test.
7. [x] Add AOSP Android 15 ARM64 rootfs/APEX extraction scripts.
8. [ ] Execute Bionic ELF using the extracted Android linker/libc under QEMU user-mode.
9. [ ] Execute DEX under extracted ART `dalvikvm64` with its boot image and class path.
10. [ ] Map only Android framework APIs proven necessary.
11. [ ] Validate graphics/audio/input on R36S.
12. [ ] Evaluate Roblox client compatibility without bypassing platform security.

## Current feasibility harness
The workflow at `.github/workflows/android-feasibility.yml` cross-compiles the Android ARM64 ELF, converts the Java test to DEX, downloads the AOSP Android 15 ARM64 default system image, extracts the runtime/ART APEX modules into a temporary rootfs and attempts both runtime smoke tests under QEMU AArch64. The rootfs is not uploaded; only small test binaries and logs are kept. See `docs/ANDROID-FEASIBILITY.md`.

QEMU user-mode is useful to test the AArch64 Android userspace ABI on an x86-64 CI host. It does not reproduce the R36S kernel, GPU, drivers, memory pressure, audio or input stack.

## Explicit non-goals
- No claim that extracting an APK creates a Linux port.
- No bypass of authentication, device integrity, anti-cheat or access controls.
- No repackaging or redistribution of Roblox.
- No promise that a full Roblox experience fits in 1 GB RAM.
- No replacement of ArkOS with Android.


### Isolated userspace image layout

The CI extractor handles three nested formats without mounting or modifying an Android device: Android sparse images, GPT physical partitions, and Android liblp dynamic partitions inside `super`. It extracts only the selected `system` logical volume before reading the runtime and ART APEX modules. The liblp parser verifies geometry, metadata header and table SHA-256 checksums and currently accepts single-device linear/zero extents; unsupported multi-device layouts are rejected explicitly.
