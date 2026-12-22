# DARKZ Android ARM64 feasibility tests

## Bionic native executable
GitHub Actions uses Android NDK r27d and targets arm64-v8a, Android API 23. The output is a position-independent Android ELF executable linked against NDK Android/Bionic interfaces. It checks process/page-size facts and dynamically resolves a libc symbol through the Android dynamic-linker API.

The NDK sysroot supplies headers and link-time stub libraries, not a complete Android runtime. A successful build does not prove ArkOS can execute the binary. Actual execution requires a compatible Bionic runtime and dynamic linker. Android shared libraries must never be loaded into the glibc host process.

## ART bytecode payload
The workflow compiles a tiny Java class and converts it to DEX using D8. This verifies DEX generation only. It does NOT run ART: ART requires libart, Android linker/runtime libraries and a boot classpath.

## Established
- ARM64 Android ELF cross-compilation is reproducible.
- ELF interpreter and dynamic dependencies can be inspected.
- A minimal DEX payload can be generated.
- Artifacts can be obtained through GitHub Actions without the handheld.

## Still unproven
- Bionic linker/runtime execution on ArkOS.
- ART execution on the target kernel.
- Android framework services, JNI and graphics/audio bridges.
- Mali-G31 GLES capabilities and Roblox compatibility.

Run the GitHub Actions workflow named DARKZ Android ARM64 feasibility manually. Download its artifact after a successful run. Do not expect the ELF to launch on ArkOS yet: the Bionic runtime is not bundled.
