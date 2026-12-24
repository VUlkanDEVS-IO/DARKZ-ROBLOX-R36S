#!/usr/bin/env python3
"""Read-only ArkOS DRM connector and display-owner audit for DARKZ-AR."""

import glob
import json
import os
import pathlib
import stat

def read_text(path):
    try:
        return pathlib.Path(path).read_text(encoding="utf-8", errors="replace").strip()
    except Exception as exc:
        return "<unavailable: " + type(exc).__name__ + ": " + str(exc) + ">"

result = {
    "operation": "read-only",
    "modeset": False,
    "pageflip": False,
    "framebuffer_write": False,
    "connectors": [],
    "drm_debugfs": {},
    "device_nodes": {},
    "open_drm_fds": [],
}

for pattern in ("/sys/class/drm/card0-*", "/sys/class/drm/card*-*"):
    for path in sorted(glob.glob(pattern)):
        name = os.path.basename(path)
        connector = {
            "name": name,
            "status": read_text(os.path.join(path, "status")),
            "enabled": read_text(os.path.join(path, "enabled")),
            "modes": read_text(os.path.join(path, "modes")),
        }
        if connector not in result["connectors"]:
            result["connectors"].append(connector)

for path in (
    "/sys/kernel/debug/dri/0/clients",
    "/sys/kernel/debug/dri/0/state",
    "/sys/kernel/debug/dri/0/name",
    "/sys/kernel/debug/dri/1/clients",
):
    if os.path.exists(path):
        result["drm_debugfs"][path] = read_text(path)

for path in ("/dev/dri/card0", "/dev/dri/renderD128", "/dev/fb0", "/dev/mali0"):
    try:
        st = os.stat(path)
        result["device_nodes"][path] = {
            "exists": True,
            "mode": oct(stat.S_IMODE(st.st_mode)),
            "uid": st.st_uid,
            "gid": st.st_gid,
        }
    except Exception as exc:
        result["device_nodes"][path] = {"exists": False, "error": str(exc)}

for pid in os.listdir("/proc"):
    if not pid.isdigit():
        continue
    fd_dir = "/proc/" + pid + "/fd"
    try:
        fds = os.listdir(fd_dir)
    except Exception:
        continue
    found = []
    for fd in fds:
        link = fd_dir + "/" + fd
        try:
            target = os.readlink(link)
        except Exception:
            continue
        if target in ("/dev/dri/card0", "/dev/dri/renderD128", "/dev/fb0"):
            found.append({"fd": fd, "target": target})
    if found:
        cmdline = read_text("/proc/" + pid + "/cmdline").replace("\x00", " ").strip()
        status = read_text("/proc/" + pid + "/status")
        result["open_drm_fds"].append({
            "pid": int(pid),
            "cmdline": cmdline[:300],
            "fds": found,
            "status_excerpt": "\n".join(status.splitlines()[:5]),
        })

result["open_drm_fds"].sort(key=lambda row: row["pid"])
print(json.dumps(result, indent=2))
