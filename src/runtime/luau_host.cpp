#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <iterator>
#include <limits>
#include <string>

#include "lua.h"
#include "lualib.h"
#include "luacode.h"

struct RuntimeLimits
{
    size_t allocatedBytes = 0;
    size_t maximumBytes = 96u * 1024u * 1024u;
    uint64_t interruptCount = 0;
    uint64_t maximumInterrupts = 2500000;
    std::chrono::steady_clock::time_point started = std::chrono::steady_clock::now();
    std::chrono::milliseconds maximumDuration{5000};
};

static void* limited_allocator(void* userdata, void* pointer, size_t oldSize, size_t newSize)
{
    auto* limits = static_cast<RuntimeLimits*>(userdata);
    const size_t accountedOld = pointer ? oldSize : 0;

    if (newSize == 0)
    {
        std::free(pointer);
        limits->allocatedBytes = limits->allocatedBytes >= accountedOld
            ? limits->allocatedBytes - accountedOld : 0;
        return nullptr;
    }

    const size_t base = limits->allocatedBytes >= accountedOld
        ? limits->allocatedBytes - accountedOld : 0;
    if (newSize > limits->maximumBytes || base > limits->maximumBytes - newSize)
        return nullptr;

    void* replacement = std::realloc(pointer, newSize);
    if (!replacement)
        return nullptr;

    limits->allocatedBytes = base + newSize;
    return replacement;
}

static void execution_interrupt(lua_State* state, int gc)
{
    if (gc >= 0)
        return;

    auto* limits = static_cast<RuntimeLimits*>(lua_callbacks(state)->userdata);
    if (!limits)
        return;

    ++limits->interruptCount;
    const bool instructionLimitExceeded = limits->interruptCount > limits->maximumInterrupts;
    const bool timeLimitExceeded = std::chrono::steady_clock::now() - limits->started > limits->maximumDuration;
    if (instructionLimitExceeded || timeLimitExceeded)
        luaL_error(state, "[DARKZ] script execution budget exceeded");
}

static int native_loadstring(lua_State* state)
{
    size_t sourceSize = 0;
    const char* source = luaL_checklstring(state, 1, &sourceSize);
    const char* chunkName = luaL_optstring(state, 2, "=(loadstring)");

    lua_CompileOptions options{};
    options.optimizationLevel = 1;
    options.debugLevel = 1;
    size_t bytecodeSize = 0;
    char* bytecode = luau_compile(source, sourceSize, &options, &bytecodeSize);
    if (!bytecode)
    {
        lua_pushnil(state);
        lua_pushstring(state, "[DARKZ] Luau compiler allocation failed");
        return 2;
    }

    const int status = luau_load(state, chunkName, bytecode, bytecodeSize, 0);
    std::free(bytecode);
    if (status != LUA_OK)
    {
        lua_pushnil(state);
        lua_insert(state, -2);
        return 2;
    }
    return 1;
}

static bool read_text(const std::string& path, std::string& output)
{
    std::ifstream file(path, std::ios::binary);
    if (!file)
        return false;
    output.assign(std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>());
    return true;
}

static bool run_source(lua_State* state, const std::string& name, const std::string& source)
{
    lua_CompileOptions options{};
    options.optimizationLevel = 1;
    options.debugLevel = 1;
    size_t bytecodeSize = 0;
    char* bytecode = luau_compile(source.data(), source.size(), &options, &bytecodeSize);
    if (!bytecode)
    {
        std::cerr << "[DARKZ] compiler returned no bytecode: " << name << "\n";
        return false;
    }

    const int loadStatus = luau_load(state, name.c_str(), bytecode, bytecodeSize, 0);
    std::free(bytecode);
    if (loadStatus != LUA_OK)
    {
        const char* error = lua_tostring(state, -1);
        std::cerr << "[DARKZ] load error in " << name << ": " << (error ? error : "unknown") << "\n";
        lua_pop(state, 1);
        return false;
    }

    if (lua_pcall(state, 0, 0, 0) != LUA_OK)
    {
        const char* error = lua_tostring(state, -1);
        std::cerr << "[DARKZ] runtime error in " << name << ": " << (error ? error : "unknown") << "\n";
        lua_pop(state, 1);
        return false;
    }
    return true;
}

static size_t parse_limit(const char* value, size_t fallback, size_t minimum, size_t maximum)
{
    if (!value || !*value)
        return fallback;
    char* end = nullptr;
    const unsigned long long parsed = std::strtoull(value, &end, 10);
    if (!end || *end != '\0' || parsed < minimum || parsed > maximum)
        return fallback;
    return static_cast<size_t>(parsed);
}

int main(int argc, char** argv)
{
    if (argc < 3 || argc > 5)
    {
        std::cerr << "Usage: darkz-luau-host <bootstrap.luau> <script.luau> [memory-limit-mb] [execution-limit-ms]\n";
        return 2;
    }

    const size_t memoryLimitMb = parse_limit(argc >= 4 ? argv[3] : nullptr, 96, 8, 512);
    const size_t executionLimitMs = parse_limit(argc >= 5 ? argv[4] : nullptr, 5000, 50, 60000);

    std::string bootstrap;
    std::string script;
    if (!read_text(argv[1], bootstrap) || !read_text(argv[2], script))
    {
        std::cerr << "[DARKZ] unable to read bootstrap or script file\n";
        return 2;
    }

    RuntimeLimits limits;
    limits.maximumBytes = memoryLimitMb * 1024u * 1024u;
    limits.maximumDuration = std::chrono::milliseconds(executionLimitMs);
    limits.started = std::chrono::steady_clock::now();

    lua_State* state = lua_newstate(limited_allocator, &limits);
    if (!state)
    {
        std::cerr << "[DARKZ] unable to create Luau VM within " << memoryLimitMb << " MiB memory budget\n";
        return 3;
    }

    luaL_openlibs(state);
    lua_callbacks(state)->userdata = &limits;
    lua_callbacks(state)->interrupt = execution_interrupt;
    lua_pushcfunction(state, native_loadstring, "loadstring");
    lua_setglobal(state, "loadstring");

    const bool bootstrapOk = run_source(state, argv[1], bootstrap);
    const bool scriptOk = bootstrapOk && run_source(state, argv[2], script);
    const size_t finalHeapBytes = lua_totalbytes(state, 0);
    std::cout << "[DARKZ] Luau heap: " << finalHeapBytes << " / " << limits.maximumBytes
              << " bytes; VM interrupts: " << limits.interruptCount
              << "; execution budget: " << executionLimitMs << " ms\n";
    lua_close(state);
    return scriptOk ? 0 : 1;
}
