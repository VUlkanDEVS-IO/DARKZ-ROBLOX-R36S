# Isolated Android Bionic + ART test

This stage uses an official AOSP-only ARM64 GSI as a temporary CI test fixture. The pinned image is Android 17 QPR2 (CP4A.261205.010, 8 December 2026). The image is downloaded from Google's Android developer distribution and SHA-256 checked before use. Neither the GSI nor extracted Android runtime files are committed or uploaded as workflow artifacts.

## Execution model

The workflow has two jobs:

1. An x86-64 GitHub runner uses Android NDK r27d to compile a position-independent arm64-v8a ELF and D8 to convert the Java ART smoke test into DEX.
2. A native ubuntu-24.04-arm GitHub runner mounts the GSI system image and selected APEX payloads, then executes the ARM64 ELF and dalvikvm directly. It does not use QEMU. This is real ARM64 execution on a modern Linux host, but it is not execution on the R36S or its 4.4-era kernel.

The runtime fixture is a minimal userspace slice: system.img plus com.android.runtime, com.android.art, com.android.i18n, com.android.tzdata, com.android.conscrypt, com.android.os.statsd, com.android.tethering, com.android.neuralnetworks, and com.android.adbd APEXes. It is not a fully booted Android system and has no Android init, Binder services, SurfaceFlinger, vendor GPU stack, or device properties service.

## Bionic test

bionic_smoke.c is linked against Android/Bionic APIs, with ELF interpreter /apex/com.android.runtime/bin/linker64. It must reach main, dynamically load libm.so through Bionic dlopen, resolve cos through dlsym, and execute the resolved ARM64 function. This tests the real Android linker and a real Bionic shared library rather than only verifying NDK link-time stubs.

## ART test

ArtSmoke.java is compiled to DEX with D8, then passed to the GSI's dalvikvm. A successful result proves that the selected ART runtime can initialize and execute this small DEX program in the isolated userspace slice. It does not prove Android Framework or Roblox compatibility.

## Important boundaries

- The Android GSI is used temporarily for developer validation. The GSI and runtime libraries are deliberately excluded from the repository and uploaded artifacts; consult the license terms shown on Google's download page.
- GitHub's ARM64 runner uses a much newer Linux kernel than the R36S. Native success there does not establish compatibility with the R36S kernel 4.4.189.
- No authentication, attestation, anti-cheat, or device-integrity bypasses are included.
- A complete Android framework and graphics/audio bridge remain separate milestones.

## GSI APEX layout handling

The extractor searches recursively through the mounted system.img root. This matters because AOSP GSI layouts can place system_ext content under system/system_ext, and can carry APEX modules either as compressed .apex/.capex archives or as already-flattened directory trees. The workflow handles both forms: compressed payload images are extracted and mounted read-only; flattened APEX directories are bind-mounted read-only into the isolated /apex/<module> namespace. The linker/runtime and ART modules are mounted one by one so nested mounts remain visible at their Android absolute paths.

## Bionic mount namespace fixture

Android init does more than mount the Runtime APEX: on current Android it bind-mounts the runtime linker and the Bionic libc/libm/libdl from the Runtime APEX into the process-visible /bionic paths. The CI fixture now reproduces those file-level mounts at /bionic/bin/linker64 and /bionic/lib64/{libc.so,libm.so,libdl.so}. The smoke ELF uses that linker path as PT_INTERP; ART is also launched through that linker so the test doesn't depend on the host's glibc loader.
## Runtime status

The current native ARM64 CI report confirms that the Bionic linker reaches main, loads libm.so, resolves cos via dlsym, and executes it. ART starts through the same Bionic linker but has not yet executed DEX: the current blocker is liblog.so not being visible in the isolated userspace. The next diagnostic records the real liblog.so file/symlink locations and the DT_NEEDED list of dalvikvm64 before changing the mount set.
## System-as-root layout

The selected Android GSI uses a system-as-root directory layout inside system.img: the mounted image root contains a top-level system/ directory. The CI harness therefore binds system.img/system to /system (and system.img/system/system_ext to /system_ext when present), rather than binding the image root to /system. This exposes the actual platform libraries such as /system/lib64/liblog.so and the Android linker configuration paths.
## ART bootstrap contract

The native test selects the JNI provider explicitly with -XXlib:/apex/com.android.art/lib64/libart.so, supplies the system boot image discovered under /system/framework/arm64/core.art or /system/framework/arm64/boot.art, and sets the APEX-derived BOOTCLASSPATH in the AOSP-defined order (core-oj, core-libart, okhttp, bouncycastle, apache-xml, core-icu4j, conscrypt). The same class path is passed to ART through -Xbootclasspath, as the platform ART launcher does. This mirrors the critical settings used by the AOSP ART launcher instead of relying on Android init properties that are absent in the isolated test fixture.

The Android 17 GSI keeps the boot image in the system framework ISA directory, not inside the ART APEX. The runner detects core.art first and falls back to boot.art, matching the AOSP ART launcher.

