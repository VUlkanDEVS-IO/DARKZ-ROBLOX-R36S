# DARKZ R36S Rust Platform Probe

A small, dependency-free, read-only diagnostic for the actual ArkOS/R36S target.

## Build

```sh
cargo test
cargo build --release
./target/release/darkz-r36s-probe
```

The program emits JSON describing the running Linux architecture, kernel, libc, OS, model, memory and visible graphics device nodes.

## Important limitations

- It does not change kernel settings, load modules, write to device nodes or install software.
- Presence of `/dev/mali0` or `/dev/dri` does not prove a working GLES/Vulkan implementation.
- GLES/Vulkan versions are intentionally reported as unknown until a separate EGL/Vulkan probe can be run against the real driver stack.
- Run the binary on the handheld. An AArch64 CI build is only a cross-compilation check, not an R36S test.
