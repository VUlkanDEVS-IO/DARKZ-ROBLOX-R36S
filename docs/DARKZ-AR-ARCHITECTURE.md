# DARKZ Android Runtime (DARKZ-AR)
## ARM64 runtime research for the R36S

Status: native diagnostics and cross-compilation feasibility harness. Not an Android runtime yet.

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
Keep host glibc and Android Bionic strictly isolated. Never load Android ELF libraries into the host process as ordinary glibc libraries. Investigate a separate Android linker/runtime process or isolated userspace.

### C. Android Runtime Host
Investigate AOSP ART and the minimum Android framework surface required. ART executes DEX but is not the Android framework. Selected framework services and compatibility shims may be required.

### D. Graphics / Audio / Input Bridge
Map Android rendering and input interfaces to the real ArkOS graphics stack. First establish the Mali driver's GLES level. Do not assume Vulkan support.

### E. App Integration
Read-only APK inventory and dependency reports. No patching authentication, integrity, attestation or anti-cheat. No redistribution of proprietary APKs or assets.

## Why not embed all Android immediately?
A full Android userspace can exceed available memory and storage, and kernel 4.4.189 may lack features expected by newer Android components. Measure before choosing ART version, framework subset, linker model or graphics bridge.

## Milestones
1. [x] Establish native Luau development baseline.
2. [x] Add portable platform diagnostic executable.
3. [ ] Run diagnostics on the actual R36S (not required for PC-only code work, but required for hardware claims).
4. [ ] Inspect an unmodified, legitimately obtained APK read-only.
5. [x] Add NDK-based ARM64/Bionic ELF cross-compilation test.
6. [x] Add Java-to-DEX generation test.
7. [ ] Execute Bionic ELF with a real Android linker/runtime in an isolated environment.
8. [ ] Execute DEX under ART independently of the Android framework.
9. [ ] Map only Android framework APIs proven necessary.
10. [ ] Validate graphics/audio/input on R36S.
11. [ ] Evaluate Roblox client compatibility without bypassing platform security.

## Current feasibility harness
The workflow at .github/workflows/android-feasibility.yml builds a small Android ARM64 ELF with NDK r27d and packages a minimal DEX payload. It does not execute either payload. The NDK sysroot is a link-time SDK, not a Bionic runtime. See docs/ANDROID-FEASIBILITY.md.

## Explicit non-goals
- No claim that extracting an APK creates a Linux port.
- No bypass of authentication, device integrity, anti-cheat or access controls.
- No repackaging or redistribution of Roblox.
- No promise that a full Roblox experience fits in 1 GB RAM.
- No replacement of ArkOS with Android.
