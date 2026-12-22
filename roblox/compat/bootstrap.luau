-- DARKZ Roblox compatibility research layer.
-- This is a deliberately small offline API model, not the Roblox engine.
local function makeObject(className, name)
    local object = {
        ClassName = className,
        Name = name or className,
        _parent = nil,
        _children = {},
        _destroyed = false,
    }
    local methods = {}
    function methods:IsA(expected)
        return self.ClassName == expected or expected == "Instance"
    end
    function methods:GetChildren()
        local result = {}
        for index, child in ipairs(self._children) do result[index] = child end
        return result
    end
    function methods:FindFirstChild(childName)
        for _, child in ipairs(self._children) do
            if child.Name == childName and not child._destroyed then return child end
        end
        return nil
    end
    function methods:Destroy()
        self.Parent = nil
        self._destroyed = true
    end
    return setmetatable(object, {
        __index = function(self, key)
            if key == "Parent" then return rawget(self, "_parent") end
            return methods[key]
        end,
        __newindex = function(self, key, value)
            if key ~= "Parent" then rawset(self, key, value); return end
            local previous = rawget(self, "_parent")
            if previous == value then return end
            if previous then
                for index = #previous._children, 1, -1 do
                    if previous._children[index] == self then
                        table.remove(previous._children, index)
                        break
                    end
                end
            end
            rawset(self, "_parent", value)
            if value then table.insert(value._children, self) end
        end,
    })
end

local services = {}
local workspaceRoot = makeObject("Workspace", "Workspace")
local replicatedStorage = makeObject("ReplicatedStorage", "ReplicatedStorage")
local players = makeObject("Players", "Players")
local runService = {
    ClassName = "RunService",
    Name = "RunService",
    IsClient = function() return false end,
    IsServer = function() return false end,
    IsStudio = function() return false end,
}
services.Workspace = workspaceRoot
services.ReplicatedStorage = replicatedStorage
services.Players = players
services.RunService = runService

game = {
    GetService = function(_, serviceName)
        local service = services[serviceName]
        assert(service, "[DARKZ] unsupported service in compatibility layer: " .. tostring(serviceName))
        return service
    end,
}
workspace = workspaceRoot
Instance = {
    new = function(className)
        assert(type(className) == "string" and #className > 0, "Instance.new expects a class name")
        return makeObject(className)
    end,
}
DARKZ_CAPABILITIES = {
    LuauVM = true,
    BasicInstanceTree = true,
    Workspace = true,
    ReplicatedStorage = true,
    PlayersContainer = true,
    RunServiceIdentity = true,
    Rendering = false,
    Physics = false,
    Networking = false,
    RobloxAuthentication = false,
    RobloxEngine = false,
}
print("[DARKZ] offline Luau compatibility layer initialized")
