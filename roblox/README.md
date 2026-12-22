# DARKZ Roblox / R36S

Offline Luau runtime and Roblox API compatibility research workspace. This is **not a working Roblox client**.

## DARKZ Runtime foundation

- `src/runtime/luau_host.cpp` embeds the upstream Luau compiler and VM in a native C++ host.
- `roblox/compat/bootstrap.luau` implements a growing offline API model.
- Instance objects have class-aware property descriptors, range/type validation, parent/child lifecycle, attributes and signals.
- BindableEvent and BindableFunction are local-only.
- Enum and value types include Vector2, Vector3, Color3, UDim, UDim2 and CFrame transformation/math helpers.
- ModuleScript require has caching and circular-load detection; local Script/LocalScript source can be scheduled.
- The host enforces a Luau allocator memory cap and VM execution budget.
- `tests/roblox_compat_smoke.luau`, `tests/runtime_timeout.luau` and `tests/runtime_memory_limit.luau` exercise these behaviors.

## ArkOS / ARM64

- `cmake/arkos-aarch64-toolchain.cmake` configures an AArch64 Linux cross-build.
- `DARKZ_STATIC_ARM64=ON` produces a statically linked runtime to avoid a runtime dependency on the ArkOS glibc version.
- `.github/workflows/luau-compat.yml` builds the ARM64 executable and runs it under QEMU user mode.
- QEMU validates the binary architecture and basic userspace behavior; it is **not** proof of real R36S performance, kernel compatibility or GPU support.
- Native R36S validation still needs a target-side run and capture of the real ArkOS kernel/userspace.

## Workspace

- `roblox.sh`: ArkOS/ARM64 diagnostic launcher.
- `roblox/apk/`: location for an unmodified APK for read-only inspection only.
- `roblox/bin/`: future ARM64 Linux runtime output.
- `roblox/lib/`: compatibility components built from source where licensing permits.
- `roblox/config/`, `data/`, `cache/`, `logs/`: runtime state.
- `roblox/tools/inspect_apk.py`: read-only ABI/native-library inventory.
- `roblox/reports/`: generated inspection reports.

The Luau compatibility layer is not the Roblox engine. Rendering, physics, audio, UI engine, input, networking, replication, full DataModel behavior, real Players and client lifecycle remain incomplete. Linux is not officially supported by Roblox. This project will not patch the app, bypass integrity/anti-cheat, defeat authentication, or redistribute proprietary APK contents.
