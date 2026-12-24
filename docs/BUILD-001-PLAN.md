# DARKZ ROBLOX PORT — Build 001 plan

## Goal

Investigate whether the official Roblox experience client can run on the original R36S while preserving access to official Roblox authentication and game servers. This is a feasibility project, not a claim that a working client already exists.

## Two independent technical tracks

### Track A — Android ARM64 client compatibility

1. Capture exact R36S kernel, libc, memory, device nodes and graphics capabilities.
2. Inspect a legitimately obtained, unmodified Roblox Android package read-only: ABI splits, ELF dependencies, minimum Android API, JNI and framework surface.
3. Validate Bionic linker and ART separately from Android framework services.
4. Identify the minimum required Android framework and graphics/audio/input bridges.
5. Stop if the required kernel interfaces, memory budget or platform security requirements cannot be met without unsafe changes.

### Track B — Native Linux compatibility runtime

1. Preserve the existing Luau host as a script/API research component only.
2. Inventory the official client interfaces that would need native equivalents.
3. Prototype only documented/public interfaces and non-proprietary test fixtures.
4. Do not claim Luau execution is equivalent to the Roblox engine: rendering, physics, replication, authentication and the full DataModel are separate systems.
5. Do not patch the proprietary client, bypass authentication, integrity, attestation or anti-cheat, or redistribute Roblox APKs/assets.

## Build 001 implementation

- Add a dependency-free Rust platform probe under `tools/r36s-probe-rs`.
- Add an AArch64 Linux cross-build and host unit tests in GitHub Actions.
- Collect actual R36S output before selecting ART, Android framework, EGL/GLES or Vulkan integration.
- No kernel modifications and no installation on the handheld in this build.

## Acceptance criteria

- Rust unit tests pass.
- AArch64 Linux binary builds in CI.
- Probe output is valid JSON on a Linux host.
- R36S compatibility remains marked **unverified** until the user runs the probe on the actual device and returns its report.
