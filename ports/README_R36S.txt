DARKZ ROBLOX — R36S / ArkOS — v1.0-BETA1

WHAT THIS IS
A local, offline Luau runtime with a small OpenGL ES 2.0 3D scene renderer.
This is a hardware-test beta, not the proprietary Roblox Player. It does not
connect to Roblox servers, install Android, or replace ArkOS.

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
If a control does not respond, include the diagnostic log in the report.

DIAGNOSTICS
The launcher records stdout/stderr, kernel details, RAM and graphics-node
information in:
  /roms/ports/DARKZ-ROBLOX/darkz_r36s_log.txt
The executable requests a 640x480 SDL2 OpenGL ES 2.0 context. SDL2 and a
working EGL/GLES driver must be available in the ArkOS image. Errors are
written to the log. No system libraries or drivers are overwritten.

VALIDATION STATUS
The source builds as a static AArch64 ELF. CI passes native Luau tests,
ARM64/QEMU frame-loop smoke tests and ZIP assembly checks. QEMU does not
initialize SDL2/EGL/GLES or validate the real Mali driver, R36S display,
physical controls, frame rate or memory profile. This beta is intended to
perform that first on-device validation; hardware compatibility is not yet
certified.

LIMITS
- Workspace Parts rendered as colored cuboids with simple directional light.
- Local Luau RenderStepped and Heartbeat frame callbacks.
- Local movement, camera look and jump demo.
- No Roblox authentication, official networking, replication, physics engine,
  Roblox asset delivery, anti-cheat integration or proprietary client.
- 48 MiB Luau VM allocation ceiling; 256 rendered Part instances maximum.
