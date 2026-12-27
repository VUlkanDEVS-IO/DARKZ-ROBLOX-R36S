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

## Implemented checkpoint — core runtime (2026-12-27)

The following behavior has been implemented in `roblox/compat/bootstrap.luau` and exercised by `tests/roblox_core_build004.luau`:

- Instance tree and metadata: an expanded class-parent graph, typed descriptors for Workspace, BasePart/Part/MeshPart, Model, Humanoid, Camera, GuiBase/GuiObject and common UI classes, plus Sound, Tool, Player and ValueBase families. Direct child lookup by member name is supported.
- Parenting/ancestry: subtree-aware `AncestryChanged` propagation with the moved root and new Parent as callback arguments; `DescendantRemoving` is emitted before hierarchy mutation (root first); `ChildRemoved` occurs after the Parent update; `ChildAdded` and `DescendantAdded` occur after insertion. Shared ancestors that still contain the moved subtree are filtered from descendant enter/leave notifications. Reentrant Parent mutation is blocked during pre-removal notifications.
- Signals: `Connect`, `Disconnect`, `Once`, `Wait`, snapshot-safe disconnect during firing, callback error isolation and scheduler-based waiter resumption.
- Script/module execution: isolated per-container global environments, ModuleScript caching and explicit cache clearing, cycle/error cleanup, Script auto-start for the supported server contexts, stop/restart on Enabled/Disabled changes, RunContext.Server, cancellation on Destroy, and continuation when a running Script is unparented. LocalScript client execution remains unavailable in this server-only host.
- DataModel/local services: an expanded offline service set and deterministic `BindToClose` shutdown callbacks.
- Typed instances: validated IntValue/BoolValue/NumberValue/StringValue/ObjectValue and Vector/Color/CFrame value objects. BasePart Position and CFrame are kept coherent. Attribute signals support the modeled value types.

### Verification evidence

- Native Luau host and static AArch64/QEMU both passed the Build 003 smoke suite and Build 004 core regression suite in GitHub Actions run [#52128293489](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52128293489), head `10b0bfbd179d2cb5519c735bee60cb3a873b45d4`.
- Run #52128293489 also passed the VM execution-time and memory-limit checks, ARM64 binary checks, assembled ArkOS bundle test and QEMU execution of the packaged bundle.
- A later change to the capability manifest is being verified separately; this checkpoint does not mark the overall API program complete.
- No physical R36S test has been performed yet. QEMU evidence is not hardware validation.

This checkpoint is a tested compatibility subset, not a claim of full Roblox API parity. Event order is deterministic and regression-tested; platform-specific engine behaviors, deferred signal modes, renderer/physics/input/audio, networking/replication and client contexts remain outside the implemented contract.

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
