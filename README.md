# DARKZ ROBLOX R36S — v1.0 Beta 1

![DARKZ ROBLOX R36S Beta 1 cover](assets/darkz-roblox-r36s-beta1-cover.svg)

**Status: Beta / actively in development.** This is an experimental, offline Luau runtime and Roblox-inspired API compatibility project for the R36S running ArkOS. It is not the official Roblox client or the Roblox engine.

## Download — ArkOS ZIP ready for extraction

**[Open the successful GitHub Actions run](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52151172186)** and download the artifact named `darkz-roblox-v1.0-beta1-arkos-arm64`.

The Actions artifact is a container ZIP that includes the actual installation package. To install:

1. Download the Actions artifact ZIP on your PC and extract it.
2. Inside the extracted files, locate `DARKZ-ROBLOX-v1.0-beta1-arkos-arm64.zip`.
3. Copy that inner ZIP to your R36S SD card (or extract it directly on the PC).
4. Extract the inner installation ZIP at the **root of the SD card**, preserving its `roms/` folder.
5. Safely eject the card, boot ArkOS and launch **DARKZ ROBLOX** from Ports.

- Target: R36S / ArkOS / ARM64
- Display target: 640×480
- Actions artifact: approximately 12.2 MB
- Workflow: all 3 CI jobs passed (native tests, ARM64/QEMU, API metadata)
- Hardware status: **not yet certified on a physical R36S**. QEMU does not validate the Mali GPU, display, physical controls, FPS or real memory use.

## What Beta 1 includes

- Native ARM64 Luau runtime embedded in a C++ host.
- SDL2 window/input integration and an OpenGL ES 2.0 cuboid renderer.
- Workspace `BasePart` rendering for `CFrame`, `Size`, `Color` and `Transparency`.
- Local offline demo with movement, camera look and jump.
- Frame callbacks/scheduling including RenderStepped and Heartbeat, plus Tween support in the current compatibility layer.
- ArkOS Ports launcher and diagnostic log.
- VM allocation ceiling of 48 MiB and scene traversal capped at 256 renderable Parts.

## Build history

| Build | Focus | Status |
|---|---|---|
| Build 004 | Luau runtime foundation and Roblox-like API compatibility: Instances, signals, value types, modules, scripts and scheduler | Compatibility baseline |
| Build 005 | Native SDL2 + GLES2 runtime, 3D BasePart rendering, controller input and local playable demo | Beta 1 package generated |
| v1.0 Beta 1 | First packaged ARM64 ArkOS test build, with launcher, logs and CI packaging | Ready for first physical-device test |

## Roadmap

1. **Hardware validation:** test SDL2/EGL/GLES startup, Mali-G31 rendering, physical screen, controls, FPS and RAM on the R36S.
2. **Input refinement:** verify and correct D-pad, both analog sticks, camera sensitivity, jump and exit mapping.
3. **World simulation:** improve collision handling, gravity and simple physics.
4. **Rendering expansion:** add more part shapes, materials, textures, MeshPart/terrain experiments and performance optimizations.
5. **Roblox-like APIs:** broaden Workspace, Players/local character, UserInputService, GUI and other safe offline APIs.
6. **Audio and tooling:** add sound support, better logs, script examples and a local project workflow.

Roadmap items are plans, not claims that those features already work.

## Screenshots and media

The cover below is **community preview artwork**, not a capture from the running program. Genuine gameplay screenshots and performance captures will be added after a successful test on physical R36S hardware. We will not label concept art or QEMU output as a real-device screenshot.

## Important limitations

This is a local offline sandbox, not a Roblox client. It does not log in to Roblox, connect to Roblox services, load official experiences/assets, provide multiplayer/replication, or bypass authentication, integrity or anti-cheat systems. Full Roblox physics, GUI, audio, terrain and MeshPart support are not present in Beta 1.

## Repository and development

- [Build 005 pull request](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/pull/3)
- [Beta 1 CI run and package artifact](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52151172186)
- [Build 005 technical notes](docs/BUILD-005-R36S-PLAYABLE-RUNTIME.md)
- [R36S installation guide](ports/README_R36S.txt)
