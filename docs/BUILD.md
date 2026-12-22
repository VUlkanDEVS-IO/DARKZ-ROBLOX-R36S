# Build and test

## Windows development host
Requirements: Git, CMake, Ninja or Make, and a C++17 compiler.

Fetch upstream Luau:
git clone --depth 1 https://github.com/luau-lang/luau.git third_party/luau

Build Luau CLI:
cmake -S third_party/luau -B build/luau -DCMAKE_BUILD_TYPE=Release
cmake --build build/luau --config Release --target Luau.Repl.CLI

Run a script:
build/luau/luau.exe tests/smoke.luau

## R36S target
Target ArkOS/ARM64 only after capturing the actual device sysroot and ABI. Do not assume a generic ARM toolchain is ABI-compatible. Cross-build the runtime against the captured sysroot, then package a .sh launcher and port directory for EmulationStation.

Current stage: foundation only. No Roblox network/service compatibility or full 3D engine is implemented yet.
