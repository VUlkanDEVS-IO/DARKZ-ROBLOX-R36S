# DARKZ ROBLOX R36S — Build 004 API Parity Program

## Goal

Advance the existing native Luau runtime from a small Roblox-like compatibility layer toward broad, behaviorally tested Roblox API compatibility on ArkOS ARM64. This is an implementation target, not a claim that the proprietary Roblox engine or Roblox Player is reproduced.

The existing Luau VM, C++ host, resource limits, ARM64 build and current compatibility layer must be preserved. Build 004 is additive and must not replace the runtime with ART, Android, an emulator, or a second scripting VM.

## Compatibility contract

An API is not considered implemented merely because a global, class, method, property, or enum name exists. Each supported member must have:
1. Correct argument count/type validation and documented return shape.
2. Observable behavior matching the public Roblox API contract where applicable.
3. Correct event ordering, lifecycle, yielding and error behavior.
4. Regression tests for normal, boundary, invalid and repeated-use cases.
5. An explicit support classification: complete, partial, unsupported, or platform-dependent.

"Complete" means complete for the documented API surface in the selected compatibility profile, not binary compatibility with private Roblox internals. Unsupported platform/network/security APIs must remain explicitly unsupported rather than being faked.

## Existing baseline (from current source)

- Embedded upstream Luau VM and native host.
- Partial Instance tree, class inheritance, selected property descriptors, attributes, signals and cloning/destruction.
- Partial Enum, Vector2, Vector3, Color3, UDim, UDim2 and CFrame.
- BindableEvent and BindableFunction.
- ModuleScript require/cache, local Script/LocalScript execution.
- Cooperative task scheduler and VM memory/time budgets.
- Workspace, ReplicatedStorage, Players and RunService are only minimal local service models.

The current bootstrap does not provide a Roblox renderer, physics engine, audio engine, real input stack, network transport, replication, full DataModel lifecycle, authentication, or a real Roblox client.

## Build 004 workstreams and release gates

| Workstream | Scope | Initial status | Completion gate |
|---|---|---|---|
| A. Instance/DataModel | Full inheritance metadata, constructors, properties, methods, events, attributes, tags, lifecycle, ancestry, cloning, archiving, serialization boundaries | Partial | API manifest and behavior tests for every supported class/member |
| B. Value types | Vector2/3, Vector2int16/Vector3int16, CFrame, Color3, BrickColor, UDim/UDim2, NumberRange, NumberSequence, ColorSequence, Rect, Region3, Ray, Faces, Axes, physical properties | Partial | Numerical parity tests, edge cases, immutable/value semantics |
| C. Enums | Full selected enum groups/items, stable numeric values, iteration, equality, tostring, validation | Partial | Generated manifest checked against public API metadata |
| D. Execution/task | Script contexts, require semantics, task scheduling, coroutine/yield behavior, error propagation, cleanup, Bindable APIs | Partial | Deterministic scheduler and script lifecycle regression suite |
| E. Services | Workspace, Players, RunService, CollectionService, TweenService, HttpService, Debris, Lighting, SoundService, UserInputService, ContextActionService, GuiService, TextService, Teams, MarketplaceService offline-safe subset | Minimal | Per-service contract tests; external actions explicitly disabled or simulated only where documented |
| F. Instances and gameplay | BasePart/Part/MeshPart, Model, Attachment, constraints, Humanoid, Animator/AnimationController, Tool, ProximityPrompt, ClickDetector, Terrain, camera | Partial | Class/property/event manifest and deterministic behavior tests |
| G. UI | LayerCollector, ScreenGui, GuiObject, Frame, TextLabel, TextButton, ImageLabel/Button, ScrollingFrame, UIListLayout, UIGridLayout, UIPadding, UIScale, UIStroke, UICorner, BillboardGui, SurfaceGui | Partial | Layout/property/event behavior tests and R36S renderer integration |
| H. Rendering | 3D scene submission, camera, materials, lighting subset, meshes/textures, GUI compositor, viewport 640x480 | Unsupported | Render tests on Mali-G31 and measurable frame/memory budgets |
| I. Physics | Broadphase, collision queries, raycasts, overlap queries, assemblies, constraints, humanoid movement | Unsupported | Deterministic physics tests and R36S performance profile |
| J. Audio/input | Sound lifecycle/mixing, gamepad/keyboard mapping, focus, input events and R36S controls | Unsupported | Hardware tests on R36S; no fake success without device evidence |
| K. Networking/replication | RemoteEvent/RemoteFunction semantics, serialization, client/server model, ownership and replication boundaries | Unsupported | Local contract tests first; network transport only after threat model and protocol design |
| L. Security/platform | Capability boundaries, sandboxing, asset/network permissions, unsupported privileged APIs | Partial/unsupported | Deny-by-default policy, resource limits and adversarial tests |

## Priority order

1. Complete the API inventory and formalize the Instance/DataModel contract.
2. Expand value types and enums with numerical and behavioral regression tests.
3. Complete script/task lifecycle and local service contracts.
4. Add gameplay classes and UI model.
5. Build the renderer, input, audio and physics backends as independent native subsystems.
6. Add networking/replication only after local semantics and security boundaries are stable.

## R36S constraints

Target: RK3326 / Cortex-A35 class, Mali-G31, 1 GiB shared RAM, 640x480, ArkOS/Linux ARM64. The runtime must keep bounded allocations, deterministic work budgets, low memory overhead and avoid unnecessary background threads. Rendering must target GLES-compatible hardware paths; do not assume desktop Vulkan support.

CI cross-compilation and QEMU execution are useful checks but do not replace a native R36S test. Release notes must distinguish host tests, QEMU tests and physical-device tests.

## Definition of done for Build 004

- The compatibility manifest is machine-readable and lists every class/member in the chosen profile.
- Every member has a support status and linked test coverage.
- No API is marked complete without behavioral tests.
- CI runs native host regression tests and static ARM64/QEMU smoke tests.
- The packaged ArkOS bundle includes the runtime, bootstrap, API metadata, tests/examples and accurate limitations.
- The original Build 003 executable/runtime remains buildable and its baseline tests continue to pass.
