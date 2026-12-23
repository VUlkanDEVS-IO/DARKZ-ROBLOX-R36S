#!/usr/bin/env python3
"""Patch Vinix's VNI1 receiver with Android gamepad KeyEvent and joystick axes."""
from __future__ import annotations
import argparse
import pathlib
import subprocess
import sys

VINIX_COMMIT = "a153aced8f8590c3af3c77f647b009bd2c379ddd"

class PatchError(RuntimeError):
    pass

def git(root: pathlib.Path, *args: str) -> str:
    result = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if result.returncode:
        raise PatchError(result.stderr.strip() or "git command failed")
    return result.stdout.strip()

def replace_once(path: pathlib.Path, old: str, new: str) -> None:
    source = path.read_text(encoding="utf-8")
    count = source.count(old)
    if count != 1:
        raise PatchError(f"{path}: expected one anchor, found {count}")
    path.write_text(source.replace(old, new), encoding="utf-8", newline="\n")

def patch(root: pathlib.Path) -> None:
    head = git(root, "rev-parse", "HEAD")
    if head != VINIX_COMMIT:
        raise PatchError(f"expected Vinix {VINIX_COMMIT}, got {head}")

    runtime = root / "build-support/android/nativews/runtime.v"
    replace_once(runtime, "\tinput         i32\n",
        "\tinput         i32\n\tgamepad_down_time [256]i64\n")

    views = root / "build-support/android/nativews/ws_views.v"
    insert = """fn ws_gamepad_key(e voidptr, event &WsEvent) {
\tunsafe {
\t\tif ws.activity == nil || event.value <= 0 || event.value >= 256 || (event.x != 0 && event.x != 1) {
\t\t\treturn
\t\t}
\t\tcode := int(event.value)
\t\tnow := ws_millis()
\t\tmut down_time := ws.gamepad_down_time[code]
\t\tif event.x == 0 {
\t\t\tif down_time == 0 { down_time = now }
\t\t\tws.gamepad_down_time[code] = down_time
\t\t} else if down_time == 0 {
\t\t\tdown_time = now
\t\t}
\t\targs := [
\t\t\tValue{ j: down_time },
\t\t\tValue{ j: now },
\t\t\tValue{ i: event.x },
\t\t\tValue{ i: code },
\t\t\tValue{ i: 0 },
\t\t\tValue{ i: 0 },
\t\t\tValue{ i: 0 },
\t\t\tValue{ i: int(event.length) },
\t\t\tValue{ i: 0 },
\t\t\tValue{ i: int(event.y) }
\t\t]!
\t\tkey := new_object(e, c'android/view/KeyEvent', c'(JJIIIIIIII)V', &args[0])
\t\tif key == nil || pending(e) { return }
\t\tkey_args := [Value{ l: key }]!
\t\tboolean(e, ws.activity, c'android/app/Activity', c'dispatchKeyEvent',
\t\t\tc'(Landroid/view/KeyEvent;)Z', &key_args[0])
\t\tDrop(slot(e, 22))(e, key)
\t\tif event.x == 1 { ws.gamepad_down_time[code] = 0 }
\t\tws_mark()
\t}
}

fn ws_gamepad_axis(e voidptr, event &WsEvent) {
\tunsafe {
\t\tif ws.activity == nil || event.x < 0 || event.x > 31 { return }
\t\tnow := ws_millis()
\t\tnormalized := f32(event.value) / 32767.0
\t\targs := [
\t\t\tValue{ j: now },
\t\t\tValue{ j: now },
\t\t\tValue{ i: 2 },
\t\t\tValue{ f: f32(0) },
\t\t\tValue{ f: f32(0) },
\t\t\tValue{ i: 0 }
\t\t]!
\t\tmotion := new_object(e, c'android/view/MotionEvent', c'(JJIFFI)V', &args[0])
\t\tif motion == nil || pending(e) { return }
\t\tsource_args := [Value{ i: int(event.y) }]!
\t\tcall(e, motion, c'android/view/InputEvent', c'setSource', c'(I)V', &source_args[0])
\t\taxis_args := [
\t\t\tValue{ i: int(event.x) },
\t\t\tValue{ f: normalized },
\t\t\tValue{ i: 0 }
\t\t]!
\t\tcall(e, motion, c'android/view/MotionEvent', c'setAxisValue', c'(IFI)V', &axis_args[0])
\t\tmotion_args := [Value{ l: motion }]!
\t\tboolean(e, ws.activity, c'android/app/Activity', c'dispatchGenericMotionEvent',
\t\t\tc'(Landroid/view/MotionEvent;)Z', &motion_args[0])
\t\tDrop(slot(e, 22))(e, motion)
\t}
}

"""
    replace_once(views, "fn ws_pointer(e voidptr, event &WsEvent) {", insert + "fn ws_pointer(e voidptr, event &WsEvent) {")

    old = """\tif event.kind == 4 {
\t\tunsafe {
\t\t\tbytes := &u8(C.alloca(4096))
\t\t\tmut read := usize(0)
\t\t\tfor read < usize(event.length) {
\t\t\t\tws_trace_main(.input_text)
\t\t\t\tn := C.read(ws.input, &bytes[read], usize(event.length) - read)
\t\t\t\tif n <= 0 {
\t\t\t\t\tws.running = false
\t\t\t\t\treturn
\t\t\t\t}
\t\t\t\tread += usize(n)
\t\t\t}
\t\t\tws_keys(e, bytes, event.length)
\t\t}
\t} else {
\t\tws_pointer(e, &event)
\t}"""
    new = """\tif event.kind == 6 {
\t\tws_gamepad_key(e, &event)
\t} else if event.kind == 7 {
\t\tws_gamepad_axis(e, &event)
\t} else if event.kind == 4 {
\t\tunsafe {
\t\t\tbytes := &u8(C.alloca(4096))
\t\t\tmut read := usize(0)
\t\t\tfor read < usize(event.length) {
\t\t\t\tws_trace_main(.input_text)
\t\t\t\tn := C.read(ws.input, &bytes[read], usize(event.length) - read)
\t\t\t\tif n <= 0 {
\t\t\t\t\tws.running = false
\t\t\t\t\treturn
\t\t\t\t}
\t\t\t\tread += usize(n)
\t\t\t}
\t\t\tws_keys(e, bytes, event.length)
\t\t}
\t} else {
\t\tws_pointer(e, &event)
\t}"""
    replace_once(views, old, new)
    print(f"Applied DARKZ R36S VNI1 gamepad patch to {VINIX_COMMIT}")

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=pathlib.Path, required=True)
    args = parser.parse_args()
    try:
        patch(args.source_root.resolve())
    except (OSError, PatchError) as exc:
        print(f"patch-vinix-r36s: {exc}", file=sys.stderr)
        return 2
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
