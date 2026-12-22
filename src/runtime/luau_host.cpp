#include <cstdlib>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

#include "lua.h"
#include "lualib.h"
#include "luacode.h"

static bool run_source(lua_State* L, const std::string& name, const std::string& source)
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

    const int loadStatus = luau_load(L, name.c_str(), bytecode, bytecodeSize, 0);
    std::free(bytecode);
    if (loadStatus != LUA_OK)
    {
        const char* error = lua_tostring(L, -1);
        std::cerr << "[DARKZ] load error in " << name << ": " << (error ? error : "unknown") << "\n";
        lua_pop(L, 1);
        return false;
    }

    if (lua_pcall(L, 0, 0, 0) != LUA_OK)
    {
        const char* error = lua_tostring(L, -1);
        std::cerr << "[DARKZ] runtime error in " << name << ": " << (error ? error : "unknown") << "\n";
        lua_pop(L, 1);
        return false;
    }
    return true;
}

static bool read_text(const std::string& path, std::string& output)
{
    std::ifstream file(path, std::ios::binary);
    if (!file)
        return false;
    output.assign(std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>());
    return true;
}

int main(int argc, char** argv)
{
    if (argc != 3)
    {
        std::cerr << "Usage: darkz-luau-host <compat-bootstrap.luau> <script.luau>\n";
        return 2;
    }

    std::string bootstrap;
    std::string script;
    if (!read_text(argv[1], bootstrap) || !read_text(argv[2], script))
    {
        std::cerr << "[DARKZ] unable to read bootstrap or script file\n";
        return 2;
    }

    lua_State* L = luaL_newstate();
    if (!L)
    {
        std::cerr << "[DARKZ] unable to create Luau VM\n";
        return 3;
    }
    luaL_openlibs(L);

    const bool bootOk = run_source(L, argv[1], bootstrap);
    const bool scriptOk = bootOk && run_source(L, argv[2], script);
    const size_t heapBytes = lua_totalbytes(L, 0);
    std::cout << "[DARKZ] Luau heap: " << heapBytes << " bytes\n";
    lua_close(L);
    return scriptOk ? 0 : 1;
}
