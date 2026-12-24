# R36S ARM64 runtime: 4 KiB porting contract

## Why a separate build is mandatory

The inspected Vinix Android stack is not a portable directory of shared objects. Its own documentation builds a coherent combination of ART, Bionic translation, private musl, a native loader and ATL. The current Vinix build selects a 16 KiB runtime page size. The ART and Bionic source patches are configurable, but Vinix's current builder scripts explicitly set both values to 16384.

The physical R36S target was measured directly: runtime page size is 4096 bytes. The project therefore prioritizes a coherent 4 KiB ART/Bionic/ATL userspace for this device. Do not generalize this measurement to every R36S clone or panel variant; probe each target before staging a runtime.

## Immutable upstream inputs inspected

| Layer | Upstream source | Revision | Adaptation source |
| --- | --- | --- | --- |
| Vinix integration | https://github.com/vinixorg/vinix | a153aced8f8590c3af3c77f647b009bd2c379ddd | Architecture and build orchestration reference |
| ART standalone | https://gitlab.com/android_translation_layer/art_standalone | e78bf68917bcaaf58fef3960cd88793b3b7f39cc | Vinix art16k.patch, SHA-256 c0e396196252d64e4c16b28e006ecce50036d6ab |
| Bionic translation | https://gitlab.com/android_translation_layer/bionic_translation | ee37eb21c91409fe0eed833d0a5a0aa6b931bb7b | Vinix bionic16k.patch, SHA-256 e3995759b9c5bd8dfae717a450b58b057df848d7 |
| Android Translation Layer | https://gitlab.com/android_translation_layer/android_translation_layer | aa80e7405436fb4b442b7c90abefd2d526f8543a | Must be rebuilt with matching ART/androidfw ABI and separately audited license |

The Vinix documentation and scripts were inspected on 2026-12-22. These revisions are source references, not a statement that a compatible R36S binary has been built.

## Target page-size compile contract

When, and only when, the target probe reports 4096:

- ART must be built with ART_PAGE_SIZE=4096.
- Bionic's Android linker and its private compatibility libraries must be built with BIONIC_PAGE_SIZE=4096.
- The private allocator/musl overlay and every executable/shared object in the runtime must use load segments valid for a 4096-byte target.
- The final APK's native ARM64 libraries must be inspected individually. APK ABI arm64-v8a alone is not proof of compatible ELF segment alignment.
- The build receipt must record the exact source commit, patch hash, compiler flags, dependencies, ELF machine, PT_INTERP, DT_NEEDED and PT_LOAD alignment.

The existing upstream patches define 4096 as the default when no override is supplied. The current Vinix scripts set 16384 explicitly; DARKZ must not call those scripts unchanged. A DARKZ build wrapper will override the page-size flags and assert that every generated manifest and ELF passes the target gate. Never change the system's page size or patch the ArkOS kernel to accommodate an Android runtime.

For a 16384-byte target, both ART and Bionic must instead be built consistently for 16384. Mixed 4 KiB and 16 KiB components are rejected.

## Kernel compatibility is a separate gate

A 4 KiB page-compatible ELF does not guarantee support on Linux kernel 4.4.189. The loader and runtime must be tested against the available kernel interfaces and syscalls. Build the narrowest userspace possible; do not bring Android init, Binder driver, SurfaceFlinger, Package Manager or the full Android system partition onto the device.

The R36S probe reports the live kernel and target page size. The inspected target reports Linux 4.4.189 and 4096-byte pages. A later syscall probe must compare required runtime calls against this kernel and fail closed when an essential interface is absent.

## Build host and reproducibility

Vinix's ART, Bionic and ATL build scripts require a native ARM64 Alpine/musl development environment; ART creates and executes host build tools, so an x86 cross compiler alone is insufficient. The R36S is not an acceptable build host for these large source builds: the 1 GiB handheld is a runtime target, not the compiler workstation.

DARKZ builds in a pinned-source ARM64 Alpine CI environment. The runtime workflow now invokes the ART, Bionic and ATL builders for each configured page-size candidate, then stages a private userspace separately from ArkOS's glibc libraries. The first 4 KiB candidate reached Bionic configuration but failed because Alpine's `elfutils-dev` package (the provider of `pc:libelf`) was absent. That dependency is now added to the build image. The workflow artifact paths were corrected to match the actual tarball/checksum names and the nested build-info location. The corrected CI run is queued behind the older matrix run; a complete runtime package has not yet been validated.

## Measured target and current CI state

- Hardware probe: AArch64, Linux 4.4.189, 4096-byte pages, approximately 1 GiB RAM.
- The 4 KiB ART/Bionic/ATL candidate failed at Bionic's Meson setup because `libelf` was not discoverable through pkg-config.
- Alpine Edge ARM64's `elfutils-dev` provides `pc:libelf`; DARKZ now installs it in the native build environment.
- CI run 32 is the pre-fix run; its 4 KiB job failed and its 16 KiB matrix job is still running on the old dependency set. Run 33 is queued from the first dependency fix. Run 34 (commit `36c7d423020dfa4b4d1aaeb71099109274f2ab7f`) is the active, 4 KiB-only build; it includes `elfutils-dev`, an early `pkg-config libelf` assertion, corrected artifact paths and per-run concurrency.
- Run 34 is still compiling, and no runtime archive is ready for installation. Even after CI succeeds, ELF alignment/dependency checks and a target-side loader smoke test remain mandatory.

## Stop conditions

Do not stage an Android runtime if any of these is true:

- Page size is unknown or differs across ART, Bionic, the private allocator or APK libraries.
- A required ELF is not ELF64 little-endian AArch64.
- A required PT_LOAD segment is not aligned for the selected page size.
- A shared object has an unresolved DT_NEEDED dependency or an incompatible symbol ABI.
- The target kernel lacks an essential syscall or memory primitive.
- The EGL/GLES backend cannot present a validated surface on the actual ArkOS GPU stack.

No ArkOS boot files, kernel modules, system libraries, Wi-Fi settings or GPU driver files are changed by these build steps.
