#!/usr/bin/env python3
"""Run pinned Rook Studio conformance cases against the existing DARKZ Luau host."""
from __future__ import annotations
import argparse
import difflib
import json
import subprocess
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOCK = Path(__file__).with_name("source-lock.json")
CASE_MAP = Path(__file__).with_name("case-map.json")
MARKER = "__DARKZ_ROOK_LOG__"

def fetch(url: str, retries: int = 5) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "DARKZ-Rook-Conformance/1.0"})
    retryable = {408, 425, 429, 500, 502, 503, 504}
    last_error: Exception | None = None
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            last_error = exc
            if exc.code not in retryable or attempt >= retries:
                break
            retry_after = exc.headers.get("Retry-After") if exc.headers else None
            try:
                delay = min(10.0, max(0.5, float(retry_after))) if retry_after else min(8.0, 0.5 * (2 ** attempt))
            except ValueError:
                delay = min(8.0, 0.5 * (2 ** attempt))
            time.sleep(delay)
        except (OSError, urllib.error.URLError) as exc:
            last_error = exc
            if attempt >= retries:
                break
            time.sleep(min(8.0, 0.5 * (2 ** attempt)))
    raise RuntimeError(f"cannot fetch pinned Rook input {url} after {retries + 1} attempts: {last_error}") from last_error

def strip_headers(text: str) -> tuple[list[str], dict]:
    lines = text.splitlines()
    metadata = {"studio": None, "signals": None}
    body = []
    for line in lines:
        if line.startswith("-- studio "):
            metadata["studio"] = line[len("-- studio "):]
        elif line.startswith("-- signals: "):
            metadata["signals"] = line[len("-- signals: "):]
        else:
            body.append(line.rstrip())
    while body and body[-1] == "":
        body.pop()
    return body, metadata

def make_wrapper(source: str, signal_behavior: str | None = None) -> str:
    # Rook cases use log(...) and may yield. Run them as a scheduled DARKZ
    # coroutine and advance the existing deterministic scheduler, not a new VM.
    return r'''
local __rook_lines = {}
DARKZ_SIGNAL_BEHAVIOR = __ROOK_SIGNAL_BEHAVIOR__
function log(...)
    local values = {}
    for i = 1, select("#", ...) do
        values[i] = tostring(select(i, ...))
    end
    table.insert(__rook_lines, table.concat(values, " "))
end
local __rook_done = false
task.spawn(function()
    local ok, err = pcall(function()
        __ROOK_CASE__
    end)
    if not ok then
        log("ERROR", err)
    end
    __rook_done = true
end)
local __rook_steps = 0
while not __rook_done and __rook_steps < 3600 do
    DARKZ_STEP(1 / 60)
    __rook_steps += 1
end
if not __rook_done then
    log("ERROR", "DARKZ conformance timeout after 60 simulated seconds")
end
for _, line in ipairs(__rook_lines) do
    print("__DARKZ_ROOK_LOG__" .. line)
end
'''.replace("__ROOK_CASE__", source).replace(
        "__ROOK_SIGNAL_BEHAVIOR__",
        repr(signal_behavior if signal_behavior in ("immediate", "deferred") else "deferred"),
    )

