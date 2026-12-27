# DARKZ Runtime — Build 005 / R36S v1.0-rc

## Scope
This release candidate packages Build 004's Luau/API compatibility layer as a
native ArkOS ARM64 local 3D sandbox. It does not run the proprietary Roblox
client or connect to Roblox services.

## Runtime
- Existing upstream Luau compiler/VM and compatibility bootstrap.
- Per-frame DARKZ_FRAME(dt): RenderStepped, then DARKZ_STEP(dt), tween,
  Heartbeat and cooperative scheduler work.
- Workspace BasePart descendants are read from Luau and rendered as cuboids
  using CFrame, Size, Color and Transparency.
- SDL2 is loaded dynamically; GLES2 procedures are resolved through
  SDL_GL_GetProcAddress after creating an OpenGL ES context.
- 640x480 output request, simple directional face lighting, max 256 Parts.
- 48 MiB Luau VM allocator cap and 40 ms callback budget.

## Controls / demo
- Left stick or D-pad: move.
- Right stick: camera look.
- A: jump.
- START + SELECT/BACK: exit.
- Sample Luau scene contains a ground plane, colored towers, local player
  marker and animated block. It demonstrates Vector3, CFrame, Color3,
  Instance.new, Workspace, RenderStepped and Heartbeat.
- FPS/Part count/RSS appear in the window title and launcher log.

## Install
Extract DARKZ-ROBLOX-v1.0-rc-arkos-arm64.zip at the microSD root.
Launch /roms/ports/DARKZ-ROBLOX.sh from ArkOS Ports.
The launcher records kernel, architecture, memory and available graphics
nodes and redirects stdout/stderr to:
  /roms/ports/DARKZ-ROBLOX/darkz_r36s_log.txt

## Validation boundaries
CI builds static AArch64 ELF files and runs the Luau scene/frame loop under
QEMU. Headless QEMU does not initialize SDL2/EGL/GLES or test the real Mali
driver, R36S display or physical controls. The static binary still dynamically
loads SDL2 at runtime; availability and ABI compatibility must be verified on
the target ArkOS image.

## Not included
Physics/collision solver, complete UserInputService or GUI stack, audio,
MeshPart/terrain/material rendering, networking, replication, official asset
delivery, Roblox authentication, anti-cheat integrations or the official
Roblox Player.
