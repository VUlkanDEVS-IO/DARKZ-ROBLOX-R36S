# DARKZ Android ARM64 feasibility and runtime tests

## What is built

The GitHub Actions workflow cross-compiles:
- `darkz-bionic-smoke`: a position-independent ARM64 Android ELF linked against the NDK's Bionic interfaces, using Android API 23.
- `classes.dex`: a small Java main-class converted by D8 for ART execution.

The NDK sysroot is only a compile-time interface; it is not used as the runtime.

## Isolated Bionic userspace

The workflow downloads the Android 15 AOSP `default;arm64-v8a` SDK system image. It extracts the system filesystem and the `com.android.runtime`, `com.android.art`, `com.android.i18n`, `com.android.conscrypt` and `com.android.tzdata` APEX payloads into a temporary rootfs outside the repository.

The rootfs is disposable and is not uploaded. A small Python sparse-image reader expands Android sparse filesystem images; e2fsprogs/erofs-utils extract the filesystem contents.

## Linker test

The ARM64 test binary declares the Android interpreter `/system/bin/linker64`. GitHub Actions executes it using QEMU AArch64 user-mode with the temporary Android rootfs as its prefix. The program must reach `main()`, report its page size and pointer width, and resolve a libc symbol through `dlopen/dlsym`.

This validates the Android/Bionic linker and libc path under user-mode CPU emulation. It is **not** a native R36S test and does not validate the R36S kernel's syscall, driver, GPU, audio or memory behavior.

## ART test

The workflow extracts the ART APEX and invokes its ARM64 `dalvikvm64` binary through QEMU. It supplies the boot image and the Android 15 boot class path (ART, i18n and Conscrypt jars), then loads the generated DEX main class. Success requires the program to report the ART VM name, Java version and deterministic checksum.

This is a real ART ARM64 runtime test under QEMU user-mode, not merely a DEX-generation test. It does not provide the Android application framework, Binder services, package manager, SurfaceFlinger or Google Play services.

## Result interpretation

- Bionic compile pass: NDK can produce an Android ARM64 ELF.
- Bionic runtime pass: the Android 15 linker/libc userspace can load and execute that ELF under QEMU.
- ART pass: ART ARM64 can load and run the generated DEX with the extracted boot image and boot class path under QEMU.
- R36S compatibility: still unproven until the same runtime components are tested against the actual ArkOS kernel and Mali/GLES stack.

No Roblox APK or proprietary Google Play image is downloaded, modified or redistributed. Authentication, attestation, anti-cheat and integrity mechanisms are not bypassed.


## GPT and dynamic super partition extraction

Some SDK system images are full disk images, not filesystem images. The extraction pipeline first locates the GPT `super` partition, then reads Android liblp geometry and metadata to identify the `system` logical partition and its extents. It supports linear and zero extents on a single super block device and validates SHA-256 metadata checksums. It refuses unsupported extent layouts rather than creating a guessed filesystem. The scripts do not modify the source image or the on-disk partition metadata.
