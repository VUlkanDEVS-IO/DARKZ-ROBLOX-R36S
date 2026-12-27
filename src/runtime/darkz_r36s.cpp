#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <dlfcn.h>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <thread>
#include <vector>
#include <unistd.h>

#include "lua.h"
#include "lualib.h"
#include "luacode.h"

namespace {
// Use Luau's actual type tags. Luau inserts LUA_TVECTOR before strings,
// so Lua 5.1's numeric type IDs are not ABI-compatible here.
constexpr int kLuaTable = LUA_TTABLE;
constexpr int kLuaFunction = LUA_TFUNCTION;
constexpr uint32_t kSdlInitVideo = 0x00000020u;
constexpr uint32_t kSdlInitJoystick = 0x00000200u;
constexpr uint32_t kSdlInitGameController = 0x00002000u;
constexpr uint32_t kSdlInitEvents = 0x00004000u;
constexpr uint32_t kSdlWindowOpenGL = 0x00000002u;
constexpr uint32_t kSdlWindowShown = 0x00000004u;
constexpr uint32_t kSdlWindowFullscreenDesktop = 0x00001001u;
constexpr uint32_t kSdlQuit = 0x100u;
constexpr uint32_t kSdlWindowEvent = 0x200u;
constexpr uint8_t kSdlWindowEventClose = 14u;
constexpr int kSdlGlContextMajor = 17;
constexpr int kSdlGlContextMinor = 18;
constexpr int kSdlGlProfileMask = 21;
constexpr int kSdlGlProfileEs = 0x0004;
constexpr int kSdlControllerAxisLeftX = 0;
constexpr int kSdlControllerAxisLeftY = 1;
constexpr int kSdlControllerAxisRightX = 2;
constexpr int kSdlControllerAxisRightY = 3;
constexpr int kSdlControllerButtonA = 0;
constexpr int kSdlControllerButtonB = 1;
constexpr int kSdlControllerButtonX = 2;
constexpr int kSdlControllerButtonY = 3;
constexpr int kSdlControllerButtonBack = 4;
constexpr int kSdlControllerButtonStart = 6;
constexpr int kSdlControllerButtonLeftShoulder = 9;
constexpr int kSdlControllerButtonRightShoulder = 10;
constexpr int kSdlControllerButtonDpadUp = 11;
constexpr int kSdlControllerButtonDpadDown = 12;
constexpr int kSdlControllerButtonDpadLeft = 13;
constexpr int kSdlControllerButtonDpadRight = 14;

struct RuntimeLimits {
    size_t allocatedBytes = 0;
    size_t maximumBytes = 48u * 1024u * 1024u;
    uint64_t interruptCount = 0;
    uint64_t maximumInterrupts = 250000;
    std::chrono::steady_clock::time_point started = std::chrono::steady_clock::now();
    std::chrono::milliseconds maximumDuration{5000};
};

void* limitedAllocator(void* userdata, void* pointer, size_t oldSize, size_t newSize) {
    auto* limits = static_cast<RuntimeLimits*>(userdata);
    const size_t accountedOld = pointer ? oldSize : 0;
    if (newSize == 0) {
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
    if (!replacement) return nullptr;
    limits->allocatedBytes = base + newSize;
    return replacement;
}

void executionInterrupt(lua_State* state, int gc) {
    if (gc >= 0) return;
    auto* limits = static_cast<RuntimeLimits*>(lua_callbacks(state)->userdata);
    if (!limits) return;
    ++limits->interruptCount;
    if (limits->interruptCount > limits->maximumInterrupts ||
        std::chrono::steady_clock::now() - limits->started > limits->maximumDuration) {
        luaL_error(state, "[DARKZ] per-frame script execution budget exceeded");
    }
}

int nativeLoadstring(lua_State* state) {
    size_t sourceSize = 0;
    const char* source = luaL_checklstring(state, 1, &sourceSize);
    const char* chunkName = luaL_optstring(state, 2, "=(loadstring)");
    lua_CompileOptions options{};
    options.optimizationLevel = 1;
    options.debugLevel = 1;
    size_t bytecodeSize = 0;
    char* bytecode = luau_compile(source, sourceSize, &options, &bytecodeSize);
    if (!bytecode) {
        lua_pushnil(state);
        lua_pushstring(state, "[DARKZ] Luau compiler allocation failed");
        return 2;
    }
    const int status = luau_load(state, chunkName, bytecode, bytecodeSize, 0);
    std::free(bytecode);
    if (status != LUA_OK) {
        lua_pushnil(state);
        lua_insert(state, -2);
        return 2;
    }
    return 1;
}

bool readText(const std::string& path, std::string& output) {
    std::ifstream file(path, std::ios::binary);
    if (!file) return false;
    output.assign(std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>());
    return true;
}

bool runSource(lua_State* state, RuntimeLimits& limits, const std::string& name,
               const std::string& source, int budgetMs) {
    lua_CompileOptions options{};
    options.optimizationLevel = 1;
    options.debugLevel = 1;
    size_t bytecodeSize = 0;
    char* bytecode = luau_compile(source.data(), source.size(), &options, &bytecodeSize);
    if (!bytecode) {
        std::cerr << "[DARKZ] compiler returned no bytecode: " << name << "\n";
        return false;
    }
    const int loadStatus = luau_load(state, name.c_str(), bytecode, bytecodeSize, 0);
    std::free(bytecode);
    if (loadStatus != LUA_OK) {
        const char* error = lua_tostring(state, -1);
        std::cerr << "[DARKZ] load error in " << name << ": "
                  << (error ? error : "unknown") << "\n";
        lua_pop(state, 1);
        return false;
    }
    limits.started = std::chrono::steady_clock::now();
    limits.interruptCount = 0;
    limits.maximumDuration = std::chrono::milliseconds(budgetMs);
    if (lua_pcall(state, 0, 0, 0) != LUA_OK) {
        const char* error = lua_tostring(state, -1);
        std::cerr << "[DARKZ] runtime error in " << name << ": "
                  << (error ? error : "unknown") << "\n";
        lua_pop(state, 1);
        return false;
    }
    return true;
}

struct Vec3 {
    float x = 0, y = 0, z = 0;
};
Vec3 operator+(Vec3 a, Vec3 b) { return {a.x+b.x,a.y+b.y,a.z+b.z}; }
Vec3 operator-(Vec3 a, Vec3 b) { return {a.x-b.x,a.y-b.y,a.z-b.z}; }
Vec3 operator*(Vec3 a, float s) { return {a.x*s,a.y*s,a.z*s}; }
float dot(Vec3 a, Vec3 b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
Vec3 cross(Vec3 a, Vec3 b) { return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x}; }
Vec3 normalize(Vec3 v) {
    const float m = std::sqrt(std::max(1e-12f, dot(v,v)));
    return v * (1.0f/m);
}

bool readVector3(lua_State* state, int index, Vec3& value) {
    if (lua_type(state, index) != kLuaTable) return false;
    const int base = lua_gettop(state);
    lua_getfield(state, index, "X"); value.x = static_cast<float>(lua_tonumber(state, -1)); lua_pop(state, 1);
    lua_getfield(state, index, "Y"); value.y = static_cast<float>(lua_tonumber(state, -1)); lua_pop(state, 1);
    lua_getfield(state, index, "Z"); value.z = static_cast<float>(lua_tonumber(state, -1)); lua_pop(state, 1);
    lua_settop(state, base);
    return std::isfinite(value.x) && std::isfinite(value.y) && std::isfinite(value.z);
}

float readNumberField(lua_State* state, int index, const char* field, float fallback) {
    lua_getfield(state, index, field);
    const float value = lua_type(state, -1) == 3
        ? static_cast<float>(lua_tonumber(state, -1)) : fallback;
    lua_pop(state, 1);
    return std::isfinite(value) ? value : fallback;
}

struct RenderPart {
    Vec3 position{0,0,0};
    Vec3 size{4,1,2};
    std::array<float,9> rotation{{1,0,0,0,1,0,0,0,1}};
    float color[3]{0.65f,0.68f,0.72f};
};

bool isRenderableClass(const std::string& name) {
    return name == "Part" || name == "MeshPart" || name == "UnionOperation" ||
           name == "WedgePart" || name == "CornerWedgePart" || name == "TrussPart" ||
           name == "Seat" || name == "VehicleSeat" || name == "SpawnLocation";
}

void appendPart(lua_State* state, int objectIndex, std::vector<RenderPart>& parts) {
    if (parts.size() >= 256) return;
    const int base = lua_gettop(state);
    lua_getfield(state, objectIndex, "_className");
    const char* classText = lua_tostring(state, -1);
    const std::string className = classText ? classText : "";
    lua_pop(state, 1);
    if (!isRenderableClass(className)) {
        lua_settop(state, base);
        return;
    }

    lua_getfield(state, objectIndex, "_properties");
    if (lua_type(state, -1) != kLuaTable) { lua_settop(state, base); return; }
    const int propertiesIndex = lua_gettop(state);
    RenderPart part;

    lua_getfield(state, propertiesIndex, "Size");
    if (lua_type(state, -1) == kLuaTable) readVector3(state, -1, part.size);
    lua_pop(state, 1);

    lua_getfield(state, propertiesIndex, "Color");
    if (lua_type(state, -1) == kLuaTable) {
        part.color[0] = readNumberField(state, -1, "R", part.color[0]);
        part.color[1] = readNumberField(state, -1, "G", part.color[1]);
        part.color[2] = readNumberField(state, -1, "B", part.color[2]);
    }
    lua_pop(state, 1);

    const float transparency = readNumberField(state, propertiesIndex, "Transparency", 0.0f);
    if (transparency >= 0.95f) { lua_settop(state, base); return; }

    lua_getfield(state, propertiesIndex, "CFrame");
    if (lua_type(state, -1) == kLuaTable) {
        const int cframeIndex = lua_gettop(state);
        lua_getfield(state, cframeIndex, "_p");
        if (lua_type(state, -1) == kLuaTable) readVector3(state, -1, part.position);
        lua_pop(state, 1);
        lua_getfield(state, cframeIndex, "_r");
        if (lua_type(state, -1) == kLuaTable) {
            const int rotationIndex = lua_gettop(state);
            for (int i = 1; i <= 9; ++i) {
                lua_rawgeti(state, rotationIndex, i);
                const float v = static_cast<float>(lua_tonumber(state, -1));
                if (std::isfinite(v)) part.rotation[static_cast<size_t>(i-1)] = v;
                lua_pop(state, 1);
            }
        }
        lua_pop(state, 1);
    }
    lua_pop(state, 1);

    part.size.x = std::clamp(part.size.x, 0.02f, 128.0f);
    part.size.y = std::clamp(part.size.y, 0.02f, 128.0f);
    part.size.z = std::clamp(part.size.z, 0.02f, 128.0f);
    parts.push_back(part);
    lua_settop(state, base);
}

void walkInstances(lua_State* state, int objectIndex, std::vector<RenderPart>& parts) {
    if (parts.size() >= 256) return;
    const int base = lua_gettop(state);
    appendPart(state, objectIndex, parts);
    lua_getfield(state, objectIndex, "_children");
    if (lua_type(state, -1) == kLuaTable) {
        const int childrenIndex = lua_gettop(state);
        lua_pushnil(state);
        while (lua_next(state, childrenIndex) != 0) {
            if (lua_type(state, -1) == kLuaTable) walkInstances(state, -1, parts);
            lua_pop(state, 1);
            if (parts.size() >= 256) break;
        }
    }
    lua_settop(state, base);
}

static char gWorkspaceRegistryKey;

int bindWorkspaceForRenderer(lua_State* state) {
    if (lua_type(state, 1) != kLuaTable) {
        luaL_error(state, "[DARKZ] renderer Workspace binding expects an Instance table");
        return 0;
    }
    std::cerr << "[DARKZ] Workspace binding callback invoked.\n";
    lua_pushlightuserdata(state, &gWorkspaceRegistryKey);
    lua_pushvalue(state, 1);
    lua_rawset(state, LUA_REGISTRYINDEX);
    return 0;
}

std::vector<RenderPart> collectScene(lua_State* state) {
    std::vector<RenderPart> parts;
    const int base = lua_gettop(state);
    lua_pushlightuserdata(state, &gWorkspaceRegistryKey);
    lua_rawget(state, LUA_REGISTRYINDEX);
    if (lua_type(state, -1) == kLuaTable) {
        const int workspaceIndex = lua_gettop(state);
        lua_getfield(state, workspaceIndex, "_children");
        size_t directChildren = 0;
        if (lua_type(state, -1) == kLuaTable) {
            lua_pushnil(state);
            while (lua_next(state, -2) != 0) {
                ++directChildren;
                if (directChildren == 1 && lua_type(state, -1) == kLuaTable) {
                    lua_getfield(state, -1, "_className");
                    const char* cls = lua_tostring(state, -1);
                    std::cerr << "[DARKZ] first Workspace child class="
                              << (cls ? cls : "nil") << "\n";
                    lua_pop(state, 1);
                }
                lua_pop(state, 1);
            }
        }
        lua_pop(state, 1);
        std::cerr << "[DARKZ] Workspace registry has " << directChildren << " direct children.\n";
        walkInstances(state, workspaceIndex, parts);
    } else {
        std::cerr << "[DARKZ] bootstrap did not register Workspace for the renderer.\n";
    }
    lua_settop(state, base);
    return parts;
}

struct Camera {
    Vec3 position{0,4,12};
    Vec3 target{0,1,0};
    float fov = 70.0f;
};

Camera readCamera(lua_State* state) {
    Camera camera;
    const int base = lua_gettop(state);
    lua_getglobal(state, "DARKZ_CAMERA");
    if (lua_type(state, -1) == kLuaTable) {
        const int index = lua_gettop(state);
        lua_getfield(state, index, "Position");
        readVector3(state, -1, camera.position);
        lua_pop(state, 1);
        lua_getfield(state, index, "Target");
        readVector3(state, -1, camera.target);
        lua_pop(state, 1);
        camera.fov = std::clamp(readNumberField(state, index, "FOV", 70.0f), 35.0f, 100.0f);
    }
    lua_settop(state, base);
    return camera;
}

struct InputState {
    float moveX = 0, moveY = 0, lookX = 0, lookY = 0;
    bool buttonA = false, buttonB = false, buttonX = false, buttonY = false;
    bool leftShoulder = false, rightShoulder = false, quit = false;
};

void setInputGlobals(lua_State* state, const InputState& input) {
    lua_getglobal(state, "DARKZ_INPUT");
    if (lua_type(state, -1) != kLuaTable) {
        lua_pop(state, 1);
        lua_newtable(state);
        lua_setglobal(state, "DARKZ_INPUT");
        lua_getglobal(state, "DARKZ_INPUT");
    }
    const int index = lua_gettop(state);
    auto number = [&](const char* key, float value) {
        lua_pushnumber(state, value); lua_setfield(state, index, key);
    };
    auto boolean = [&](const char* key, bool value) {
        lua_pushboolean(state, value ? 1 : 0); lua_setfield(state, index, key);
    };
    number("MoveX", input.moveX); number("MoveY", input.moveY);
    number("LookX", input.lookX); number("LookY", input.lookY);
    boolean("ButtonA", input.buttonA); boolean("ButtonB", input.buttonB);
    boolean("ButtonX", input.buttonX); boolean("ButtonY", input.buttonY);
    boolean("LeftShoulder", input.leftShoulder); boolean("RightShoulder", input.rightShoulder);
    boolean("Quit", input.quit);
    lua_pop(state, 1);
}

bool frameLua(lua_State* state, RuntimeLimits& limits, float dt) {
    setInputGlobals(state, InputState{});
    lua_getglobal(state, "DARKZ_FRAME");
    if (lua_type(state, -1) != kLuaFunction) {
        lua_pop(state, 1);
        std::cerr << "[DARKZ] bootstrap does not expose DARKZ_FRAME(dt)\n";
        return false;
    }
    lua_pushnumber(state, dt);
    limits.started = std::chrono::steady_clock::now();
    limits.interruptCount = 0;
    limits.maximumDuration = std::chrono::milliseconds(40);
    const int status = lua_pcall(state, 1, 0, 0);
    if (status != LUA_OK) {
        const char* error = lua_tostring(state, -1);
        std::cerr << "[DARKZ] frame callback failed: " << (error ? error : "unknown") << "\n";
        lua_pop(state, 1);
        return false;
    }
    return true;
}

bool readIntegerGlobal(lua_State* state, const char* name, int expected) {
    lua_getglobal(state, name);
    const int actual = static_cast<int>(lua_tonumber(state, -1));
    lua_pop(state, 1);
    return actual == expected;
}

struct SDLApi {
    void* library = nullptr;
    int (*Init)(uint32_t) = nullptr;
    void (*Quit)() = nullptr;
    void* (*CreateWindow)(const char*, int, int, int, int, uint32_t) = nullptr;
    void (*DestroyWindow)(void*) = nullptr;
    int (*GLSetAttribute)(int, int) = nullptr;
    void* (*GLCreateContext)(void*) = nullptr;
    void (*GLDeleteContext)(void*) = nullptr;
    int (*GLSetSwapInterval)(int) = nullptr;
    void (*GLSwapWindow)(void*) = nullptr;
    void* (*GLGetProcAddress)(const char*) = nullptr;
    int (*PollEvent)(void*) = nullptr;
    int (*NumJoysticks)() = nullptr;
    int (*IsGameController)(int) = nullptr;
    void* (*GameControllerOpen)(int) = nullptr;
    int16_t (*GameControllerGetAxis)(void*, int) = nullptr;
    uint8_t (*GameControllerGetButton)(void*, int) = nullptr;
    void (*GameControllerClose)(void*) = nullptr;
    void* (*JoystickOpen)(int) = nullptr;
    int16_t (*JoystickGetAxis)(void*, int) = nullptr;
    uint8_t (*JoystickGetButton)(void*, int) = nullptr;
    void (*JoystickClose)(void*) = nullptr;
    const char* (*GetError)() = nullptr;
    void (*SetWindowTitle)(void*, const char*) = nullptr;

    bool load() {
        const char* names[] = {"libSDL2-2.0.so.0", "libSDL2.so", "libSDL2-2.0.so"};
        for (const char* name : names) {
            library = dlopen(name, RTLD_NOW | RTLD_LOCAL);
            if (library) break;
        }
        if (!library) {
            const char* error = dlerror();
            std::cerr << "[DARKZ] SDL2 load failed: " << (error ? error : "not found") << "\n";
            return false;
        }
#define SDL_SYM(member, symbol) member = reinterpret_cast<decltype(member)>(dlsym(library, symbol)); if (!member) { std::cerr << "[DARKZ] Missing SDL2 symbol: " << symbol << "\n"; return false; }
        SDL_SYM(Init, "SDL_Init")
        SDL_SYM(Quit, "SDL_Quit")
        SDL_SYM(CreateWindow, "SDL_CreateWindow")
        SDL_SYM(DestroyWindow, "SDL_DestroyWindow")
        SDL_SYM(GLSetAttribute, "SDL_GL_SetAttribute")
        SDL_SYM(GLCreateContext, "SDL_GL_CreateContext")
        SDL_SYM(GLDeleteContext, "SDL_GL_DeleteContext")
        SDL_SYM(GLSetSwapInterval, "SDL_GL_SetSwapInterval")
        SDL_SYM(GLSwapWindow, "SDL_GL_SwapWindow")
        SDL_SYM(GLGetProcAddress, "SDL_GL_GetProcAddress")
        SDL_SYM(PollEvent, "SDL_PollEvent")
        SDL_SYM(NumJoysticks, "SDL_NumJoysticks")
        SDL_SYM(IsGameController, "SDL_IsGameController")
        SDL_SYM(GameControllerOpen, "SDL_GameControllerOpen")
        SDL_SYM(GameControllerGetAxis, "SDL_GameControllerGetAxis")
        SDL_SYM(GameControllerGetButton, "SDL_GameControllerGetButton")
        SDL_SYM(GameControllerClose, "SDL_GameControllerClose")
        SDL_SYM(JoystickOpen, "SDL_JoystickOpen")
        SDL_SYM(JoystickGetAxis, "SDL_JoystickGetAxis")
        SDL_SYM(JoystickGetButton, "SDL_JoystickGetButton")
        SDL_SYM(JoystickClose, "SDL_JoystickClose")
        SDL_SYM(GetError, "SDL_GetError")
        SDL_SYM(SetWindowTitle, "SDL_SetWindowTitle")
#undef SDL_SYM
        return true;
    }

    void unload() {
        if (library) dlclose(library);
        library = nullptr;
    }
};

using GLenum = unsigned int;
using GLuint = unsigned int;
using GLint = int;
using GLsizei = int;
using GLboolean = unsigned char;
using GLsizeiptr = std::ptrdiff_t;
using GLchar = char;

struct GLApi {
    void (*Viewport)(GLint,GLint,GLsizei,GLsizei) = nullptr;
    void (*ClearColor)(float,float,float,float) = nullptr;
    void (*Clear)(GLenum) = nullptr;
    void (*Enable)(GLenum) = nullptr;
    void (*DepthFunc)(GLenum) = nullptr;
    GLuint (*CreateShader)(GLenum) = nullptr;
    void (*ShaderSource)(GLuint,GLsizei,const GLchar* const*,const GLint*) = nullptr;
    void (*CompileShader)(GLuint) = nullptr;
    void (*GetShaderiv)(GLuint,GLenum,GLint*) = nullptr;
    void (*GetShaderInfoLog)(GLuint,GLsizei,GLsizei*,GLchar*) = nullptr;
    GLuint (*CreateProgram)() = nullptr;
    void (*AttachShader)(GLuint,GLuint) = nullptr;
    void (*BindAttribLocation)(GLuint,GLuint,const GLchar*) = nullptr;
    void (*LinkProgram)(GLuint) = nullptr;
    void (*GetProgramiv)(GLuint,GLenum,GLint*) = nullptr;
    void (*GetProgramInfoLog)(GLuint,GLsizei,GLsizei*,GLchar*) = nullptr;
    void (*UseProgram)(GLuint) = nullptr;
    GLint (*GetUniformLocation)(GLuint,const GLchar*) = nullptr;
    void (*UniformMatrix4fv)(GLint,GLsizei,GLboolean,const float*) = nullptr;
    void (*GenBuffers)(GLsizei,GLuint*) = nullptr;
    void (*BindBuffer)(GLenum,GLuint) = nullptr;
    void (*BufferData)(GLenum,GLsizeiptr,const void*,GLenum) = nullptr;
    void (*EnableVertexAttribArray)(GLuint) = nullptr;
    void (*VertexAttribPointer)(GLuint,GLint,GLenum,GLboolean,GLsizei,const void*) = nullptr;
    void (*DrawArrays)(GLenum,GLint,GLsizei) = nullptr;
    void (*DeleteBuffers)(GLsizei,const GLuint*) = nullptr;
    void (*DeleteProgram)(GLuint) = nullptr;
    void (*DeleteShader)(GLuint) = nullptr;

    bool load(SDLApi& sdl) {
#define GL_SYM(member, symbol) member = reinterpret_cast<decltype(member)>(sdl.GLGetProcAddress(symbol)); if (!member) { std::cerr << "[DARKZ] GLES symbol missing: " << symbol << "\n"; return false; }
        GL_SYM(Viewport, "glViewport")
        GL_SYM(ClearColor, "glClearColor")
        GL_SYM(Clear, "glClear")
        GL_SYM(Enable, "glEnable")
        GL_SYM(DepthFunc, "glDepthFunc")
        GL_SYM(CreateShader, "glCreateShader")
        GL_SYM(ShaderSource, "glShaderSource")
        GL_SYM(CompileShader, "glCompileShader")
        GL_SYM(GetShaderiv, "glGetShaderiv")
        GL_SYM(GetShaderInfoLog, "glGetShaderInfoLog")
        GL_SYM(CreateProgram, "glCreateProgram")
        GL_SYM(AttachShader, "glAttachShader")
        GL_SYM(BindAttribLocation, "glBindAttribLocation")
        GL_SYM(LinkProgram, "glLinkProgram")
        GL_SYM(GetProgramiv, "glGetProgramiv")
        GL_SYM(GetProgramInfoLog, "glGetProgramInfoLog")
        GL_SYM(UseProgram, "glUseProgram")
        GL_SYM(GetUniformLocation, "glGetUniformLocation")
        GL_SYM(UniformMatrix4fv, "glUniformMatrix4fv")
        GL_SYM(GenBuffers, "glGenBuffers")
        GL_SYM(BindBuffer, "glBindBuffer")
        GL_SYM(BufferData, "glBufferData")
        GL_SYM(EnableVertexAttribArray, "glEnableVertexAttribArray")
        GL_SYM(VertexAttribPointer, "glVertexAttribPointer")
        GL_SYM(DrawArrays, "glDrawArrays")
        GL_SYM(DeleteBuffers, "glDeleteBuffers")
        GL_SYM(DeleteProgram, "glDeleteProgram")
        GL_SYM(DeleteShader, "glDeleteShader")
#undef GL_SYM
        return true;
    }
};

struct Vertex { float x,y,z,r,g,b; };

bool multiplyMatrix(const float a[16], const float b[16], float out[16]) {
    for (int col=0; col<4; ++col)
        for (int row=0; row<4; ++row) {
            float sum=0;
            for (int k=0; k<4; ++k) sum += a[k*4+row]*b[col*4+k];
            out[col*4+row]=sum;
        }
    return true;
}

void perspective(float fovDegrees, float aspect, float nearPlane, float farPlane, float out[16]) {
    std::fill(out,out+16,0.0f);
    const float f=1.0f/std::tan(fovDegrees*0.008726646259971648f);
    out[0]=f/aspect; out[5]=f;
    out[10]=(farPlane+nearPlane)/(nearPlane-farPlane);
    out[11]=-1.0f;
    out[14]=(2.0f*farPlane*nearPlane)/(nearPlane-farPlane);
}

void lookAt(Vec3 eye, Vec3 target, float out[16]) {
    const Vec3 f=normalize(target-eye);
    const Vec3 s=normalize(cross(f,{0,1,0}));
    const Vec3 u=cross(s,f);
    std::fill(out,out+16,0.0f);
    out[0]=s.x; out[4]=s.y; out[8]=s.z;
    out[1]=u.x; out[5]=u.y; out[9]=u.z;
    out[2]=-f.x; out[6]=-f.y; out[10]=-f.z;
    out[12]=-dot(s,eye); out[13]=-dot(u,eye); out[14]=dot(f,eye); out[15]=1.0f;
}

void transformPoint(const RenderPart& part, Vec3 local, Vec3& world) {
    const auto& r=part.rotation;
    world={
        part.position.x+r[0]*local.x+r[1]*local.y+r[2]*local.z,
        part.position.y+r[3]*local.x+r[4]*local.y+r[5]*local.z,
        part.position.z+r[6]*local.x+r[7]*local.y+r[8]*local.z
    };
}

void buildVertices(const std::vector<RenderPart>& parts, std::vector<Vertex>& vertices) {
    static const Vec3 faceCorners[6][4] = {
        {{-1,-1,1},{1,-1,1},{1,1,1},{-1,1,1}},
        {{1,-1,-1},{-1,-1,-1},{-1,1,-1},{1,1,-1}},
        {{1,-1,1},{1,-1,-1},{1,1,-1},{1,1,1}},
        {{-1,-1,-1},{-1,-1,1},{-1,1,1},{-1,1,-1}},
        {{-1,1,1},{1,1,1},{1,1,-1},{-1,1,-1}},
        {{-1,-1,-1},{1,-1,-1},{1,-1,1},{-1,-1,1}}
    };
    static const Vec3 faceNormals[6]={{0,0,1},{0,0,-1},{1,0,0},{-1,0,0},{0,1,0},{0,-1,0}};
    static const int order[6]={0,1,2,0,2,3};
    const Vec3 light=normalize({-0.45f,0.82f,0.35f});
    vertices.clear();
    vertices.reserve(parts.size()*36);
    for (const RenderPart& part : parts) {
        for (int face=0; face<6; ++face) {
            Vec3 normal;
            transformPoint(part,faceNormals[face],normal);
            normal=normalize({normal.x-part.position.x,normal.y-part.position.y,normal.z-part.position.z});
            const float shade=0.30f+0.70f*std::max(0.0f,dot(normal,light));
            for (int n : order) {
                const Vec3 c=faceCorners[face][n];
                const Vec3 local{c.x*part.size.x*0.5f,c.y*part.size.y*0.5f,c.z*part.size.z*0.5f};
                Vec3 world; transformPoint(part,local,world);
                vertices.push_back({world.x,world.y,world.z,
                    std::clamp(part.color[0]*shade,0.0f,1.0f),
                    std::clamp(part.color[1]*shade,0.0f,1.0f),
                    std::clamp(part.color[2]*shade,0.0f,1.0f)});
            }
        }
    }
}

struct Renderer {
    SDLApi sdl;
    GLApi gl;
    void* window = nullptr;
    void* context = nullptr;
    GLuint program = 0, buffer = 0;
    GLint mvpLocation = -1;
    bool initialized = false;
    void* controller = nullptr;
    void* joystick = nullptr;
    bool controllerIsGameController = false;
    std::vector<Vertex> vertices;

    bool init() {
        if (!sdl.load()) return false;
        const uint32_t flags=kSdlInitVideo|kSdlInitJoystick|kSdlInitGameController|kSdlInitEvents;
        if (sdl.Init(flags) != 0) {
            std::cerr << "[DARKZ] SDL_Init failed: " << sdl.GetError() << "\n";
            return false;
        }
        sdl.GLSetAttribute(kSdlGlContextMajor,2);
        sdl.GLSetAttribute(kSdlGlContextMinor,0);
        sdl.GLSetAttribute(kSdlGlProfileMask,kSdlGlProfileEs);
        sdl.GLSetAttribute(6,16);
        sdl.GLSetAttribute(5,1);
        window=sdl.CreateWindow("DARKZ ROBLOX R36S",0x1FFF0000,0x1FFF0000,640,480,
            kSdlWindowOpenGL|kSdlWindowShown|kSdlWindowFullscreenDesktop);
        if (!window) {
            std::cerr << "[DARKZ] Fullscreen window failed, trying 640x480: " << sdl.GetError() << "\n";
            window=sdl.CreateWindow("DARKZ ROBLOX R36S",0x1FFF0000,0x1FFF0000,640,480,
                kSdlWindowOpenGL|kSdlWindowShown);
        }
        if (!window) { std::cerr << "[DARKZ] SDL_CreateWindow failed: " << sdl.GetError() << "\n"; return false; }
        context=sdl.GLCreateContext(window);
        if (!context) { std::cerr << "[DARKZ] SDL_GL_CreateContext failed: " << sdl.GetError() << "\n"; return false; }
        sdl.GLSetSwapInterval(1);
        if (!gl.load(sdl)) return false;
        if (!createProgram()) return false;
        gl.GenBuffers(1,&buffer);
        gl.Enable(0x0B71u);
        gl.DepthFunc(0x0203u);
        gl.Viewport(0,0,640,480);
        openController();
        initialized=true;
        std::cout << "[DARKZ] SDL2 + OpenGL ES 2.0 initialized at 640x480\n";
        return true;
    }

    GLuint compile(GLenum type,const char* source) {
        GLuint shader=gl.CreateShader(type);
        const GLchar* strings[1]={source};
        gl.ShaderSource(shader,1,strings,nullptr);
        gl.CompileShader(shader);
        GLint ok=0; gl.GetShaderiv(shader,0x8B81u,&ok);
        if (!ok) {
            char log[1024]{}; gl.GetShaderInfoLog(shader,sizeof(log),nullptr,log);
            std::cerr << "[DARKZ] GLES shader compile failed: " << log << "\n";
            gl.DeleteShader(shader); return 0;
        }
        return shader;
    }

    bool createProgram() {
        static const char* vertexShader =
            "attribute vec3 aPosition; attribute vec3 aColor; uniform mat4 uMvp; varying vec3 vColor;"
            "void main(){ gl_Position=uMvp*vec4(aPosition,1.0); vColor=aColor; }";
        static const char* fragmentShader =
            "precision mediump float; varying vec3 vColor; void main(){ gl_FragColor=vec4(vColor,1.0); }";
        GLuint vs=compile(0x8B31u,vertexShader);
        GLuint fs=compile(0x8B30u,fragmentShader);
        if (!vs||!fs) return false;
        program=gl.CreateProgram();
        gl.AttachShader(program,vs); gl.AttachShader(program,fs);
        gl.BindAttribLocation(program,0,"aPosition");
        gl.BindAttribLocation(program,1,"aColor");
        gl.LinkProgram(program);
        GLint ok=0; gl.GetProgramiv(program,0x8B82u,&ok);
        if (!ok) {
            char log[1024]{}; gl.GetProgramInfoLog(program,sizeof(log),nullptr,log);
            std::cerr << "[DARKZ] GLES program link failed: " << log << "\n";
        }
        gl.DeleteShader(vs); gl.DeleteShader(fs);
        if (!ok) return false;
        mvpLocation=gl.GetUniformLocation(program,"uMvp");
        return mvpLocation>=0;
    }

    void openController() {
        const int count=sdl.NumJoysticks();
        for (int i=0;i<count;++i) {
            if (sdl.IsGameController(i)) {
                controller=sdl.GameControllerOpen(i);
                if (controller) { controllerIsGameController=true; break; }
            }
            if (!joystick) joystick=sdl.JoystickOpen(i);
            if (joystick) break;
        }
        if (controller || joystick) std::cout << "[DARKZ] physical gamepad detected\n";
        else std::cout << "[DARKZ] no SDL gamepad detected; waiting for window events\n";
    }

    static float axisValue(int16_t raw) {
        float value=static_cast<float>(raw)/32767.0f;
        if (std::abs(value)<0.16f) return 0.0f;
        return std::copysign((std::abs(value)-0.16f)/0.84f,value);
    }

    InputState pollInput(bool& quit) {
        alignas(8) unsigned char event[64]{};
        while (sdl.PollEvent(event)) {
            uint32_t type=0; std::memcpy(&type,event,sizeof(type));
            if (type==kSdlQuit) quit=true;
            if (type==kSdlWindowEvent && event[12]==kSdlWindowEventClose) quit=true;
        }
        InputState input;
        auto button=[&](int id)->bool {
            return controllerIsGameController && controller
                ? sdl.GameControllerGetButton(controller,id)!=0
                : (joystick && sdl.JoystickGetButton(joystick,id)!=0);
        };
        int16_t lx=0,ly=0,rx=0,ry=0;
        if (controllerIsGameController && controller) {
            lx=sdl.GameControllerGetAxis(controller,kSdlControllerAxisLeftX);
            ly=sdl.GameControllerGetAxis(controller,kSdlControllerAxisLeftY);
            rx=sdl.GameControllerGetAxis(controller,kSdlControllerAxisRightX);
            ry=sdl.GameControllerGetAxis(controller,kSdlControllerAxisRightY);
        } else if (joystick) {
            lx=sdl.JoystickGetAxis(joystick,0); ly=sdl.JoystickGetAxis(joystick,1);
            rx=sdl.JoystickGetAxis(joystick,2); ry=sdl.JoystickGetAxis(joystick,3);
        }
        input.moveX=axisValue(lx);
        input.moveY=-axisValue(ly);
        input.lookX=axisValue(rx);
        input.lookY=axisValue(ry);
        if (button(kSdlControllerButtonDpadLeft)) input.moveX-=1.0f;
        if (button(kSdlControllerButtonDpadRight)) input.moveX+=1.0f;
        if (button(kSdlControllerButtonDpadUp)) input.moveY+=1.0f;
        if (button(kSdlControllerButtonDpadDown)) input.moveY-=1.0f;
        input.moveX=std::clamp(input.moveX,-1.0f,1.0f);
        input.moveY=std::clamp(input.moveY,-1.0f,1.0f);
        input.buttonA=button(kSdlControllerButtonA); input.buttonB=button(kSdlControllerButtonB);
        input.buttonX=button(kSdlControllerButtonX); input.buttonY=button(kSdlControllerButtonY);
        input.leftShoulder=button(kSdlControllerButtonLeftShoulder);
        input.rightShoulder=button(kSdlControllerButtonRightShoulder);
        input.quit=quit || (button(kSdlControllerButtonStart)&&button(kSdlControllerButtonBack));
        return input;
    }

    void draw(const std::vector<RenderPart>& parts,const Camera& camera) {
        buildVertices(parts,vertices);
        float projection[16],view[16],mvp[16];
        perspective(camera.fov,640.0f/480.0f,0.08f,220.0f,projection);
        lookAt(camera.position,camera.target,view);
        multiplyMatrix(projection,view,mvp);
        gl.Viewport(0,0,640,480);
        gl.ClearColor(0.055f,0.075f,0.105f,1.0f);
        gl.Clear(0x00004000u|0x00000100u);
        gl.UseProgram(program);
        gl.UniformMatrix4fv(mvpLocation,1,0,mvp);
        gl.BindBuffer(0x8892u,buffer);
        gl.BufferData(0x8892u,static_cast<GLsizeiptr>(vertices.size()*sizeof(Vertex)),
            vertices.empty()?nullptr:vertices.data(),0x88E8u);
        gl.EnableVertexAttribArray(0); gl.EnableVertexAttribArray(1);
        gl.VertexAttribPointer(0,3,0x1406u,0,sizeof(Vertex),reinterpret_cast<const void*>(offsetof(Vertex,x)));
        gl.VertexAttribPointer(1,3,0x1406u,0,sizeof(Vertex),reinterpret_cast<const void*>(offsetof(Vertex,r)));
        if (!vertices.empty()) gl.DrawArrays(0x0004u,0,static_cast<GLsizei>(vertices.size()));
        sdl.GLSwapWindow(window);
    }

    void setTitle(const std::string& title) { if (window) sdl.SetWindowTitle(window,title.c_str()); }

    void shutdown() {
        if (controller) sdl.GameControllerClose(controller);
        if (joystick) sdl.JoystickClose(joystick);
        if (buffer&&gl.DeleteBuffers) gl.DeleteBuffers(1,&buffer);
        if (program&&gl.DeleteProgram) gl.DeleteProgram(program);
        if (context&&sdl.GLDeleteContext) sdl.GLDeleteContext(context);
        if (window&&sdl.DestroyWindow) sdl.DestroyWindow(window);
        if (sdl.Quit) sdl.Quit();
        sdl.unload();
        initialized=false;
    }
};

size_t residentMemoryKb() {
    std::ifstream file("/proc/self/status");
    std::string line;
    while (std::getline(file,line)) {
        if (line.rfind("VmRSS:",0)==0) {
            size_t value=0; std::sscanf(line.c_str(),"VmRSS: %zu",&value); return value;
        }
    }
    return 0;
}

bool callFrame(lua_State* state,RuntimeLimits& limits,float dt,const InputState& input) {
    setInputGlobals(state,input);
    lua_getglobal(state,"DARKZ_FRAME");
    if (lua_type(state,-1)!=kLuaFunction) {
        lua_pop(state,1);
        std::cerr << "[DARKZ] missing DARKZ_FRAME(dt); use Build 005 bootstrap\n";
        return false;
    }
    lua_pushnumber(state,dt);
    limits.started=std::chrono::steady_clock::now();
    limits.interruptCount=0;
    limits.maximumDuration=std::chrono::milliseconds(40);
    if (lua_pcall(state,1,0,0)!=LUA_OK) {
        const char* error=lua_tostring(state,-1);
        std::cerr << "[DARKZ] frame error: " << (error?error:"unknown") << "\n";
        lua_pop(state,1); return false;
    }
    return true;
}
} // namespace

int main(int argc,char** argv) {
    if (argc<3 || argc>5) {
        std::cerr << "Usage: darkz-r36s <bootstrap.luau> <demo.luau> [--headless-frames N]\n";
        return 2;
    }
    int headlessFrames=0;
    if (argc==5 && std::string(argv[3])=="--headless-frames") {
        headlessFrames=std::clamp(std::atoi(argv[4]),1,600);
    } else if (argc!=3) {
        std::cerr << "[DARKZ] invalid arguments\n"; return 2;
    }

    std::string bootstrap,script;
    if (!readText(argv[1],bootstrap)||!readText(argv[2],script)) {
        std::cerr << "[DARKZ] cannot read bootstrap or demo script\n"; return 2;
    }

    RuntimeLimits limits;
    limits.maximumBytes=48u*1024u*1024u;
    limits.maximumDuration=std::chrono::milliseconds(5000);
    lua_State* state=lua_newstate(limitedAllocator,&limits);
    if (!state) { std::cerr << "[DARKZ] cannot create Luau VM within 48 MiB\n"; return 3; }
    luaL_openlibs(state);
    lua_callbacks(state)->userdata=&limits;
    lua_callbacks(state)->interrupt=executionInterrupt;
    // Register before running the bootstrap; this callback stores the exact
    // Workspace Instance reference in the Lua registry for native traversal.
    lua_pushcfunction(state, bindWorkspaceForRenderer, "DARKZ_BIND_WORKSPACE");
    lua_setglobal(state, "DARKZ_BIND_WORKSPACE");
    lua_getglobal(state, "DARKZ_BIND_WORKSPACE");
    std::cerr << "[DARKZ] native Workspace binder registered as Lua type "
              << lua_type(state, -1) << "\n";
    lua_pop(state, 1);
    lua_pushcfunction(state,nativeLoadstring,"loadstring");
    lua_setglobal(state,"loadstring");
    lua_newtable(state);
    lua_pushnumber(state,0); lua_setfield(state,-2,"MoveX");
    lua_pushnumber(state,0); lua_setfield(state,-2,"MoveY");
    lua_pushnumber(state,0); lua_setfield(state,-2,"LookX");
    lua_pushnumber(state,0); lua_setfield(state,-2,"LookY");
    lua_setglobal(state,"DARKZ_INPUT");

    if (!runSource(state,limits,argv[1],bootstrap,5000)||
        !runSource(state,limits,argv[2],script,5000)) {
        lua_close(state); return 1;
    }

    std::vector<RenderPart> scene=collectScene(state);
    if (scene.empty()) {
        std::cerr << "[DARKZ] demo produced no renderable Workspace BaseParts\n";
        lua_close(state); return 4;
    }
    std::cout << "[DARKZ] local Luau scene ready: " << scene.size() << " renderable Parts\n";

    if (headlessFrames>0) {
        InputState input;
        for (int frame=0;frame<headlessFrames;++frame) {
            if (!callFrame(state,limits,1.0f/60.0f,input)) { lua_close(state); return 5; }
            scene=collectScene(state);
            if (scene.empty()) { std::cerr << "[DARKZ] scene became empty\n"; lua_close(state); return 6; }
        }
        const bool renderCountOk=readIntegerGlobal(state,"DARKZ_DEMO_RENDER_COUNT",headlessFrames);
        const bool heartbeatCountOk=readIntegerGlobal(state,"DARKZ_DEMO_HEARTBEAT_COUNT",headlessFrames);
        std::cout << "[DARKZ] headless frame-loop smoke: " << headlessFrames
                  << " frames, " << scene.size() << " parts, Luau RenderStepped/Heartbeat "
                  << (renderCountOk&&heartbeatCountOk?"PASS":"FAIL") << "\n";
        std::cout << "[DARKZ] Luau heap: " << lua_totalbytes(state,0)
                  << " / " << limits.maximumBytes << " bytes\n";
        lua_close(state);
        return renderCountOk&&heartbeatCountOk?0:7;
    }

    Renderer renderer;
    if (!renderer.init()) {
        renderer.shutdown();
        lua_close(state);
        std::cerr << "[DARKZ] unable to initialize SDL2/OpenGL ES; inspect SDL2/EGL/GLES on ArkOS\n";
        return 10;
    }

    bool quit=false;
    auto previous=std::chrono::steady_clock::now();
    auto statsStart=previous;
    unsigned frames=0;
    float smoothedFps=0;
    while (!quit) {
        const auto now=std::chrono::steady_clock::now();
        float dt=std::chrono::duration<float>(now-previous).count();
        previous=now;
        dt=std::clamp(dt,1.0f/240.0f,0.05f);
        InputState input=renderer.pollInput(quit);
        if (!callFrame(state,limits,dt,input)) break;
        scene=collectScene(state);
        const Camera camera=readCamera(state);
        renderer.draw(scene,camera);
        ++frames;
        const float elapsed=std::chrono::duration<float>(now-statsStart).count();
        if (elapsed>=1.0f) {
            const float fps=static_cast<float>(frames)/elapsed;
            smoothedFps=smoothedFps==0?fps:(smoothedFps*0.65f+fps*0.35f);
            const size_t rss=residentMemoryKb();
            char title[160];
            std::snprintf(title,sizeof(title),"DARKZ ROBLOX | %.1f FPS | %zu Parts | RAM %zu MiB",
                smoothedFps,scene.size(),rss/1024);
            renderer.setTitle(title);
            std::cout << "[DARKZ] FPS=" << smoothedFps << " Parts=" << scene.size()
                      << " RSS=" << rss/1024 << " MiB\n";
            frames=0; statsStart=now;
        }
        if (input.quit) quit=true;
    }
    std::cout << "[DARKZ] exiting local runtime\n";
    renderer.shutdown();
    lua_close(state);
    return 0;
}
