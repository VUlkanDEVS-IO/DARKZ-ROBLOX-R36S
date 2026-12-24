#!/usr/bin/env python3
"""Non-presenting GBM window-surface/EGL swap qualification for the R36S."""
import ctypes, os, json
driver = "/usr/local/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-gbm.so"
result = {"driver": driver, "target_size": [640, 480], "modeset": False, "lcd_output": False}
lib = None
fd = None
gbm_device = None
gbm_surface = None
display = None
egl_surface = None
context = None
bo = None
try:
    lib = ctypes.CDLL(driver, mode=os.RTLD_LOCAL)
    def fn(name, args, ret=None):
        f = getattr(lib, name)
        f.argtypes = args
        if ret is not None: f.restype = ret
        return f
    u = ctypes.c_uint
    i = ctypes.c_int
    vp = ctypes.c_void_p
    fn("gbm_create_device", [i], vp)
    fn("gbm_device_destroy", [vp])
    fn("gbm_surface_create", [vp, u, u, u, u], vp)
    fn("gbm_surface_destroy", [vp])
    fn("gbm_surface_lock_front_buffer", [vp], vp)
    fn("gbm_surface_release_buffer", [vp, vp])
    fn("gbm_bo_get_width", [vp], u)
    fn("gbm_bo_get_height", [vp], u)
    fn("gbm_bo_get_format", [vp], u)
    fd = os.open("/dev/dri/card0", os.O_RDWR | os.O_CLOEXEC)
    gbm_device = lib.gbm_create_device(fd)
    result["gbm_device"] = bool(gbm_device)
    if not gbm_device: raise RuntimeError("gbm_create_device failed")
    GBM_FORMAT_XRGB8888 = 0x34325258
    GBM_BO_USE_SCANOUT = 1
    GBM_BO_USE_RENDERING = 4
    gbm_surface = lib.gbm_surface_create(gbm_device, 640, 480, GBM_FORMAT_XRGB8888, GBM_BO_USE_SCANOUT | GBM_BO_USE_RENDERING)
    result["gbm_window_surface"] = bool(gbm_surface)
    if not gbm_surface: raise RuntimeError("gbm_surface_create XRGB8888 failed")
    fn("eglGetProcAddress", [ctypes.c_char_p], vp)
    lib.eglGetError.restype = u
    p = lib.eglGetProcAddress(b"eglGetPlatformDisplayEXT")
    if not p: raise RuntimeError("eglGetPlatformDisplayEXT unavailable")
    getd = ctypes.CFUNCTYPE(vp, u, vp, vp)(p)
    display = getd(0x31D7, gbm_device, None)
    if not display: raise RuntimeError("egl GBM display is NULL")
    fn("eglInitialize", [vp, ctypes.POINTER(i), ctypes.POINTER(i)], u)
    major, minor = i(), i()
    if not lib.eglInitialize(display, ctypes.byref(major), ctypes.byref(minor)):
        raise RuntimeError("eglInitialize error 0x%04x" % lib.eglGetError())
    result["egl_version"] = [major.value, minor.value]
    fn("eglBindAPI", [u], u)
    if not lib.eglBindAPI(0x30A0): raise RuntimeError("eglBindAPI GLES failed")
    EGL_NONE = 0x3038
    attrs = (i * 13)(0x3033, 4, 0x3040, 4, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 0, EGL_NONE)
    configs = (vp * 1)()
    count = i()
    fn("eglChooseConfig", [vp, ctypes.POINTER(i), ctypes.POINTER(vp), i, ctypes.POINTER(i)], u)
    if not lib.eglChooseConfig(display, attrs, configs, 1, ctypes.byref(count)) or count.value < 1:
        raise RuntimeError("no EGL window config for GLES2")
    native_id = i()
    fn("eglGetConfigAttrib", [vp, vp, i, ctypes.POINTER(i)], u)
    lib.eglGetConfigAttrib(display, configs[0], 0x302E, ctypes.byref(native_id))
    result["egl_native_visual_id"] = "0x%08x" % (native_id.value & 0xffffffff)
    fn("eglCreateWindowSurface", [vp, vp, vp, ctypes.POINTER(i)], vp)
    egl_surface = lib.eglCreateWindowSurface(display, configs[0], gbm_surface, None)
    result["egl_window_surface"] = bool(egl_surface)
    if not egl_surface: raise RuntimeError("eglCreateWindowSurface error 0x%04x" % lib.eglGetError())
    fn("eglCreateContext", [vp, vp, vp, ctypes.POINTER(i)], vp)
    context = lib.eglCreateContext(display, configs[0], None, (i * 3)(0x3098, 2, EGL_NONE))
    result["gles2_context"] = bool(context)
    if not context: raise RuntimeError("eglCreateContext error 0x%04x" % lib.eglGetError())
    fn("eglMakeCurrent", [vp, vp, vp, vp], u)
    if not lib.eglMakeCurrent(display, egl_surface, egl_surface, context):
        raise RuntimeError("eglMakeCurrent error 0x%04x" % lib.eglGetError())
    fn("glClearColor", [ctypes.c_float]*4)
    fn("glClear", [u])
    fn("glFinish", [])
    fn("glGetError", [], u)
    lib.glClearColor(0.12, 0.42, 0.76, 1.0)
    lib.glClear(0x4000)
    lib.glFinish()
    result["gl_error_before_swap"] = "0x%04x" % lib.glGetError()
    fn("eglSwapBuffers", [vp, vp], u)
    swapped = bool(lib.eglSwapBuffers(display, egl_surface))
    result["egl_swap_buffers"] = swapped
    if not swapped: raise RuntimeError("eglSwapBuffers error 0x%04x" % lib.eglGetError())
    bo = lib.gbm_surface_lock_front_buffer(gbm_surface)
    result["front_buffer_locked"] = bool(bo)
    if not bo: raise RuntimeError("gbm_surface_lock_front_buffer returned NULL")
    result["front_buffer"] = {
        "width": int(lib.gbm_bo_get_width(bo)),
        "height": int(lib.gbm_bo_get_height(bo)),
        "format": "0x%08x" % lib.gbm_bo_get_format(bo),
    }
    result["pass"] = (
        swapped and result["gl_error_before_swap"] == "0x0000" and
        result["front_buffer"]["width"] == 640 and result["front_buffer"]["height"] == 480
    )
except Exception as ex:
    result["pass"] = False
    result["error"] = type(ex).__name__ + ": " + str(ex)
finally:
    try:
        if bo and gbm_surface: lib.gbm_surface_release_buffer(gbm_surface, bo)
    except Exception: pass
    try:
        if display and lib:
            if context:
                lib.eglMakeCurrent(display, None, None, None)
                lib.eglDestroyContext(display, context)
            if egl_surface: lib.eglDestroySurface(display, egl_surface)
            lib.eglTerminate(display)
    except Exception: pass
    try:
        if gbm_surface and lib: lib.gbm_surface_destroy(gbm_surface)
    except Exception: pass
    try:
        if gbm_device and lib: lib.gbm_device_destroy(gbm_device)
    except Exception: pass
    try:
        if fd is not None: os.close(fd)
    except Exception: pass
print(json.dumps(result, indent=2))
raise SystemExit(0 if result.get("pass") else 1)
