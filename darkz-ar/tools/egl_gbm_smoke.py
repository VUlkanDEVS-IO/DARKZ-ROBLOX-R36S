#!/usr/bin/env python3
"""Off-screen EGL/GBM/GLES smoke test for the R36S Mali userspace.

This opens the selected GBM device, creates a 640x480 EGL pbuffer and GLES2
context, compiles/links shaders, draws a triangle, and reads one pixel back.
It never modesets DRM, opens fbdev, changes global library links, or writes
persistent configuration.
"""
from __future__ import annotations

import argparse
import ctypes
import json
import os
import sys
from typing import Any

EGL_NONE = 0x3038
EGL_PLATFORM_GBM_KHR = 0x31D7
EGL_OPENGL_ES_API = 0x30A0
EGL_SURFACE_TYPE = 0x3033
EGL_PBUFFER_BIT = 0x0001
EGL_RENDERABLE_TYPE = 0x3040
EGL_OPENGL_ES2_BIT = 0x0004
EGL_RED_SIZE = 0x3024
EGL_GREEN_SIZE = 0x3023
EGL_BLUE_SIZE = 0x3022
EGL_ALPHA_SIZE = 0x3021
EGL_WIDTH = 0x3057
EGL_HEIGHT = 0x3056
EGL_CONTEXT_CLIENT_VERSION = 0x3098

GL_VERTEX_SHADER = 0x8B31
GL_FRAGMENT_SHADER = 0x8B30
GL_COMPILE_STATUS = 0x8B81
GL_LINK_STATUS = 0x8B82
GL_FLOAT = 0x1406
GL_TRIANGLES = 0x0004
GL_COLOR_BUFFER_BIT = 0x4000
GL_RGBA = 0x1908
GL_UNSIGNED_BYTE = 0x1401

VERTEX_SOURCE = (
    b"attribute vec2 a_position;"
    b"void main(){gl_Position=vec4(a_position,0.0,1.0);}"
)
FRAGMENT_SOURCE = (
    b"precision mediump float;"
    b"void main(){gl_FragColor=vec4(0.10,0.80,0.20,1.0);}"
)
EXPECTED_PIXEL = (26, 204, 51, 255)


def bind(library: ctypes.CDLL, name: str, args: list[Any], result: Any = None):
    function = getattr(library, name)
    function.argtypes = args
    if result is not None:
        function.restype = result
    return function


def shader_log(library: ctypes.CDLL, shader: int) -> str:
    length = ctypes.c_int()
    bind(library, "glGetShaderiv", [ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_int)])(
        shader, 0x8B84, ctypes.byref(length)
    )
    if length.value <= 1:
        return ""
    buffer = ctypes.create_string_buffer(length.value)
    written = ctypes.c_int()
    bind(
        library,
        "glGetShaderInfoLog",
        [ctypes.c_uint, ctypes.c_int, ctypes.POINTER(ctypes.c_int), ctypes.c_char_p],
    )(shader, length.value, ctypes.byref(written), buffer)
    return buffer.value.decode("utf-8", "replace")


def program_log(library: ctypes.CDLL, program: int) -> str:
    length = ctypes.c_int()
    bind(library, "glGetProgramiv", [ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_int)])(
        program, 0x8B84, ctypes.byref(length)
    )
    if length.value <= 1:
        return ""
    buffer = ctypes.create_string_buffer(length.value)
    written = ctypes.c_int()
    bind(
        library,
        "glGetProgramInfoLog",
        [ctypes.c_uint, ctypes.c_int, ctypes.POINTER(ctypes.c_int), ctypes.c_char_p],
    )(program, length.value, ctypes.byref(written), buffer)
    return buffer.value.decode("utf-8", "replace")


