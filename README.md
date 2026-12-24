# DARKZ ROBLOX — R36S Edition

Experimental offline Luau runtime and Roblox API compatibility research for the R36S (reported RK3326, Mali-G31, 640x480, 1 GB RAM).

## DARKZ Runtime (native Linux, no Android installation)

DARKZ embeds the upstream Luau compiler and VM directly in a C++ host. The compatibility layer is ordinary Luau and native Linux code; it does not require installing Android, ART, or a full Android userspace on ArkOS.

Current compatibility surface:
- Instance tree, class inheritance, attributes, property descriptors and validation.
- BindableEvent / BindableFunction and local Signals.
- Enum values and initial Roblox-like value types.
- Vector2 / Vector3 / Color3 / UDim / UDim2 and CFrame transforms.
- ModuleScript require/cache, local Script/LocalScript execution and task scheduling.
- Native VM allocation cap and execution interruption budget.

The current build is a partial Roblox API model, not the Roblox engine or a working Roblox client. Rendering, physics, audio, input, networking, replication, the real DataModel and Roblox authentication are not implemented.

## Build and validation

- Windows development build: compiler and runtime smoke tests pass.
- Regression checks cover property type/range errors, Bindable APIs, module caching, script execution, CFrame math and deterministic task scheduling.
- Negative tests confirm that infinite execution is interrupted and oversized Luau allocations fail cleanly.
- GitHub Actions cross-compiles a static AArch64 Linux host and executes its smoke test under QEMU user mode.
- The ARM64/QEMU result is not a native R36S result. Actual target-kernel and Mali-G31 behavior still require testing on ArkOS.

The static ARM64 build avoids a dynamic glibc version dependency where possible. It still depends on the target kernel syscall ABI and must be validated on the actual handheld before distribution.

## Separate Android research

DARKZ-AR is a separate feasibility experiment for Android/Bionic/ART compatibility. It is not a prerequisite for the native Luau runtime and does not mean Android is installed on the R36S. ART execution and the Android app framework remain experimental and unproven.

## Hardware target (reported, not re-measured)

- SoC: Rockchip RK3326 / Cortex-A35 class
- GPU: Mali-G31
- RAM: 1 GB shared
- Display: 640x480
- Historical kernel report: 4.4.189 (must be verified on device)

Roblox does not officially support Linux. This project will not patch the proprietary app, bypass authentication, integrity or anti-cheat systems, or redistribute proprietary APK contents.

See `docs/ROBLOX-COMPATIBILITY.md`, `docs/DARKZ-AR-ARCHITECTURE.md` and `docs/R36S-CAPTURE.md`.

## Claude handoff and continuation

This repository includes a complete continuation package for an authorized collaborator with an R36S and USB Wi-Fi adapter:

- [Claude project instructions](CLAUDE.md)
- [Claude handoff, owner authorization and ready-to-paste English prompt](docs/CLAUDE-HANDOFF.md)
- [Build roadmap 001–010](docs/BUILD-ROADMAP.md)
- [Evidence-based R36S hardware profile](docs/R36S-EVIDENCE-PROFILE.md)

The original project creator and owner is **VUlkanDEVS-IO**. The handoff authorizes continuation of this repository by the owner's collaborator; it does not grant rights to Roblox proprietary materials or authorize bypassing Roblox platform protections.
