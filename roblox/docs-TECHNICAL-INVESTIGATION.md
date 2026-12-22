# Technical investigation

## Target
R36S: RK3326, ARM64, Mali-G31, 640x480, 1 GB RAM; ArkOS-derived Linux. Kernel version must be measured on the actual unit.

## Sober findings
Sober is a closed-source specialized runtime, not a general Android emulator. Its FAQ currently says ARM development was discontinued in September 2026. Its installation requirements target x86-64 and Linux kernel >= 5.11. A Sober issue discussion identifies Syscall User Dispatch as an x86-64-specific dependency. DARKZ-AR therefore needs a distinct ARM64 architecture.

## ARM64 approach
- Keep host glibc and Android Bionic isolated.
- Investigate AOSP ART as the DEX execution engine; ART alone does not provide Android framework services.
- Measure actual kernel features and Mali GLES capabilities before selecting runtime components.
- Prefer native ARM64 execution; no x86 translation.
- Inspect APK metadata and dependencies read-only.
- Never bypass authentication, integrity, attestation or anti-cheat.

## Feasibility gates
1. Capture real R36S kernel, CPU, memory, filesystem and GPU details.
2. Obtain a legitimate, unmodified APK; record version, signer and SHA-256.
3. Inventory DEX, manifest, assets, ABIs and native libraries without modifying APK.
4. Determine Android API level, Bionic symbols, JNI and framework services required.
5. Test a minimal Bionic native executable in isolated userspace.
6. Test ART independently.
7. Verify GLES version and driver behavior.
8. Estimate peak memory and storage before integrating app components.

An ARM64 ABI match does not make an Android .so directly loadable by glibc. Luau is a scripting runtime, not the Roblox engine, renderer, networking stack or platform API implementation.
