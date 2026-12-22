-- DARKZ Runtime: offline Luau compatibility foundation.
-- Deliberately not the proprietary Roblox engine.
local Signal = {}
Signal.__index = Signal
function Signal.new()
    return setmetatable({_connections = {}}, Signal)
end
function Signal:Connect(callback)
    assert(type(callback) == "function", "Connect expects a function")
    local connection = {Connected = true, _signal = self, _callback = callback}
    function connection:Disconnect()
        if not self.Connected then return end
        self.Connected = false
        for i = #self._signal._connections, 1, -1 do
            if self._signal._connections[i] == self then table.remove(self._signal._connections, i); break end
        end
    end
    table.insert(self._connections, connection)
    return connection
end
function Signal:Once(callback)
    local connection
    connection = self:Connect(function(...)
        connection:Disconnect()
        callback(...)
    end)
    return connection
end
function Signal:Fire(...)
    local snapshot = {}
    for i, connection in ipairs(self._connections) do snapshot[i] = connection end
    for _, connection in ipairs(snapshot) do
        if connection.Connected then
            local ok, err = pcall(connection._callback, ...)
            if not ok then warn("[DARKZ] signal callback failed: " .. tostring(err)) end
        end
    end
end
function Signal:Wait()
    local thread = coroutine.running()
    assert(thread, "Signal:Wait must run in a coroutine")
    local connection
    connection = self:Connect(function(...)
        connection:Disconnect()
        task.defer(function(...) coroutine.resume(thread, ...) end, ...)
    end)
    return coroutine.yield()
end

local classParents = {
    DataModel = "Instance", Workspace = "Model", Model = "PVInstance",
    Part = "BasePart", MeshPart = "BasePart", BasePart = "PVInstance",
    PVInstance = "Instance", Folder = "Instance", Camera = "Instance",
    Player = "Instance", Players = "Instance", ReplicatedStorage = "Instance",
    RemoteEvent = "Instance", BindableEvent = "Instance", Humanoid = "Instance",
}
local function isA(className, expected)
    if expected == "Instance" then return true end
    local current = className
    while current do
        if current == expected then return true end
        current = classParents[current]
    end
    return false
end

