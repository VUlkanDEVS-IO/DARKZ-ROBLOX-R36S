from __future__ import annotations

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "config" / "android17-art-ld.config.txt"
RUNNER = ROOT / "tools" / "run_android_userspace.sh"


class Android17LinkerConfigTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.config = CONFIG.read_text(encoding="utf-8")
        cls.runner = RUNNER.read_text(encoding="utf-8")

    def test_android17_art_apex_directory_and_section(self) -> None:
        self.assertIn("dir.com.android.art = /apex/com.android.art/bin", self.config)
        self.assertIn("[com.android.art]", self.config)
        self.assertIn("namespace.com_android_art.visible = true", self.config)

    def test_default_namespace_exports_aosp_art_namespace(self) -> None:
        self.assertIn("additional.namespaces =", self.config)
        self.assertIn("com_android_art", self.config)
        self.assertIn("namespace.default.links = com_android_art", self.config)
        self.assertNotIn("namespace.art.", self.config)

    def test_system_namespace_owns_bionic_and_links_runtime_apex_namespaces(self) -> None:
        self.assertIn("namespace.system.visible = true", self.config)
        self.assertIn("namespace.system.search.paths = /system/${LIB}", self.config)
        self.assertIn("namespace.system.links = com_android_i18n,com_android_art", self.config)
        self.assertIn("namespace.system.link.com_android_os_statsd.shared_libs = libstatspull.so", self.config)
        self.assertIn("namespace.default.link.system.shared_libs += libz.so", self.config)
        self.assertIn("namespace.com_android_art.link.system.shared_libs += libz.so", self.config)

    def test_art_apex_exports_exact_runtime_dependencies(self) -> None:
        for library in (
            "libbase.so", "liblz4.so", "liblzma.so", "libnativebridge.so",
            "libnativeloader.so", "libnativehelper.so", "libsigchain.so",
            "libunwindstack.so", "heapprofd_client_api.so", "libc++.so",
        ):
            self.assertIn(
                f"namespace.com_android_art.link.system.shared_libs += {library}",
                self.config,
            )

    def test_art_apex_links_statsd_dependencies_without_copying_bionic(self) -> None:
        self.assertIn("namespace.com_android_art.links += com_android_os_statsd", self.config)
        self.assertIn(
            "namespace.com_android_art.link.com_android_os_statsd.shared_libs = libstatspull.so",
            self.config,
        )
        self.assertIn(
            "namespace.com_android_art.link.com_android_os_statsd.shared_libs += libstatssocket.so",
            self.config,
        )
        for library in ("libc.so", "libm.so", "libdl.so"):
            self.assertIn(
                f"namespace.com_android_art.link.system.shared_libs += {library}",
                self.config,
            )
    def test_ci_adds_only_temporary_library_paths(self) -> None:
        self.assertIn("config/android17-art-ld.config.txt", self.runner)
        self.assertIn("namespace.system.search.paths += /data/darkz-loader/lib64", self.config)
        self.assertIn("namespace.system.search.paths += /apex/com.android.tethering/${LIB}", self.config)

    def test_art_startup_diagnostics_include_platform_bootclasspath(self) -> None:
        self.assertIn('Android init environment definitions:', self.runner)
        self.assertIn('BOOTCLASSPATH|DEX2OATBOOTCLASSPATH', self.runner)
        self.assertIn('ANDROID_LOG_TAGS="*:v"', self.runner)
    def test_art_startup_diagnostics_include_boot_image_inventory(self) -> None:
        self.assertIn('find /system/framework/arm64 -maxdepth 1 -type f', self.runner)
        self.assertIn('-verbose:startup', self.runner)
    def test_art_failure_is_captured_without_erasing_runtime_log(self) -> None:
        self.assertIn('    if {', self.runner)
        self.assertIn('    } >"$OUT/art-runtime.log" 2>&1; then', self.runner)
        self.assertIn('art_rc=$?', self.runner)
    def test_art_does_not_receive_global_ld_library_path(self) -> None:
        art_invocations = [
            line for line in self.runner.splitlines()
            if "/bionic/bin/linker64" in line and '"$DALVIKVM"' in line
        ]
        self.assertEqual(len(art_invocations), 1)
        self.assertIn("LD_LIBRARY_PATH=/apex/com.android.art/lib64", art_invocations[0])
        self.assertNotIn("DARKZ_LD_LIBRARY_PATH", art_invocations[0])
        self.assertNotIn("/bionic/lib64", art_invocations[0])
        self.assertNotIn("/system/lib64", art_invocations[0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