def run(driver_path: str, device_path: str, width: int, height: int) -> dict[str, Any]:
    result: dict[str, Any] = {
        "driver": driver_path,
        "device": device_path,
        "target_size": [width, height],
        "display_touched": False,
    }
    fd: int | None = None
    gbm_device = display = surface = context = None
    library: ctypes.CDLL | None = None
    try:
        library = ctypes.CDLL(driver_path, mode=os.RTLD_LOCAL)
        bind(library, "gbm_create_device", [ctypes.c_int], ctypes.c_void_p)
        bind(library, "gbm_device_destroy", [ctypes.c_void_p])
        fd = os.open(device_path, os.O_RDWR | os.O_CLOEXEC)
        gbm_device = library.gbm_create_device(fd)
        result["gbm_device"] = bool(gbm_device)
        if not gbm_device:
            raise RuntimeError("gbm_create_device returned NULL")

        get_proc = bind(library, "eglGetProcAddress", [ctypes.c_char_p], ctypes.c_void_p)
        get_platform_display_ptr = get_proc(b"eglGetPlatformDisplayEXT")
        result["eglGetPlatformDisplayEXT"] = bool(get_platform_display_ptr)
        if not get_platform_display_ptr:
            raise RuntimeError("eglGetPlatformDisplayEXT is unavailable")
        get_platform_display = ctypes.CFUNCTYPE(
            ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_void_p
        )(get_platform_display_ptr)
        display = get_platform_display(EGL_PLATFORM_GBM_KHR, gbm_device, None)
        result["egl_display"] = bool(display)
        if not display:
            raise RuntimeError("GBM EGL display creation failed")

        get_error = bind(library, "eglGetError", [], ctypes.c_uint)
        initialize = bind(
            library,
            "eglInitialize",
            [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)],
            ctypes.c_uint,
        )
        major, minor = ctypes.c_int(), ctypes.c_int()
        if not initialize(display, ctypes.byref(major), ctypes.byref(minor)):
            result["egl_error"] = f"0x{get_error():04x}"
            raise RuntimeError("eglInitialize failed")
        result["egl_initialized"] = True
        result["egl_version"] = [major.value, minor.value]

        query_string = bind(library, "eglQueryString", [ctypes.c_void_p, ctypes.c_int], ctypes.c_char_p)
        for key, enum in (
            ("egl_vendor", 0x3053),
            ("egl_version_string", 0x3054),
            ("egl_extensions", 0x3055),
        ):
            value = query_string(display, enum)
            result[key] = value.decode("utf-8", "replace") if value else None

        bind_api = bind(library, "eglBindAPI", [ctypes.c_uint], ctypes.c_uint)
        if not bind_api(EGL_OPENGL_ES_API):
            result["egl_error"] = f"0x{get_error():04x}"
            raise RuntimeError("eglBindAPI(GLES) failed")

        attributes = (ctypes.c_int * 13)(
            EGL_SURFACE_TYPE, EGL_PBUFFER_BIT,
            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT,
            EGL_RED_SIZE, 8,
            EGL_GREEN_SIZE, 8,
            EGL_BLUE_SIZE, 8,
            EGL_ALPHA_SIZE, 8,
            EGL_NONE,
        )
        configurations = (ctypes.c_void_p * 1)()
        configuration_count = ctypes.c_int()
        choose_config = bind(
            library,
            "eglChooseConfig",
            [
                ctypes.c_void_p,
                ctypes.POINTER(ctypes.c_int),
                ctypes.POINTER(ctypes.c_void_p),
                ctypes.c_int,
                ctypes.POINTER(ctypes.c_int),
            ],
            ctypes.c_uint,
        )
        if not choose_config(
            display, attributes, configurations, 1, ctypes.byref(configuration_count)
        ) or configuration_count.value < 1:
            result["egl_error"] = f"0x{get_error():04x}"
            raise RuntimeError("no GLES2 pbuffer EGL config")

        create_pbuffer = bind(
            library,
            "eglCreatePbufferSurface",
            [ctypes.c_void_p, ctypes.c_void_p, ctypes.POINTER(ctypes.c_int)],
            ctypes.c_void_p,
        )
        pbuffer_attributes = (ctypes.c_int * 5)(
            EGL_WIDTH, width, EGL_HEIGHT, height, EGL_NONE
        )
        surface = create_pbuffer(display, configurations[0], pbuffer_attributes)
        result["pbuffer_created"] = bool(surface)
        if not surface:
            result["egl_error"] = f"0x{get_error():04x}"
            raise RuntimeError("eglCreatePbufferSurface failed")

        create_context = bind(
            library,
            "eglCreateContext",
            [
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.POINTER(ctypes.c_int),
            ],
            ctypes.c_void_p,
        )
        context_attributes = (ctypes.c_int * 3)(EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE)
        context = create_context(display, configurations[0], None, context_attributes)
        result["gles2_context_created"] = bool(context)
        if not context:
            result["egl_error"] = f"0x{get_error():04x}"
            raise RuntimeError("eglCreateContext(GLES2) failed")

        make_current = bind(
            library,
            "eglMakeCurrent",
            [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p],
            ctypes.c_uint,
        )
        if not make_current(display, surface, surface, context):
            result["egl_error"] = f"0x{get_error():04x}"
            raise RuntimeError("eglMakeCurrent failed")

        get_gl_string = bind(library, "glGetString", [ctypes.c_uint], ctypes.c_char_p)
        for key, enum in (
            ("gl_vendor", 0x1F00),
            ("gl_renderer", 0x1F01),
            ("gl_version", 0x1F02),
            ("glsl_version", 0x8B8C),
        ):
            value = get_gl_string(enum)
            result[key] = value.decode("utf-8", "replace") if value else None

        create_shader = bind(library, "glCreateShader", [ctypes.c_uint], ctypes.c_uint)
        shader_source = bind(
            library,
            "glShaderSource",
            [ctypes.c_uint, ctypes.c_int, ctypes.POINTER(ctypes.c_char_p), ctypes.c_void_p],
        )
        compile_shader = bind(library, "glCompileShader", [ctypes.c_uint])
        get_shader_iv = bind(
            library, "glGetShaderiv", [ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_int)]
        )
        vertex_shader = create_shader(GL_VERTEX_SHADER)
        vertex_sources = (ctypes.c_char_p * 1)(VERTEX_SOURCE)
        shader_source(vertex_shader, 1, vertex_sources, None)
        compile_shader(vertex_shader)
        status = ctypes.c_int()
        get_shader_iv(vertex_shader, GL_COMPILE_STATUS, ctypes.byref(status))
        result["vertex_shader_compiled"] = bool(status.value)
        if not status.value:
            result["vertex_shader_log"] = shader_log(library, vertex_shader)
            raise RuntimeError("vertex shader compilation failed")

        fragment_shader = create_shader(GL_FRAGMENT_SHADER)
        fragment_sources = (ctypes.c_char_p * 1)(FRAGMENT_SOURCE)
        shader_source(fragment_shader, 1, fragment_sources, None)
        compile_shader(fragment_shader)
        get_shader_iv(fragment_shader, GL_COMPILE_STATUS, ctypes.byref(status))
        result["fragment_shader_compiled"] = bool(status.value)
        if not status.value:
            result["fragment_shader_log"] = shader_log(library, fragment_shader)
            raise RuntimeError("fragment shader compilation failed")

        create_program = bind(library, "glCreateProgram", [], ctypes.c_uint)
        attach_shader = bind(library, "glAttachShader", [ctypes.c_uint, ctypes.c_uint])
        bind_attrib = bind(
            library, "glBindAttribLocation", [ctypes.c_uint, ctypes.c_uint, ctypes.c_char_p]
        )
        link_program = bind(library, "glLinkProgram", [ctypes.c_uint])
        get_program_iv = bind(
            library, "glGetProgramiv", [ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_int)]
        )
        program = create_program()
        attach_shader(program, vertex_shader)
        attach_shader(program, fragment_shader)
        bind_attrib(program, 0, b"a_position")
        link_program(program)
        get_program_iv(program, GL_LINK_STATUS, ctypes.byref(status))
        result["program_linked"] = bool(status.value)
        if not status.value:
            result["program_log"] = program_log(library, program)
            raise RuntimeError("shader program link failed")

        use_program = bind(library, "glUseProgram", [ctypes.c_uint])
        viewport = bind(library, "glViewport", [ctypes.c_int] * 4)
        clear_color = bind(library, "glClearColor", [ctypes.c_float] * 4)
        clear = bind(library, "glClear", [ctypes.c_uint])
        enable_attribute = bind(library, "glEnableVertexAttribArray", [ctypes.c_uint])
        vertex_attribute = bind(
            library,
            "glVertexAttribPointer",
            [
                ctypes.c_uint, ctypes.c_int, ctypes.c_uint, ctypes.c_ubyte,
                ctypes.c_int, ctypes.c_void_p,
            ],
        )
        draw_arrays = bind(library, "glDrawArrays", [ctypes.c_uint, ctypes.c_int, ctypes.c_int])
        finish = bind(library, "glFinish", [])
        read_pixels = bind(
            library,
            "glReadPixels",
            [
                ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                ctypes.c_uint, ctypes.c_uint, ctypes.c_void_p,
            ],
        )
        get_gl_error = bind(library, "glGetError", [], ctypes.c_uint)

        use_program(program)
        viewport(0, 0, width, height)
        clear_color(0.0, 0.0, 0.0, 1.0)
        clear(GL_COLOR_BUFFER_BIT)
        vertices = (ctypes.c_float * 6)(-0.8, -0.8, 0.8, -0.8, 0.0, 0.8)
        enable_attribute(0)
        vertex_attribute(0, 2, GL_FLOAT, 0, 0, ctypes.cast(vertices, ctypes.c_void_p))
        draw_arrays(GL_TRIANGLES, 0, 3)
        finish()

        pixel = (ctypes.c_ubyte * 4)()
        read_pixels(width // 2, height // 2, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, ctypes.byref(pixel))
        result["center_pixel_rgba"] = list(pixel)
        result["gl_error"] = f"0x{get_gl_error():04x}"
        result["triangle_render_pass"] = (
            result["gl_error"] == "0x0000"
            and all(abs(actual - expected) <= 3 for actual, expected in zip(pixel, EXPECTED_PIXEL))
        )
        result["pass"] = bool(result["triangle_render_pass"])
    except Exception as exc:
        result["pass"] = False
        result["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        if display is not None and library is not None:
            try:
                if context:
                    library.eglMakeCurrent(display, None, None, None)
                    library.eglDestroyContext(display, context)
                if surface:
                    library.eglDestroySurface(display, surface)
                library.eglTerminate(display)
            except Exception:
                pass
        if gbm_device is not None and library is not None:
            try:
                library.gbm_device_destroy(gbm_device)
            except Exception:
                pass
        if fd is not None:
            os.close(fd)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--driver",
        default="/usr/local/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-gbm.so",
        help="one exact libmali path providing GBM, EGL and GLES",
    )
    parser.add_argument("--device", default="/dev/dri/card0", help="DRM node used only for GBM")
    parser.add_argument("--width", type=int, default=640)
    parser.add_argument("--height", type=int, default=480)
    args = parser.parse_args()
    if not (1 <= args.width <= 8192 and 1 <= args.height <= 8192):
        parser.error("width and height must be between 1 and 8192")
    result = run(args.driver, args.device, args.width, args.height)
    print(json.dumps(result, indent=2))
    return 0 if result.get("pass") else 1


if __name__ == "__main__":
    raise SystemExit(main())
