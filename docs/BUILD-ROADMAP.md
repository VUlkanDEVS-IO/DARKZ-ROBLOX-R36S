# DARKZ ROBLOX R36S — Build Roadmap

**Project owner and primary credit:** VUlkanDEVS-IO  
**Repository:** https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S  
**Roadmap status:** staged feasibility plan; later builds are proposals until implemented and tested.

## Release philosophy

Every build must have a reproducible artifact, source commit, test report and honest compatibility label. Do not skip gates. Do not mark a build R36S-ready based only on CI or QEMU.

| Build | Name | Main deliverable | Exit criteria |
|---|---|---|---|
| 001 | Repository & Rust Probe Baseline | Existing Luau runtime inventory, read-only Rust platform probe, AArch64 CI | Clean baseline, tests and CI evidence recorded; probe output schema stable |
| 002 | Physical Hardware Capture | Live R36S inventory via approved USB Wi-Fi/SSH or local execution | Kernel, libc, RAM, board, panel, device tree, input and device nodes captured; evidence profile reconciled |
| 003 | ABI & Runtime Compatibility | ELF inspector, GLIBC/Bionic dependency inventory, architecture checks | All native artifacts have documented ABI, interpreter and dependency requirements |
| 004 | Graphics Capability Lab | EGL/GLES capability probe, display/input/audio diagnostics | Actual renderer/API/version captured on device; unknowns remain unknown; no fabricated Vulkan support |
| 005 | Native Runtime Hardening | Luau runtime regression, memory limits, scheduler, API-model coverage | Deterministic host tests and ARM64 execution evidence; bounded memory and clean failures |
| 006 | R36S Display & Input Layer | 640x480 display backend and controller mapping research | Stable display/input tests on real hardware, measured frame pacing and input latency |
| 007 | Resource & Performance Optimization | Memory budget, profiling, CPU/GPU scheduling and asset pipeline | Repeatable performance measurements under sustained load; thermal/memory behavior documented |
| 008 | Android Feasibility Gate | Read-only analysis of lawful official Android package and Android framework requirements | Written compatibility matrix for ABI, Bionic, ART, API level, services, graphics and security constraints; stop if protections would need bypassing |
| 009 | Integration & Distribution Candidate | Integrate only proven native components; package safe test runtime | Reproducible install/uninstall procedure, checksums, rollback plan and no proprietary payload redistribution |
| 010 | Release Candidate & Hardware Validation | Final QA on exact R36S board/revision | All critical tests R36S-VERIFIED; limitations and known unsupported features published |

## Build 001 — baseline

The repository already contains a native Luau research runtime, a Rust read-only platform probe, an evidence profile and a virtual-lab plan. First inspect the actual branch and CI. Do not assume earlier workflow claims are correct until logs have been checked.

## Build 002 — physical capture (first task for the friend with the R36S)

1. Confirm exact device/board identity without opening or modifying the handheld.
2. Identify the USB Wi-Fi adapter chipset using USB IDs and kernel logs.
3. Establish the least invasive network path available; do not assume credentials or IP.
4. Transfer and run the read-only Rust probe, or collect equivalent commands if the binary is not yet ready.
5. Capture `uname -a`, userspace architecture, libc version, `/proc/meminfo`, device-tree compatible strings, graphics nodes/modules, input devices and relevant kernel logs.
6. Run an EGL/GLES query only after verifying compatible tools/libraries are present.
7. Save a redacted, timestamped report. Never include Wi-Fi passwords, SSH passwords, tokens, cookies or personal identifiers.
8. Update the evidence profile with source, command and confidence for every changed value.

## Required build report template

- Build number/name:
- Date/time (UTC):
- Branch and commit SHA:
- Artifact name and SHA-256:
- Environment/device:
- Exact commands:
- CI links and results:
- Test matrix (DOCUMENTED / HOST-TESTED / QEMU-TESTED / ANDROID-TESTED / R36S-VERIFIED):
- Results and logs:
- Limitations:
- Next gate:

## Non-negotiable constraints

- No fake Roblox login, fake cloud session or fake official-service response presented as real.
- No patching proprietary Roblox client or bypassing authentication, attestation, integrity or anti-cheat.
- No redistribution of Roblox APKs, assets or proprietary libraries.
- No flashing, partitioning, formatting or destructive SD-card operations without explicit owner approval.
- No unverified claims that QEMU reproduces the RK3326 or Mali-G31.
- No unverified claims that the native Luau runtime is the Roblox engine/client.
