import os
import pathlib
import subprocess
import tempfile
import unittest

PROBE = os.environ.get("DARKZ_AR_PROBE", "")


def write(root: pathlib.Path, relative: str, content: str):
    target = root / relative.lstrip("/")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")


class ProbeFixtureTests(unittest.TestCase):
    def setUp(self):
        if not PROBE or not pathlib.Path(PROBE).is_file():
            self.skipTest("DARKZ_AR_PROBE is not set to a built probe executable")
        self.temp = tempfile.TemporaryDirectory(prefix="darkz-ar-probe-")
        self.root = pathlib.Path(self.temp.name)
        write(self.root, "/proc/meminfo", "MemTotal:        1024000 kB\nMemAvailable:     512000 kB\n")
        write(self.root, "/proc/cpuinfo", "processor : 0\nmodel name : ARMv8 Processor\n")
        write(self.root, "/proc/net/route",
              "Iface Destination Gateway Flags RefCnt Use Metric Mask\n"
              "wlan0 00000000 0101A8C0 0003 0 0 0 00000000\n")
        write(self.root, "/sys/class/net/wlan0/operstate", "up\n")
        (self.root / "sys/class/net/wlan0/wireless").mkdir(parents=True, exist_ok=True)
        write(self.root, "/sys/module/mali_kbase/version", "r12p0\n")
        write(self.root, "/sys/class/graphics/fb0/virtual_size", "640,480\n")
        write(self.root, "/proc/device-tree/compatible", "rockchip,rk3326\0vendor,r36s\n")
        (self.root / "dev/input").mkdir(parents=True, exist_ok=True)
        (self.root / "dev/mali0").write_text("fixture only", encoding="utf-8")
        (self.root / "roms/ports").mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        self.temp.cleanup()

    def run_probe(self):
        return subprocess.run(
            [PROBE, "--root", str(self.root)],
            check=True, text=True, capture_output=True, timeout=5
        ).stdout

    def test_reports_memory_kernel_and_page_gate(self):
        output = self.run_probe()
        self.assertIn("MemTotal: 1000 MiB", output)
        self.assertIn("MemAvailable: 500 MiB", output)
        self.assertIn("runtime page size:", output)
        self.assertIn("target page size is", output)

    def test_reports_gpu_and_framebuffer_without_opening_devices(self):
        output = self.run_probe()
        self.assertIn("mali_kbase version: r12p0", output)
        self.assertIn("framebuffer virtual size: 640,480", output)
        self.assertIn("/dev/mali0: present", output)
        self.assertIn("candidate userspace libraries:", output)

    def test_reports_wifi_without_changing_network(self):
        output = self.run_probe()
        self.assertIn("interface wlan0: state=up, wireless=yes", output)
        self.assertIn("default IPv4 route: wlan0", output)
        self.assertIn("SSID: not queried in fixture", output)
        self.assertIn("No Wi-Fi credentials or network settings were read or changed.", output)

    def test_missing_apparatus_is_reported_not_fatal(self):
        output = self.run_probe()
        self.assertIn("readable event devices: 0", output)
        self.assertIn("Probe completed.", output)


if __name__ == "__main__":
    unittest.main(verbosity=2)
