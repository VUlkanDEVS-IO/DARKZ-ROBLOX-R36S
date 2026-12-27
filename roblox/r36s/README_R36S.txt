DARKZ Runtime - R36S / ArkOS (offline API smoke package)
========================================================

STATUS
This package runs the native AArch64 Luau VM and validates an offline
Roblox-like Workspace scene. It is NOT the Roblox client and does not connect
to Roblox services. This revision is headless: SDL2/EGL rendering, physical
joystick input, camera movement and 3D presentation are not included yet.
Do not treat the scene smoke test as a playable 3D game.

INSTALL
1. Extract the DARKZ-ROBLOX-R36S.zip archive.
2. Copy the complete DARKZ-ROBLOX folder to:
      /roms/ports/DARKZ-ROBLOX
3. Make the launcher executable (SSH or file manager terminal):
      chmod +x /roms/ports/DARKZ-ROBLOX/DARKZ-ROBLOX.sh
4. Add/refresh the ArkOS Ports entry if your EmulationStation build does
   not automatically list the .sh launcher.
5. Launch DARKZ Runtime from Ports.

DIAGNOSTICS
The launcher writes stdout/stderr, kernel/architecture, RAM summary,
graphics device nodes, ELF file information and dynamic-library diagnostics to:
      /roms/ports/DARKZ-ROBLOX/darkz_r36s_log.txt

The runtime is statically linked in CI; ldd may report that it is not a
dynamic executable. Default Luau VM budget is 64 MiB and execution budget
is 15 seconds. Override with DARKZ_MEMORY_LIMIT_MB and
DARKZ_EXECUTION_LIMIT_MS if necessary.

CONTROLS
No gameplay controls are active in this headless revision.

WHAT IS TESTED
- AArch64 static ELF build and QEMU user-mode execution in GitHub Actions.
- Luau VM and offline compatibility bootstrap.
- Workspace service lookup, Part creation, property assignment,
  hierarchy lookup, inheritance, Heartbeat and deterministic frame stepping.

NOT YET IMPLEMENTED
SDL2/KMS/DRM + EGL/GLES renderer, physical R36S input, camera/player movement,
on-screen FPS/RAM overlay, physics, audio, official Roblox authentication,
networking, replication and Roblox client compatibility.

Use this as an engineering smoke package only. Physical R36S validation is
still required before declaring ArkOS hardware compatibility.