local objectMethods = {}
local function makeObject(className, name)
    local object = {
        ClassName = className, Name = name or className, _parent = nil,
        _children = {}, _attributes = {}, _destroyed = false,
        ChildAdded = Signal.new(), ChildRemoved = Signal.new(),
        AncestryChanged = Signal.new(), Changed = Signal.new(),
        _propertySignals = {},
    }
    function objectMethods:IsA(expected) return isA(self.ClassName, expected) end
    function objectMethods:GetChildren()
        local result = {}
        for i, child in ipairs(self._children) do result[i] = child end
        return result
    end
    function objectMethods:GetDescendants()
        local result = {}
        local function visit(parent)
            for _, child in ipairs(parent._children) do
                table.insert(result, child)
                visit(child)
            end
        end
        visit(self)
        return result
    end
    function objectMethods:FindFirstChild(name, recursive)
        for _, child in ipairs(self._children) do
            if child.Name == name then return child end
        end
        if recursive then
            for _, child in ipairs(self._children) do
                local found = child:FindFirstChild(name, true)
                if found then return found end
            end
        end
        return nil
    end
    function objectMethods:FindFirstChildOfClass(className)
        for _, child in ipairs(self._children) do
            if child.ClassName == className then return child end
        end
        return nil
    end
    function objectMethods:IsDescendantOf(ancestor)
        local current = self.Parent
        while current do
            if current == ancestor then return true end
            current = current.Parent
        end
        return false
    end
    function objectMethods:GetAttribute(name) return self._attributes[name] end
    function objectMethods:SetAttribute(name, value)
        assert(type(name) == "string", "attribute name must be a string")
        if value ~= nil then
            local t = type(value)
            assert(t == "string" or t == "number" or t == "boolean", "unsupported attribute value")
        end
        self._attributes[name] = value
        self.AttributeChanged:Fire(name)
    end
    function objectMethods:GetAttributes()
        local result = {}
        for key, value in pairs(self._attributes) do result[key] = value end
        return result
    end
    function objectMethods:GetPropertyChangedSignal(property)
        if not self._propertySignals[property] then self._propertySignals[property] = Signal.new() end
        return self._propertySignals[property]
    end
    function objectMethods:ClearAllChildren()
        local children = self:GetChildren()
        for _, child in ipairs(children) do child:Destroy() end
    end
    function objectMethods:Destroy()
        if self._destroyed then return end
        self:ClearAllChildren()
        self.Parent = nil
        self._destroyed = true
    end
    function objectMethods:Clone()
        local clone = makeObject(self.ClassName, self.Name)
        for key, value in pairs(self._attributes) do clone._attributes[key] = value end
        for key, value in pairs(self) do
            if key ~= "_children" and key ~= "_parent" and key ~= "_attributes"
                and key ~= "_propertySignals" and key ~= "_destroyed"
                and key ~= "ChildAdded" and key ~= "ChildRemoved"
                and key ~= "AncestryChanged" and key ~= "Changed"
                and key ~= "AttributeChanged" then
                if type(value) ~= "table" then clone[key] = value end
            end
        end
        for _, child in ipairs(self._children) do child:Clone().Parent = clone end
        return clone
    end
    object.AttributeChanged = Signal.new()
    return setmetatable(object, {
        __index = function(self, key)
            if key == "Parent" then return rawget(self, "_parent") end
            local method = objectMethods[key]
            if method then return method end
            return rawget(self, key)
        end,
        __newindex = function(self, key, value)
            if key ~= "Parent" then
                rawset(self, key, value)
                local signal = self._propertySignals and self._propertySignals[key]
                if signal then signal:Fire() end
                if self.Changed then self.Changed:Fire(key) end
                return
            end
            local old = rawget(self, "_parent")
            if old == value then return end
            if value ~= nil then
                assert(type(value) == "table" and value._children, "Parent must be an Instance")
                assert(value ~= self and not value:IsDescendantOf(self), "Parent assignment would create a cycle")
            end
            if old then
                for i = #old._children, 1, -1 do
                    if old._children[i] == self then table.remove(old._children, i); break end
                end
                old.ChildRemoved:Fire(self)
            end
            rawset(self, "_parent", value)
            if value then
                table.insert(value._children, self)
                value.ChildAdded:Fire(self)
            end
            self.AncestryChanged:Fire(self, value)
            if self._propertySignals.Parent then self._propertySignals.Parent:Fire() end
            self.Changed:Fire("Parent")
        end,
    })
end

Vector2 = {}
function Vector2.new(x, y) return {X=x or 0, Y=y or 0, Magnitude=math.sqrt((x or 0)^2+(y or 0)^2)} end
Vector3 = {}
function Vector3.new(x, y, z)
    local v = {X=x or 0, Y=y or 0, Z=z or 0}
    v.Magnitude = math.sqrt(v.X*v.X + v.Y*v.Y + v.Z*v.Z)
    return setmetatable(v, {__add=function(a,b) return Vector3.new(a.X+b.X,a.Y+b.Y,a.Z+b.Z) end,
        __sub=function(a,b) return Vector3.new(a.X-b.X,a.Y-b.Y,a.Z-b.Z) end,
        __mul=function(a,b) if type(a)=="number" then return Vector3.new(a*b.X,a*b.Y,a.Z*b) end return Vector3.new(a.X*b,a.Y*b,a.Z*b) end})
end
Color3 = {}
function Color3.new(r,g,b) return {R=r or 0,G=g or 0,B=b or 0} end
function Color3.fromRGB(r,g,b) return Color3.new((r or 0)/255,(g or 0)/255,(b or 0)/255) end
UDim2 = {}
function UDim2.new(xs,xo,ys,yo) return {X={Scale=xs or 0,Offset=xo or 0},Y={Scale=ys or 0,Offset=yo or 0}} end
CFrame = {}
function CFrame.new(x,y,z) return {Position=Vector3.new(x,y,z),X=Vector3.new(1,0,0),Y=Vector3.new(0,1,0),Z=Vector3.new(0,0,1)} end