def run_case(host: Path, bootstrap: Path, case_id: str, source: str,
             expected: str, timeout: int, qemu: str | None = None) -> dict:
    wanted, meta = strip_headers(expected)
    with tempfile.TemporaryDirectory(prefix="darkz-rook-") as temp:
        script = Path(temp) / "case.luau"
        script.write_text(make_wrapper(source, meta["signals"]), encoding="utf-8")
        command = ([str(qemu), str(host)] if qemu else [str(host)])
        command += [str(bootstrap), str(script), "96", str(timeout)]
        proc = subprocess.run(
            command,
            text=True, capture_output=True, timeout=max(10, timeout / 1000 + 5),
        )
    actual = [line[len(MARKER):].rstrip()
              for line in proc.stdout.splitlines() if line.startswith(MARKER)]
    status = "pass" if proc.returncode == 0 and actual == wanted else "mismatch"
    if proc.returncode != 0 and not actual:
        status = "runtime_error"
    diff = list(difflib.unified_diff(
        wanted, actual, fromfile="Rook/Roblox-Studio", tofile="DARKZ",
        lineterm="", n=2,
    ))
    return {
        "id": case_id, "status": status, "studio": meta["studio"],
        "signal_behavior": meta["signals"], "exit_code": proc.returncode,
        "expected_lines": len(wanted), "actual_lines": len(actual),
        "expected": wanted, "actual": actual, "diff": diff,
        "stderr": proc.stderr.strip(),
        "host_summary": [x for x in proc.stdout.splitlines() if x.startswith("[DARKZ]")],
    }

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", type=Path, required=True)
    parser.add_argument("--bootstrap", type=Path, required=True)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--qemu", help="execute the ARM64 host through this QEMU user-mode binary")
    parser.add_argument("--case", action="append", help="run only this exact group/name (repeatable)")
    parser.add_argument("--timeout-ms", type=int, default=5000)
    parser.add_argument("--strict", action="store_true",
                        help="return non-zero for any conformance mismatch")
    args = parser.parse_args()
    if not args.host.is_file() or not args.bootstrap.is_file():
        parser.error("--host and --bootstrap must point to existing files")
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    case_map = json.loads(CASE_MAP.read_text(encoding="utf-8")).get("cases", {})
    selected = args.case or lock["cases"]
    unknown = sorted(set(selected) - set(lock["cases"]))
    if unknown:
        parser.error("unknown case(s): " + ", ".join(unknown))
    revision = lock["source"]["revision"]
    base = f"https://raw.githubusercontent.com/{lock['source']['repository']}/{revision}/conformance"
    results = []
    for case_id in selected:
        source_url = f"{base}/cases/{case_id}.luau"
        expected_url = f"{base}/expected/{case_id}.txt"
        try:
            source = fetch(source_url)
            expected = fetch(expected_url)
        except RuntimeError as exc:
            print(f"FETCH_ERROR {case_id}: {exc}", file=sys.stderr)
            results.append({
                "id": case_id, "status": "fetch_error",
                "source_url": source_url, "expected_url": expected_url,
                "error": str(exc), "api_refs": case_map.get(case_id, {}).get("api_refs", []),
                "areas": case_map.get(case_id, {}).get("areas", []),
                "expected_signal_behavior": case_map.get(case_id, {}).get("signal_behavior"),
            })
            continue
        result = run_case(args.host.resolve(), args.bootstrap.resolve(),
                          case_id, source, expected, args.timeout_ms,
                          (shutil.which(args.qemu) or args.qemu) if args.qemu else None)
        result["api_refs"] = case_map.get(case_id, {}).get("api_refs", [])
        result["areas"] = case_map.get(case_id, {}).get("areas", [])
        result["expected_signal_behavior"] = case_map.get(case_id, {}).get("signal_behavior")
        results.append(result)
        print(f"{'PASS' if result['status'] == 'pass' else 'DIFF'} {case_id} "
              f"({result.get('actual_lines', 0)}/{result.get('expected_lines', 0)} lines)")
        if result["status"] != "pass":
            for line in result.get("diff", [])[:80]:
                print(line)
            if result.get("stderr"):
                print("stderr:", result["stderr"])
    counts = {name: sum(x["status"] == name for x in results)
              for name in ("pass", "mismatch", "runtime_error", "fetch_error")}
    report = {
        "schema_version": 1, "source": lock["source"],
        "runtime": "existing DARKZ embedded Luau host",
        "mode": "strict" if args.strict else "report-only",
        "summary": {"total": len(results), **counts},
        "cases": results,
        "interpretation": "Rook's Studio snapshots are behavioral references. "
                          "Differences do not automatically change API manifest status.",
    }
    encoded = json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(encoded, encoding="utf-8")
        print(f"REPORT {args.report}")
    print(f"SUMMARY {counts['pass']} passed, {counts['mismatch']} mismatched, "
          f"{counts['runtime_error']} runtime errors, {counts['fetch_error']} fetch errors")
    if counts["fetch_error"]:
        return 2
    return 1 if args.strict and (counts["mismatch"] or counts["runtime_error"]) else 0

if __name__ == "__main__":
    raise SystemExit(main())
