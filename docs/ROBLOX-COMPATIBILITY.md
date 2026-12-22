# DARKZ Runtime compatibility milestone

This is an offline Luau runtime and a compatibility research layer. It is not the Roblox engine or client.

## Current implemented surface
- Embedded upstream Luau compiler and VM in a native C++ host.
- Instance tree with parent/child lifecycle, class inheritance checks, descendant search, clone, attributes and property-change signals.
- Signals with Connect, Disconnect, Once, Fire and coroutine Wait.
- Deterministic cooperative task scheduler: task.spawn, task.defer, task.delay, task.wait, DARKZ_STEP and pending-task inspection.
- Initial value types: Vector2, Vector3, Color3, UDim2 and identity-only CFrame placeholder.
- Workspace, ReplicatedStorage, Players and RunService service placeholders.

## Scheduler contract
The scheduler is deterministic and advances only when the host calls DARKZ_STEP(dt). It does not create native threads and does not claim full Roblox scheduler semantics. Signal callbacks are protected with pcall. Delayed tasks run in simulation time.

## Explicit limitations
No Roblox rendering, physics, networking, replication, animation, audio, UI engine, DataModel lifecycle, real Players, remote servers, authentication or experience compatibility. The value types are starter implementations, not bit-for-bit Roblox datatype semantics. CFrame is currently a minimal placeholder.

## Next engineering milestones
1. Split the bootstrap into tested modules and strengthen Instance property/class descriptors.
2. Implement full datatype math and serialization tests.
3. Add bounded scheduler budgets, cancellation and error reporting.
4. Implement BindableEvent/BindableFunction and safe RemoteEvent simulation (local only).
5. Add native graphics abstraction and GLES capability probe after runtime stability.
6. Build and profile on aarch64 Linux/ArkOS; host-side CI does not prove R36S performance.
