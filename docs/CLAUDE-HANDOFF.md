# DARKZ ROBLOX R36S — Claude Handoff & Continuation Package

**Project owner / creator / primary credit:** VUlkanDEVS-IO  
**Repository:** https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S  
**Working branch at handoff:** `build/001-r36s-rust-probe`  
**Purpose:** transfer project continuity to the owner's collaborator, who has an R36S handheld and a USB Wi-Fi adapter and can work with Claude.

## 1. Owner authorization and attribution

The project owner, **VUlkanDEVS-IO**, explicitly authorizes the collaborating friend and Claude to continue development of the DARKZ ROBLOX R36S project in the repository above, including repository inspection, implementation, testing, documentation, build planning and commits, subject to repository access permissions and the safeguards in this handoff.

Required attribution:
- Project creator / owner: **VUlkanDEVS-IO**
- Project name: **DARKZ ROBLOX — R36S Edition**
- Repository: **VUlkanDEVS-IO/DARKZ-ROBLOX-R36S**

Keep this credit in README, release notes and new project documentation. Do not claim the collaborator or Claude created the original project. Add collaborator credit only for work they actually contribute.

**Scope of authorization:** this is permission from the project owner to continue this repository. It is not permission from Roblox Corporation, does not transfer Roblox intellectual property, and does not authorize bypassing Roblox authentication, integrity, attestation, anti-cheat or access controls. Use only lawfully obtained, unmodified client packages for read-only compatibility research; do not redistribute proprietary APKs, assets or libraries.

## 2. Current project context

The repository describes two distinct research directions:

1. **Native Linux / Luau runtime:** a native host embedding upstream Luau, with a partial Roblox-like API model. It is useful research software, but it is not the Roblox engine or official Roblox client. Rendering, physics, audio, input, networking, replication, real DataModel behavior and official authentication are not equivalent to the full platform.
2. **Android client feasibility:** a separate investigation of whether Android/Bionic/ART and required framework services could operate on this device. ARM64 CPU compatibility alone is not enough.

The project must not misrepresent a demo, mock interface, Luau script runner or generic ARM64 VM as a working Roblox client.

## 3. Hardware context — evidence classes matter

The current evidence profile is `docs/R36S-EVIDENCE-PROFILE.md`, and the machine-readable profile is `profiles/r36s-original.json`.

- **DOCUMENTED:** RK3326/RK3326-S platform family, quad-core Cortex-A35 CPU IP and Mali-G31/G31-2EE GPU IP are supported by the Rockchip datasheet and technical references.
- **PROBABLE:** 1 GiB RAM, 640x480 display, ArkOS/ArkOS4Clone, kernel 4.4.189, glibc 2.30 and Mali-G31 MP2 are common reported R36S values, not measurements of this exact unit.
- **PHYSICAL DIAGNOSTIC REQUIRED:** exact board/panel, active kernel, libc, memory, loaded graphics driver, EGL/GLES/Vulkan, input mapping, USB Wi-Fi chipset and sustained performance.

Do not assume all R36S clones use the same screen, board revision, device tree or firmware. The collaborator's actual device report supersedes generic profile assumptions only after evidence is captured.

## 4. First task with the physical R36S

The collaborator should connect the R36S using the USB Wi-Fi adapter and a safe, owner-approved method. Claude must first identify the adapter and actual network path. Do not assume a fixed IP address, password, SSH service, username or root privileges.

Start with read-only diagnostics. Do not flash firmware, alter partitions, write boot files, load kernel modules or delete anything. Capture a redacted report containing:
- board/model/device-tree identifiers;
- kernel release and userspace architecture;
- glibc/dynamic loader version;
- total/available memory;
- display panel and resolution;
- graphics kernel modules, libraries, device nodes and EGL/GLES query;
- Vulkan loader/ICD and enumeration, if available;
- input devices and button/axis mapping;
- USB adapter vendor/product IDs and driver;
- relevant kernel logs and thermal/performance observations.

The existing Rust probe is in `tools/r36s-probe-rs`. Read its README and source before running it. It is read-only and deliberately reports unknown graphics API versions until separately probed. A cross-compiled AArch64 executable is not automatically tested on the R36S.

## 5. Development order

Follow `docs/BUILD-ROADMAP.md`:
- Build 001 — repository and Rust probe baseline.
- Build 002 — physical R36S hardware capture.
- Build 003 — ABI, ELF and runtime dependency inventory.
- Build 004 — real EGL/GLES and graphics capability lab.
- Build 005 — native Luau runtime hardening.
- Build 006 — 640x480 display and input layer.
- Build 007 — memory/performance optimization.
- Build 008 — separate Android client feasibility gate.
- Build 009 — integration and safe distribution candidate.
- Build 010 — release candidate and real-hardware validation.

