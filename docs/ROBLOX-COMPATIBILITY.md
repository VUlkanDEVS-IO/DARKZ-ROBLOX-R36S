# DARKZ Runtime compatibility — Build 003

## Implemented
- BindableEvent and BindableFunction with synchronous local callbacks.
- Class-aware Instance property descriptors, type validation, numeric ranges, read-only ClassName and property-change signals.
- Enum items and common enum groups.
- Vector2, Vector3, Color3, UDim/UDim2 and CFrame transforms, multiplication, inverse, point/vector conversion, Euler extraction, axis-angle construction and quaternion interpolation.
- ModuleScript require with caching, cycle detection, script context, native loadstring bridge and local Script/LocalScript scheduling.
- Native Luau allocator cap and VM interrupt-based instruction/time budget in the C++ host.
- Deterministic scheduler queue cap, per-step resume budget and task cancellation.
- ARM64 cross-build workflow with symbol-version audit before release artifact publication.

## Resource controls
The host accepts optional memory and execution limits:
`darkz-luau-host bootstrap.luau script.luau [memory-limit-mb] [execution-limit-ms]`.
The defaults are 96 MiB of Luau VM allocations and 5,000 ms per execution. The allocator cap covers allocations performed through the Luau VM allocator, not every native allocation made by the C++ process or operating system. The VM interrupt budget supplements the wall-clock limit; it does not provide an OS-level sandbox.

## ARM64 / ArkOS
The cross-build uses AArch64 Linux and statically links libstdc++/libgcc where possible. It audits imported GLIBC symbol versions against the historical ArkOS ceiling (GLIBC_2.30). If a newer symbol is required, the job fails instead of publishing a binary that would likely fail to launch. A final compatibility claim requires the target's real sysroot captured from ArkOS and a runtime test on the device.

## Still not the Roblox engine
Rendering, physics, audio, input, replication, network transport, real Players, full DataModel lifecycle, secure authentication and platform integrity are not implemented. The local Bindable APIs are not remote networking. CFrame/value-type behavior is an advancing compatibility model and still needs broader parity tests.


## Local R36S v1.0-rc application

The separate darkz-r36s binary drives the existing Luau layer with a
RenderStepped + DARKZ_STEP frame loop, reads Workspace BasePart transforms,
sizes, colors and transparency, and draws cuboids through SDL2/OpenGL ES 2.0.
The sample supports local movement, camera look and jump using the controller.
This remains a constrained offline profile: physics, full UserInputService,
GUI, audio, official Roblox networking/replication/authentication, and the
proprietary client are not implemented. A physical R36S test is still required.
