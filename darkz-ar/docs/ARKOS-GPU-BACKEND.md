# DARKZ-AR graphics on ArkOS / Mali-G31

## Measured R36S target

The physical R36S was inspected over SSH without changing ArkOS, framebuffer mode, driver files, or global library links.

| Item | Measured result |
|---|---|
| Kernel | Linux 4.4.189 |
| Page size | 4096 bytes |
| Display | /dev/fb0, 640x480x32 |
| DRM | /dev/dri/card0 and /dev/dri/renderD128 |
| Mali node | /dev/mali0 |
| GPU | Mali-G31, Bifrost |
| Kernel GPU identification | 0x3, architecture 7.0.9, r0p0, status 0 |
| Bound driver | /sys/bus/platform/drivers/mali |
| Driver packaging | Built into kernel; absent from /proc/modules and /sys/module/mali* |
| Input | GO-Super Gamepad, js0 / event2 |

The kernel boot log reports the Mali device as probed at ff400000.gpu. The device-tree compatible property contains legacy Mali family fallback strings; do not use those strings alone to choose a userspace driver.

## Critical userspace finding

Two different Mali blobs are present and both appeared in the EmulationStation process maps. They must not be mixed.

| Path | SHA-256 | EGL result |
|---|---|---|
| /usr/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-wayland-gbm.so | 41de56370681923a6b4f22221bfe36dd43f30709995131b0104145b51b5201cc | Fails: userspace 10.6 vs kernel 11.7, EGL_NOT_INITIALIZED (0x3001) |
| /usr/local/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-gbm.so | 2a067ea38256c3de139b2a5396d3101f7c7777b1e19d59017b2c02172500d0ea | Passes off-screen EGL/GBM/GLES qualification |

The passing blob identifies itself as ARM Bifrost r13p0-01rel0. It exposes matching GBM, EGL and GLES entry points from the same shared object. The diagnostic deliberately loaded one exact library handle for all three APIs; it did not pair EGL from /usr with GBM from /usr/local.

## Off-screen GPU qualification — passed

Using the /usr/local Mali blob and /dev/dri/card0:

- gbm_create_device succeeded.
- eglGetPlatformDisplayEXT created a GBM EGL display.
- eglInitialize succeeded with EGL 1.4.
- A 640x480 pbuffer was created.
- A GLES2 context was created and made current.
- Driver reported GL_VENDOR ARM, GL_RENDERER Mali-G31 and OpenGL ES 3.2.
- Vertex and fragment shaders both compiled and the program linked.
- A triangle was drawn to the pbuffer and its center pixel read back as RGBA 25, 204, 51, 255.
- glGetError returned 0x0000.

The test left the EmulationStation display untouched. It did not modeset DRM, open /dev/fb0, create a KMS swapchain, or replace any system library.

Reproducible test: `tools/egl_gbm_smoke.py`. Run it on the R36S with Python 3 and the exact passing driver path, for example:

```sh
python3 tools/egl_gbm_smoke.py \
  --driver /usr/local/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-gbm.so \
  --device /dev/dri/card0 --width 640 --height 480
```

## GBM window-surface / swap qualification — passed (non-presenting)

A second hardware test exercised a native GBM window surface using the same
/usr/local Mali blob. It intentionally did not perform a KMS modeset, pageflip,
write to /dev/fb0, or request visible LCD output.

Measured result:

| Item | Result |
|---|---|
| GBM device on /dev/dri/card0 | Pass |
| GBM surface | 640x480, XRGB8888, SCANOUT + RENDERING flags |
| EGL version | 1.4 |
| EGL native visual ID | 0x34325258 (XRGB8888) |
| EGL window surface | Pass |
| GLES2 context / make-current | Pass |
| glGetError before swap | 0x0000 |
| eglSwapBuffers | Pass |
| gbm_surface_lock_front_buffer | Pass |
| Locked buffer | 640x480, format 0x34325258 |
| KMS modeset / pageflip / LCD output | Not performed |

