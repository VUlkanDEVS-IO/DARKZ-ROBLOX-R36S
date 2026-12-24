# DARKZ R36S Virtual Lab

## Purpose

Develop and test the DARKZ Roblox Port without requiring the handheld for every iteration. The lab separates CPU/OS emulation, target constraints, graphics API testing and real-hardware validation.

## Lab layers

### 1. Native host lab (Windows)

- Rust host unit tests and static analysis.
- AArch64 cross-compilation.
- ELF inspection and dependency checks.
- JSON hardware-profile validation.
- Automated tests for input mapping, display sizing, memory budgets and compatibility decisions.

### 2. ARM64 Linux system emulation (QEMU)

Use QEMU system emulation with the generic `virt` machine and an AArch64 Linux guest. This is suitable for validating Linux ARM64 binaries, startup, filesystem layout, networking, process behavior and some kernel/userspace interactions.

It is not an RK3326 board emulator. The `virt` machine does not reproduce the R36S device tree, Rockchip peripherals, Mali-G31 GPU, kernel driver or ArkOS image. A generic ARM64 guest booting successfully is not proof that the same image boots on R36S.

### 3. R36S constraint profile

Use `profiles/r36s-original.json` to run deterministic tests against the known project target constraints: 1 GiB RAM, RK3326, Mali-G31 and 640x480 display. The profile is explicitly marked as reference data, not live hardware telemetry.

### 4. Graphics lab

- Run EGL/GLES tests against the host/guest graphics implementation to test our renderer's API usage.
- Treat software rendering or VirtIO GPU as a functional test only.
- Never interpret a successful generic GLES test as proof of Mali-G31 driver compatibility.
- Validate Mali-specific extensions, buffer formats, synchronization and performance on the real device.

### 5. Android compatibility lab

- Inspect a lawfully obtained official Android package without modifying or redistributing it.
- Record ABI, Android API level, native ELF dependencies and framework requirements.
- Use Android emulation for Android/Bionic/ART behavior only when the guest system and host resources support it.
- Do not assume Android API compatibility implies support for the R36S kernel or GPU.

## Suggested host resources

A comfortable full-system ARM64 VM and Android emulator workflow benefits from at least 16 GiB host RAM and hardware virtualization. A low-memory PC can still run native Rust tests, cross-compilation and static ELF inspection, but should not be burdened with simultaneous full-system and Android emulators.

## Current validation labels

- **Host-tested:** code tested on the development PC.
- **QEMU-tested:** code tested in generic ARM64 Linux emulation.
- **Android-tested:** code tested in a compatible Android emulator/device environment.
- **R36S-verified:** tested on the actual RK3326/Mali-G31 handheld.

Never promote a result from one label to another without the corresponding test.
