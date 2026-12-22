cmake_minimum_required(VERSION 3.20)
project(DARKZRobloxR36S LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(LUAU_BUILD_CLI OFF CACHE BOOL "Do not build upstream Luau command line tools" FORCE)
set(LUAU_BUILD_TESTS OFF CACHE BOOL "Do not build upstream Luau test binaries" FORCE)
add_subdirectory(third_party/luau EXCLUDE_FROM_ALL)

add_executable(darkz-platform-probe src/runtime/platform_probe.cpp)
add_executable(darkz-luau-host src/runtime/luau_host.cpp)
target_link_libraries(darkz-luau-host PRIVATE Luau.Compiler Luau.VM)
