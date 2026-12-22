# DARKZ ROBLOX — R36S Edition

Experimental ARM64/Linux runtime research for the R36S (RK3326, Mali-G31, 640x480, 1 GB RAM).

## DARKZ Android Runtime (DARKZ-AR)
DARKZ-AR investigates a specialized Android compatibility layer for Linux ARM64 rather than installing a complete Android OS. It keeps host glibc and Android Bionic isolated, evaluates ART separately, and measures the target graphics stack before choosing a bridge.

## Current development baseline
- Upstream Luau builds on Windows and passes its smoke test.
- darkz-platform-probe builds on Windows; target hardware facts still require a Linux ARM64 run.
- GitHub Actions cross-compiles an Android/Bionic ARM64 ELF and produces a minimal DEX payload.
- The workflow now extracts a temporary Android 15 AOSP ARM64 userspace and runs linker/libc and ART DEX smoke tests through QEMU AArch64 user-mode.
- The emulated userspace root is not uploaded; only the small test binaries and diagnostic reports are retained.
- QEMU results are not native R36S results. Kernel syscalls, Mali-G31, GLES, audio, input, power and the 1 GB RAM budget remain untested.

## Reality check
Roblox does not officially support Linux. Luau alone is not the Roblox engine. Android APKs require Bionic/linker, JNI, framework services and platform interfaces. The project will not bypass authentication, anti-cheat, integrity checks or platform security, and will not redistribute proprietary APKs or assets.

## Hardware target (reported, not re-measured)
- SoC: Rockchip RK3326 / Cortex-A35 class
- GPU: Mali-G31
- RAM: 1 GB shared
- Display: 640x480
- Historical kernel report: 4.4.189 (must be verified on device)

See docs/DARKZ-AR-ARCHITECTURE.md, docs/ANDROID-FEASIBILITY.md and docs/BUILD.md.
