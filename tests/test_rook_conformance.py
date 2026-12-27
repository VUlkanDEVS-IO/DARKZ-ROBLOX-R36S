import importlib.util
import io
import unittest
from unittest import mock
import urllib.error
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "tools/rook_conformance/run.py"
SPEC = importlib.util.spec_from_file_location("darkz_rook_conformance", SCRIPT)
RUNNER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RUNNER)

class RookConformanceAdapterTests(unittest.TestCase):
    def test_strips_studio_headers_and_keeps_signal_mode(self):
        body, meta = RUNNER.strip_headers(
            "-- studio 0.741\n-- signals: deferred\nalpha 1\nbeta 2\n"
        )
        self.assertEqual(body, ["alpha 1", "beta 2"])
        self.assertEqual(meta, {"studio": "0.741", "signals": "deferred"})

    def test_wrapper_schedules_case_and_steps_existing_scheduler(self):
        source = RUNNER.make_wrapper("log('hello')")
        self.assertIn("task.spawn(function()", source)
        self.assertIn("DARKZ_STEP(1 / 60)", source)
        self.assertIn("DARKZ_SIGNAL_BEHAVIOR = 'deferred'", source)
        immediate = RUNNER.make_wrapper("log('immediate')", "immediate")
        self.assertIn("DARKZ_SIGNAL_BEHAVIOR = 'immediate'", immediate)
        self.assertIn("__DARKZ_ROOK_LOG__", source)
        self.assertIn("log('hello')", source)

    def test_fetch_retries_transient_github_503(self):
        unavailable = urllib.error.HTTPError(
            "https://raw.githubusercontent.com/pinned", 503,
            "Backend.max_conn reached", {}, None
        )
        with mock.patch.object(
            RUNNER.urllib.request, "urlopen",
            side_effect=[unavailable, io.BytesIO(b"pinned content")],
        ) as urlopen, mock.patch.object(RUNNER.time, "sleep") as sleep:
            self.assertEqual(RUNNER.fetch("https://raw.githubusercontent.com/pinned"), "pinned content")
        self.assertEqual(urlopen.call_count, 2)
        sleep.assert_called_once()

    def test_lock_is_pinned_and_case_ids_are_unique(self):
        import json
        lock = json.loads((SCRIPT.parent / "source-lock.json").read_text())
        self.assertEqual(len(lock["source"]["revision"]), 40)
        self.assertEqual(len(lock["cases"]), len(set(lock["cases"])))
        self.assertTrue(all("/" in case for case in lock["cases"]))
        mapping = json.loads((SCRIPT.parent / "case-map.json").read_text())["cases"]
        self.assertTrue(set(lock["cases"]).issubset(mapping))
        self.assertTrue(all(mapping[case]["api_refs"] for case in lock["cases"]))

if __name__ == "__main__":
    unittest.main()
