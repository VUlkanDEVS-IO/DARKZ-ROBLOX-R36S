# DARKZ-AR graphics on ArkOS / Mali-G31

## Hardware path is not assumed

RK3326 systems use Mali-G31 (Bifrost). That describes the GPU family, not the active Linux driver. Historical ArkOS/dArkOS R36S reports identify the vendor mali_kbase job-manager interface and libmali userspace. Mesa Panfrost supports Bifrost on the DRM driver path; upstream Panfrost does not expose a drop-in backend for the old vendor mali_kbase path. Do not install a Panfrost kernel module, replace libmali, use PanVK, or assume Vulkan is available.

DARKZ first probes the exact device nodes, kernel module version, framebuffer/DRM nodes and EGL/GLES library paths. The probe does not open the GPU or initialize EGL.

## Candidate presentation backends

1. Existing ArkOS EGL/GLES — preferred if the on-device probe confirms a compatible EGL display, GLES version and required extensions. Reuse installed userspace without replacing it.
2. Host EGL broker — if ART/Bionic cannot safely load the ArkOS vendor userspace, a small ArkOS-native process can own the existing EGL/GLES context. The Android-side interface communicates using shared-memory command/data queues and explicit synchronization. It must preserve the ArkOS display lifecycle.
3. Framebuffer diagnostic fallback — only for proving pixel output. It does not provide a viable Roblox 3D renderer.

Panfrost is considered only if the physical unit actually exposes the DRM driver and its required kernel interfaces. A userland library alone cannot create a missing kernel DRM driver.

## Qualification sequence

- Read the exact EGL/GLES libraries and dependencies from the probe report.
- Query eglGetDisplay and eglInitialize without changing persistent graphics settings.
- Enumerate EGL configs and verify a 640x480 pbuffer.
- Query GL_VENDOR, GL_RENDERER, GL_VERSION and extensions.
- Compile a small GLES shader, draw into an off-screen target and read back known pixels.
- Only then implement the Android EGL bridge and test an unchanged sample APK that uses libEGL/libGLESv2.
- Test native Roblox engine rendering only after framework/JNI startup is independently stable.

A successful EGL pbuffer test is not proof of Android SurfaceView, swapchain, input focus or Roblox rendering. These are separate acceptance gates.

## Memory and rendering budget

The R36S has a small shared-memory budget. The first backend should use one 640x480 RGBA buffer (about 1.17 MiB), bounded double buffering only if the driver requires it, and avoid unnecessary CPU copies. GPU allocations, Java heap, ART heap, extracted APKs and native engine memory must all be measured before enabling gameplay. No 720p or high-refresh target is assumed.
