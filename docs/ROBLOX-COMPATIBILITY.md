# DARKZ Roblox compatibility layer

## Scope

This milestone embeds the upstream Luau VM into a native host and adds a small, explicitly incomplete offline model of selected Roblox object APIs. It is a compatibility research harness, not a Roblox client, engine, server, or authentication implementation.

## Implemented in this milestone

- Compile and execute Luau source inside an embedded Luau VM.
- Minimal `game:GetService` registry for Workspace, ReplicatedStorage, Players and RunService.
- Minimal `Instance.new`, `Name`, `ClassName`, `Parent`, `IsA`, `GetChildren`, `FindFirstChild` and `Destroy`.
- Explicit capability flags to prevent unsupported systems from being mistaken for working implementations.
- Offline smoke test for the implemented object model.

## Not implemented

- Roblox engine internals, renderer, physics, animation, audio or UI.
- Roblox networking, replication, DataModel lifecycle, scheduler/task semantics or signals.
- Android framework services, client authentication, integrity or anti-cheat integration.
- Compatibility with arbitrary Roblox experiences or Roblox APK execution.

## Architecture direction

1. Luau VM host and controlled memory budget.
2. Roblox-like object model and deterministic lifecycle.
3. Event/scheduler primitives with bounded execution and tests.
4. Math, datatype and serialization compatibility.
5. Graphics backend only after the R36S GLES driver is measured.
6. APK compatibility research separately; never patch or bypass platform security.

The 1 GB R36S target requires strict memory budgets and incremental validation. A Luau VM running scripts does not make the Roblox client run.