Do not skip a gate or mark a build complete without evidence.

## 6. Repository starting points

- `README.md` — current project scope and existing runtime summary.
- `CLAUDE.md` — persistent instructions for Claude Code.
- `docs/R36S-EVIDENCE-PROFILE.md` — evidence-classified hardware profile.
- `profiles/r36s-original.json` — machine-readable profile.
- `docs/VIRTUAL-LAB.md` — host/QEMU/graphics/Android test boundaries.
- `docs/BUILD-001-PLAN.md` — original first-build plan.
- `tools/r36s-probe-rs/` — read-only Rust diagnostic.
- `.github/workflows/` — inspect actual workflows and logs before trusting CI status.

## 7. How the collaborator should work with Claude

1. Open the repository in Claude Code or provide the repository URL and the handoff file.
2. Give Claude the English continuation prompt below.
3. Grant repository access only through the collaborator's own authorized GitHub account. Do not share the owner's passwords or tokens.
4. Connect the R36S and adapter; provide Claude access to the actual terminal/network session only through an approved tool.
5. Ask Claude to complete Build 002 first and commit the evidence report. Do not jump straight to a supposed Roblox launch.
6. Review each build report and approve any operation that could alter the SD card, firmware, credentials, paid services or files outside the repository.

---

## 8. Copy this English prompt and give it to Claude

```text
You are taking over an existing engineering project. Read the complete file
docs/CLAUDE-HANDOFF.md and the repository's CLAUDE.md before doing anything.

Repository:
https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S

The project creator and owner is VUlkanDEVS-IO. The owner explicitly authorizes
me, the collaborating friend, and you (Claude) to continue this repository:
inspect it, implement features, run tests, document findings, create build
branches and commit work using the access I provide. Preserve VUlkanDEVS-IO
as the original creator/owner credit. This is repository-owner permission,
not permission from Roblox Corporation or a license to bypass its protections.

Your first job is NOT to invent a Roblox launcher or create a mock game menu.
Your first job is to inspect the current repository, understand the existing
native Luau runtime and Rust probe, inspect recent commits and GitHub Actions,
and then perform Build 002: a safe, read-only hardware capture from my actual
R36S using the USB Wi-Fi adapter.

I have the physical R36S and the USB Wi-Fi adapter. Discover the actual USB
adapter chipset, network route, IP address and available access method rather
than guessing them. Never assume credentials. Ask me only for the minimum
missing information or approval. Do not ask me to paste passwords, cookies,
tokens or private keys into chat or source code.

Start with read-only commands. Do not flash firmware, format or repartition
the SD card, overwrite boot files, change kernel settings, install unknown
drivers, delete files, or make irreversible changes. Explain and obtain my
explicit approval before any risky operation.

Use the evidence labels DOCUMENTED, PROBABLE, HOST-TESTED, QEMU-TESTED,
ANDROID-TESTED and R36S-VERIFIED. A cross-build is not a device test. Generic
QEMU ARM64 is not RK3326/Mali emulation. Do not claim GLES, Vulkan, Android
or Roblox compatibility until the corresponding real tests succeed.

Continue the existing project architecture:
- Native Linux/Luau runtime is a partial compatibility research host, not
  the Roblox engine or official client.
- Android/Bionic/ART feasibility is a separate workstream.
- Keep all tests reproducible and preserve existing functionality.
- Do not patch proprietary Roblox binaries or bypass authentication,
  attestation, integrity, anti-cheat or access controls.
- Do not redistribute Roblox APKs, proprietary libraries or assets.

Follow docs/BUILD-ROADMAP.md and work one build at a time. Use feature
branches, small commits, regression tests, CI and a complete build report.
Never force-push or delete existing project work.

Communicate with me in Brazilian Portuguese. Keep source code, commits and
technical docs in English. Be proactive and autonomous with safe research,
but stop for approval before destructive actions, credentials, purchases,
paid services or changes outside this repository.

Begin by reporting the repository state and the exact read-only steps you
will use for Build 002. Then execute the safe diagnostics, capture real
outputs, update the evidence profile with sources, and commit the report.
Do not claim success until the logs and test results prove it.
```

## 9. Build completion checklist

A build is complete only when it has:
- a clear scope and implementation summary;
- source commit SHA and branch;
- reproducible commands and dependency versions;
- passing relevant tests with logs;
- GitHub Actions run link and result, if CI applies;
- physical device evidence when the build claims R36S support;
- artifact checksum and release notes;
- known limitations and next-build entry criteria.

**Primary principle:** evidence first, implementation second, claims last.
