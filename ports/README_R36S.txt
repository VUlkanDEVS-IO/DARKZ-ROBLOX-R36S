DARKZ ROBLOX — R36S / ArkOS — v1.0-rc

WHAT THIS IS
A local, offline Luau runtime with a small OpenGL ES 2.0 3D scene renderer.
It is a playable technical demo, not the proprietary Roblox Player and does
not connect to Roblox servers. It does not install Android or replace ArkOS.

INSTALL
1. Extract the ZIP at the root of the R36S microSD card.
2. Preserve these paths:
   /roms/ports/DARKZ-ROBLOX.sh
   /roms/ports/DARKZ-ROBLOX/bin/darkz-r36s
   /roms/ports/DARKZ-ROBLOX/compat/bootstrap.luau
   /roms/ports/DARKZ-ROBLOX/examples/darkz-roblox-demo.luau
3. Safely eject the card, boot ArkOS, open Ports and launch DARKZ ROBLOX.

CONTROLS
- Left analog stick or D-pad: move.
- Right analog stick: camera look.
- A: jump.
- START + SELECT/BACK: exit.
SDL2 controller mapping depends on the ArkOS image and device configuration.

DIAGNOSTICS
The launcher records stdout/stderr, kernel details, RAM and graphics-node
information in:
  /roms/ports/DARKZ-ROBLOX/darkz_r36s_log.txt
The executable requests a 640x480 SDL2 OpenGL ES 2.0 context. SDL2 and a
working EGL/GLES driver must be available in the ArkOS image. Errors are
written to the log. No system libraries or drivers are overwritten.

VALIDATION STATUS
The release workflow builds a static AArch64 ELF and runs the local scene and
frame-loop smoke tests under QEMU user mode. That does not prove a physical
R36S display, controller, EGL driver, frame rate or memory profile. Those
require a real-device test. The launcher records diagnostics for that test.

LIMITS
- Workspace Parts rendered as colored cuboids with simple directional light.
- Local Luau RenderStepped and Heartbeat frame callbacks.
- Local movement, camera look and jump demo.
- No Roblox authentication, official networking, replication, physics engine,
  Roblox asset delivery, anti-cheat integration or proprietary client.
- 48 MiB Luau VM allocation ceiling; 256 rendered Part instances maximum.
