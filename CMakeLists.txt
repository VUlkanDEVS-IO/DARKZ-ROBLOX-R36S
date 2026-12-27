cmake_minimum_required(VERSION 3.20)
project(DARKZRobloxR36S LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(DARKZ_STATIC_ARM64 "Statically link the ARM64 runtime for older ArkOS userspaces" OFF)

set(LUAU_BUILD_CLI OFF CACHE BOOL "Do not build upstream Luau command line tools" FORCE)
set(LUAU_BUILD_TESTS OFF CACHE BOOL "Do not build upstream Luau test binaries" FORCE)
add_subdirectory(third_party/luau EXCLUDE_FROM_ALL)

add_executable(darkz-platform-probe src/runtime/platform_probe.cpp)
add_executable(darkz-luau-host src/runtime/luau_host.cpp)
target_link_libraries(darkz-luau-host PRIVATE Luau.Compiler Luau.VM)

# Offline playable R36S app; SDL2 is loaded dynamically by the native host.
add_executable(darkz-r36s src/runtime/darkz_r36s.cpp)
target_link_libraries(darkz-r36s PRIVATE Luau.Compiler Luau.VM ${CMAKE_DL_LIBS})

if(DARKZ_STATIC_ARM64 AND CMAKE_SYSTEM_PROCESSOR MATCHES "aarch64|arm64")
    foreach(target darkz-luau-host darkz-r36s)
        target_link_options(${target} PRIVATE -static -static-libstdc++ -static-libgcc)
    endforeach()
endif()
