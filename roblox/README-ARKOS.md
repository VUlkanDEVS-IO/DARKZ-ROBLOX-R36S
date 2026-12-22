# DARKZ Luau Runtime — ArkOS ARM64 alpha

This package contains a statically linked AArch64 Linux executable and the offline Luau compatibility bootstrap. It does not install Android or ART.

## Run

From this directory on the R36S:

\`\`\`sh
chmod +x run-luau.sh
./run-luau.sh
\`\`\`

Run a different local Luau script:

\`\`\`sh
./run-luau.sh /path/to/script.luau
\`\`\`

Optional limits (defaults: 64 MiB Luau VM allocations and 5 seconds):

\`\`\`sh
DARKZ_MEMORY_LIMIT_MB=32 DARKZ_EXECUTION_LIMIT_MS=2000 ./run-luau.sh
\`\`\`

## Package layout

- \`bin/darkz-luau-host\`: static ARM64 Linux runtime.
- \`compat/bootstrap.luau\`: offline compatibility APIs.
- \`examples/compat-smoke.luau\`: first-run smoke test.
- \`run-luau.sh\`: launcher.

The binary was cross-compiled and executed in QEMU AArch64 user mode in CI. That does **not** prove it works on every ArkOS kernel. Test it on the actual R36S before relying on it; the launcher does not start Roblox.

The runtime implements partial Luau / Roblox-like APIs only. Rendering, physics, audio, input, networking, replication, real Roblox services and the Roblox client are not implemented.