## APEX library visibility in the isolated loader

The Android init process normally prepares linker namespaces and APEX library paths. This test fixture does not run Android init or generate /linkerconfig/ld.config.txt. To make the minimal userspace test deterministic, the harness creates a temporary merged library search view under /data/darkz-loader/lib64: it adds symlinks to shared objects from the mounted ART, Runtime, i18n, Conscrypt, StatsD, Tethering, system, and system_ext trees, while preserving the separately mounted Bionic libc.so, libm.so, and libdl.so. Source APEX/system files remain read-only and unchanged.
The merged search directory lives at /data/darkz-loader/lib64 on the writable temporary /data bind mount. The three core Bionic libraries and linker remain mounted separately and read-only at /bionic, so no attempt is made to write into a directory containing file-level mounts.
## Minimal linker namespace fixture

The ART launcher calls android_get_exported_namespace("system") when loading system libraries from an executable in the ART APEX. The stock GSI normally receives a generated /linkerconfig/ld.config.txt from Android init; this isolated Linux runner does not run init. The harness therefore binds a temporary, test-only linker configuration at /linkerconfig with a visible "system" namespace and broad search paths across the staged system/APEX libraries. This deliberately permissive configuration is only for the smoke test and must not be used as a device-wide Android linker policy.

The isolated linker config now follows the AOSP ART APEX namespace graph: a dedicated art namespace, a system namespace that owns the Bionic core libraries, and explicit links to Conscrypt, Neural Networks, and adbd. This avoids loading a second copy of libc into the system namespace.
The ART process is launched without a global LD_LIBRARY_PATH: the AOSP-style namespaces own library resolution, and the system namespace loads the one Bionic libc/libm/libdl set from /system/lib64 (symlinks into the Runtime APEX). The explicit merged search-path environment is retained only for the separate Bionic dlopen(libart.so) diagnostic, not for dalvikvm.
## Android 17 ART linker configuration

The CI test now starts from the AOSP Android 17 product-enabled/com.android.art/ld.config.txt golden configuration (platform/system/linkerconfig, revision 1eeb1b0cb977a7b0f332d52c2768be96c492d1e4) committed as config/android17-art-ld.config.txt. The harness adds only temporary search and permitted paths for the merged diagnostic library directory and the Tethering APEX. It mounts com.android.resolv as well because the official graph declares and links its com_android_resolv namespace. This replaces the earlier handwritten namespace approximation.
The isolated ART namespace adds libz.so to its explicit system-namespace shared-library link. The Android 17 ART runtime's libunwindstack dependency needs this platform library; exposing it through the namespace link preserves the one shared system copy rather than adding a global linker search path.
## JNI provider lookup in a no-init environment

The GSI's dalvikvm is built with Android property support. Without Android init/property service, ro.debuggable is unavailable and libnativehelper ignores the -XXlib override, falling back to the soname libart.so. The ART invocation therefore gets a narrow LD_LIBRARY_PATH containing only /apex/com.android.art/lib64, so that the JNI provider soname can be opened. It deliberately does not include Bionic or system library directories, keeping libc/libm/libdl in their single linker namespaces.
The latest ART runtime failure identified the same libz.so dependency in the dalvikvm default namespace, not only in the ART APEX namespace. The linker configuration now allows libz.so in both default-to-system and com_android_art-to-system links. This grants the exact platform DSO required by libunwindstack without permitting every system library.
## ART runtime dependency namespace exports

The final DT_NEEDED inventory from Android 17 libart.so and dalvikvm64 showed system libraries that were not exposed through the ART namespace whitelist, plus StatsD APEX dependencies. The isolated configuration now explicitly exports libbase, liblz4, liblzma, libnativebridge, libnativeloader, libnativehelper, libsigchain, libunwindstack, heapprofd_client_api, and libc++ from the shared system namespace, and links the ART namespace to the StatsD namespace for libstatspull and libstatssocket. Core Bionic remains in the single system namespace; no second libc/libm/libdl is introduced.
## Preserve ART failure diagnostics
The ART launch is evaluated as an if condition under set -e. A nonzero dalvikvm exit is captured instead of terminating the shell before the exit status, ART log, and runtime report are emitted. This exposes the next real ART bootstrap error without changing the runtime linker namespace or library search policy.
## ART invocation diagnostics
The Bionic linker and the libart JNI symbols are now confirmed working, but dalvikvm returns before executing the DEX with “Failed to initialize JNI invocation API”. The runner records the complete ARM64 boot-image directory and ART data-directory inventory and enables ART startup verbosity so the next CI run can distinguish boot-image, runtime-data, and VM initialization failures.
## Diagnose ART platform boot class path
The linker smoke test and JNI symbol lookup pass, while JNI_CreateJavaVM still rejects initialization. The next run captures Android's own init.environ.rc and boot-class-path definitions from the mounted GSI, and enables verbose ART logging. This checks whether the manually assembled BOOTCLASSPATH matches the platform image before changing ART runtime options.