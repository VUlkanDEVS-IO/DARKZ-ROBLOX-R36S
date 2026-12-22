# DARKZ Roblox / R36S

Experimental Roblox compatibility research workspace. This is **not a working Roblox client**.

## Current Luau foundation

- `src/runtime/luau_host.cpp` embeds the upstream Luau VM in a native host.
- `roblox/compat/bootstrap.luau` provides a deliberately small offline model of selected APIs: `game:GetService`, `Instance.new`, basic object parenting, lookup and destruction.
- `tests/roblox_compat_smoke.luau` validates the implemented object model.
- `docs/ROBLOX-COMPATIBILITY.md` documents the exact scope and limitations.
- `.github/workflows/luau-compat.yml` builds and tests the host in CI.

The Windows development build passed the smoke test and reported about 70 KB of Luau heap for that tiny test. This is not a measurement of total process memory and not an R36S performance result.

## Workspace

- `roblox.sh`: ArkOS/ARM64 diagnostic launcher.
- `roblox/apk/`: location for a legally obtained, unmodified APK for read-only inspection.
- `roblox/bin/`: future ARM64 Linux runtime output (not implemented).
- `roblox/lib/`: compatibility components built from source where licensing permits.
- `roblox/config/`, `data/`, `cache/`, `logs/`: runtime state.
- `roblox/tools/inspect_apk.py`: read-only ABI/native-library inventory.
- `roblox/reports/`: generated inspection reports.

Roblox mobile requires supported Android platform services and graphics capabilities. Linux is not officially supported. An Android arm64-v8a binary is not automatically compatible with Linux/glibc. This project will not patch the app, bypass integrity/anti-cheat, defeat authentication, or redistribute proprietary APK contents.

The current Luau layer is only a script VM plus a tiny object model. It does not implement the Roblox engine, rendering, physics, networking, replication, scheduler, or client lifecycle. The launcher must continue to report unsupported capabilities rather than claim a false successful launch.
