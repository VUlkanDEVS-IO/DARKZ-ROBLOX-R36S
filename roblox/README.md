# DARKZ Roblox / R36S

Porting workspace and diagnostic launcher, not a working Roblox client yet.

- roblox.sh: ArkOS/ARM64 launcher.
- roblox/apk/: legally obtained, unmodified APK goes here as Roblox.apk.
- roblox/bin/: future ARM64 Linux runtime (not implemented).
- roblox/lib/: compatibility components built from source where licensing permits.
- roblox/config/, data/, cache/, logs/: runtime state.
- roblox/tools/inspect_apk.py: read-only ABI/native-library inventory.
- roblox/reports/: generated inspection reports.

Roblox mobile currently requires Android 8.0+ and OpenGL ES 3.0. Roblox's published support page says Linux is not supported. An Android arm64-v8a binary is not automatically compatible with Linux/glibc. This project will not patch the app, bypass integrity/anti-cheat, defeat authentication, or redistribute proprietary APK contents.

The launcher exits with diagnostics until a legitimate compatible runtime and permitted integration exist. No fake launch success.
