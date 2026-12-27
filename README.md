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


## DARKZ Runtime v1.0-rc — local ArkOS sandbox

Build 005 adds a native ARM64 application using the existing Luau runtime,
SDL2 input/window management and an OpenGL ES 2.0 cuboid renderer. It reads
Workspace BasePart CFrame, Size, Color and Transparency properties from Luau,
and runs an offline move/look/jump demo at 640x480. The VM allocation ceiling
is 48 MiB; scene traversal is capped at 256 renderable Parts.

The ArkOS ZIP is laid out under roms/ports for extraction at the SD root.
It is a local offline runtime, not the official Roblox client and does not
authenticate or connect to Roblox services. QEMU validates the ARM64 build
and headless Luau frame loop; real SDL2/EGL/Mali/controller validation on the
physical R36S remains required.
See docs/BUILD-005-R36S-PLAYABLE-RUNTIME.md.
