# DARKZ P1 — Rook Conformance Adapter

## Purpose

Run selected Rook Luau conformance cases against the **existing embedded DARKZ Luau host** and compare their observations with output snapshots recorded in Roblox Studio. This is a behavioral test adapter, not a runtime integration.

## Pinned upstream source

- Repository: `AsyncFinn/rook`
- Revision: `81690e1c417c5c73b09e9330461990cf2bfc1985`
- License: Apache-2.0 (attribution and license link in `NOTICE-ROOK.md`)
- Case list and source pin: `tools/rook_conformance/source-lock.json`

The runner fetches unmodified case and expectation files from the pinned commit. No floating `main` URLs are used. `case-map.json` connects each case to the relevant DARKZ API names and subsystem areas, so the report can be used to prioritize manifest work.

## Initial coverage

14 cases across Instance errors/naming/coercion/member lookup, signals and hierarchy changes, scheduler order, and datatype/JSON/random behavior. The runner wraps each case in a coroutine, exposes Rook's `log(...)` convention, and advances the existing DARKZ deterministic scheduler through `DARKZ_STEP`. It reads each expectation file's `-- signals: immediate|deferred` header and configures that case's signal behavior before execution; a case is never compared under a different signal mode from its Studio snapshot. It does not add a second VM or replace the bootstrap.

## Run

```sh
python3 -m unittest discover -s tests -p 'test_rook_conformance.py' -v
python3 tools/rook_conformance/run.py \
  --host build/luau-compat/darkz-luau-host \
  --bootstrap roblox/compat/bootstrap.luau \
  --report build/rook-conformance-report.json
```

Use `--case instance/property_coercion` to run one case, or `--strict` to fail on any mismatch.

## Reading the report

- `pass`: DARKZ output exactly matches the pinned Studio snapshot after removing Studio-version/signal-mode headers.
- `mismatch`: output differs; inspect the unified diff and the Studio signal mode.
- `runtime_error`: the case did not complete successfully on the current host.
- The report records expected and actual lines, source revision, Studio version, signal mode and stderr.

The CI integration is intentionally **report-only** for Rook comparisons. The Rook run and artifact upload execute even if an earlier DARKZ smoke/regression assertion fails, provided the corresponding host build succeeded; this prevents an internal test failure from hiding the independent conformance report. The workflow itself still fails on a failed regression assertion. A mismatch is a useful finding, not an automatic bug verdict. Only stable, applicable cases should become gating regressions.

## Boundaries

- Rook's Rust runtime, engine, renderer, physics, network stack and dependencies are not imported.
- Rook's test output does not automatically upgrade API manifest statuses.
- A Studio snapshot is tied to its recorded Studio version and signal behavior; the runner preserves both in the report.
- The current known VM-level divergence is the Bindable serializer's handling of a list-constructor table with an interior nil: the pinned Studio snapshot observes an array boundary of 3 while this embedded Luau build observes 1. The adjacent explicit sparse-map case correctly observes 1. Do not special-case the serializer or edit the expected snapshot to force a pass; investigate compiler/table-boundary compatibility separately.
- CI/QEMU validates host execution, not the physical R36S.