This proves that the Mali userspace can create a GBM window surface, render to
it, swap, and acquire the resulting front buffer while ArkOS remains running.
It does **not** prove that the buffer was scanned out to the physical panel.
The active EmulationStation/KMS display lifecycle must retain ownership until
a separately authorized presentation integration test is designed.

Reproducible target-side test:
`tools/gbm_window_surface_swap.py`

Run on the R36S with:
```sh
python3 tools/gbm_window_surface_swap.py
```

The script uses only the exact passing Mali blob and /dev/dri/card0; it creates
and destroys its GBM/EGL objects without a modeset or framebuffer write.

## Active display connector snapshot

A read-only sysfs/proc audit after GBM swap qualification reported:

- Connector `card0-DSI-1`: `connected`, `enabled`.
- Advertised active mode: `640x480p107`.
- Nodes `/dev/dri/card0`, `/dev/dri/renderD128`, `/dev/fb0` and `/dev/mali0` are present.
- The process-FD scan found no open descriptor to those four nodes at the instant of the scan.
- DRM debugfs client/state files were not available through the inspected paths, so the current DRM master and the exact scanout owner are not proven by this snapshot.

The connector being enabled does not authorize a new modeset or pageflip. Keep visible scanout testing separate until display ownership is identified and a controlled handoff/restore procedure exists.

## EmulationStation and scanout ownership snapshot

A separate read-only process/fd audit on the live R36S observed:

- EmulationStation wrapper PID 542 and renderer PID 560 were running.
- Renderer PID 560 had 10 threads and approximately 90 MiB resident memory at that snapshot.
- PID 560 had `/dev/mali0` open (fd 8).
- Its memory map contained both `/usr/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-wayland-gbm.so` and `/usr/local/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-gbm.so`.
- The inspected process descriptors did not include `/dev/dri/card0` or `/dev/fb0` at that instant.
- `/sys/class/drm/card0-DSI-1` remained connected and enabled; fb0 reported 640x480 virtual size at 32 bpp.
- The DRM device uevent identifies the kernel driver as `rockchip-drm`.

This is not enough to identify the current KMS DRM master or the display owner. In particular, the presence of two Mali userspace blobs in EmulationStation means a new process must not overwrite global EGL/GBM links or change its environment. A libdrm read-only CRTC/plane snapshot is the next diagnostic; visible scanout/pageflip remains prohibited until the current CRTC framebuffer and ownership/lifecycle are understood.

Reproducible process and connector audit: `tools/drm_display_audit.py`.
## Candidate presentation backends

1. Existing ArkOS EGL/GLES — now qualified for off-screen rendering when the exact /usr/local GBM blob is loaded consistently. Display presentation is still a separate gate.
2. Host EGL broker — if ART/Bionic cannot safely load the ArkOS vendor userspace, a small ArkOS-native process can own the EGL/GLES context. The Android side can communicate through shared-memory command/data queues and explicit synchronization. It must preserve the ArkOS display lifecycle.
3. Framebuffer diagnostic fallback — only for proving pixel output. It does not provide a viable Roblox 3D renderer.

Do not install Panfrost, replace libmali, use PanVK, alter system symlinks, or assume Vulkan is available. A userland library alone cannot create a missing kernel DRM driver.

## Remaining qualification gates

- Qualify visible KMS scanout/pageflip at 640x480 under the existing ArkOS display lifecycle; first identify the current DRM master and active connector/CRTC, then design a test that does not steal display ownership from EmulationStation.
- Implement the Android EGL/Surface bridge and test an unchanged sample APK that uses libEGL/libGLESv2.
- Test native Roblox engine rendering only after framework/JNI startup is independently stable.

A successful EGL pbuffer and triangle test is not proof of Android SurfaceView, swapchain presentation, input focus or Roblox rendering. These remain separate acceptance gates.

## Memory and rendering budget

The R36S has a small shared-memory budget. The first backend should use one 640x480 RGBA buffer (about 1.17 MiB), bounded double buffering only if the driver requires it, and avoid unnecessary CPU copies. GPU allocations, Java heap, ART heap, extracted APKs and native engine memory must all be measured before enabling gameplay. No 720p or high-refresh target is assumed.