local scheduler = {now=0, _queue={}, _nextId=0}
local function enqueue(thread, wakeAt, args)
    scheduler._nextId += 1
    table.insert(scheduler._queue, {thread=thread, wakeAt=wakeAt, args=args or table.pack(), id=scheduler._nextId})
end
task = {}
function task.spawn(callback, ...)
    local thread = coroutine.create(callback)
    enqueue(thread, scheduler.now, table.pack(...))
    return thread
end
function task.defer(callback, ...)
    return task.spawn(callback, ...)
end
function task.delay(seconds, callback, ...)
    assert(type(seconds)=="number" and seconds>=0, "delay must be non-negative")
    local thread = coroutine.create(callback)
    enqueue(thread, scheduler.now + seconds, table.pack(...))
    return thread
end
function task.wait(seconds)
    local thread = coroutine.running()
    assert(thread, "task.wait must run in a coroutine")
    return coroutine.yield({__darkz_wait=true, seconds=seconds or 0})
end
function DARKZ_STEP(dt)
    assert(type(dt)=="number" and dt>=0, "dt must be non-negative")
    scheduler.now += dt
    table.sort(scheduler._queue, function(a,b) if a.wakeAt==b.wakeAt then return a.id<b.id end return a.wakeAt<b.wakeAt end)
    local ready, pending = {}, {}
    for _, item in ipairs(scheduler._queue) do
        if item.wakeAt <= scheduler.now then table.insert(ready,item) else table.insert(pending,item) end
    end
    scheduler._queue = pending
    local resumed = 0
    for _, item in ipairs(ready) do
        if coroutine.status(item.thread) ~= "dead" then
            local result = table.pack(coroutine.resume(item.thread, table.unpack(item.args,1,item.args.n)))
            if not result[1] then warn("[DARKZ] task failed: "..tostring(result[2]))
            elseif coroutine.status(item.thread) ~= "dead" then
                local yielded = result[2]
                local delay = type(yielded)=="table" and yielded.__darkz_wait and yielded.seconds or 0
                enqueue(item.thread, scheduler.now + delay, table.pack())
            end
            resumed += 1
        end
    end
    return resumed
end
function DARKZ_PENDING_TASKS() return #scheduler._queue end

local workspaceRoot = makeObject("Workspace", "Workspace")
local replicatedStorage = makeObject("ReplicatedStorage", "ReplicatedStorage")
local players = makeObject("Players", "Players")
local runService = {ClassName="RunService", Name="RunService", IsClient=function() return false end,
    IsServer=function() return false end, IsStudio=function() return false end, Heartbeat=Signal.new(), RenderStepped=Signal.new()}
local services = {Workspace=workspaceRoot, ReplicatedStorage=replicatedStorage, Players=players, RunService=runService}
game = makeObject("DataModel", "Game")
function game:GetService(name)
    local service = services[name]
    assert(service, "[DARKZ] unsupported service: "..tostring(name))
    return service
end
function game:FindService(name) return services[name] end
function game:GetDescendants() return {} end
workspace = workspaceRoot
Instance = {new=function(className)
    assert(type(className)=="string" and #className>0, "Instance.new expects a class name")
    return makeObject(className)
end}
Vector2, Vector3, Color3, UDim2, CFrame = Vector2, Vector3, Color3, UDim2, CFrame

DARKZ_CAPABILITIES = {
    LuauVM=true, BasicInstanceTree=true, Attributes=true, Signals=true,
    DeterministicTaskScheduler=true, BasicDatatypes=true,
    Rendering=false, Physics=false, Networking=false, RobloxAuthentication=false, RobloxEngine=false,
}
print("[DARKZ] Runtime initialized: Luau + Instance + Signals + Scheduler + Datatypes")
