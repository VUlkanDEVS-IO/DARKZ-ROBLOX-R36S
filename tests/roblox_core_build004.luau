print("DARKZ Build 004 core parity tests")

local Workspace = game:GetService("Workspace")
local ServerScriptService = game:GetService("ServerScriptService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

-- Instance inheritance and the expanded class/property surface.
assert(Workspace:IsA("WorldRoot"))
assert(Workspace:IsA("Model") and Workspace:IsA("PVInstance") and Workspace:IsA("Object"))
assert(game:IsA("DataModel") and game:IsA("Instance") and game:IsA("Object"))
local wedge = Instance.new("WedgePart")
assert(wedge:IsA("BasePart") and wedge:IsA("PVInstance"))
wedge.Position = Vector3.new(4, 5, 6)
assert(wedge.Position == Vector3.new(4, 5, 6))
assert(wedge.CFrame.Position == wedge.Position)
local frameChanges, positionChanges = 0, 0
wedge:GetPropertyChangedSignal("CFrame"):Connect(function() frameChanges += 1 end)
wedge:GetPropertyChangedSignal("Position"):Connect(function() positionChanges += 1 end)
wedge.CFrame = CFrame.new(10, 20, 30)
assert(wedge.Position == Vector3.new(10, 20, 30))
assert(frameChanges == 1 and positionChanges == 1)
local textBox = Instance.new("TextBox")
textBox.Text = "DARKZ"
textBox.PlaceholderText = "Type here"
assert(textBox:IsA("GuiObject") and textBox.Text == "DARKZ")
local image = Instance.new("ImageLabel")
image.Image = "rbxassetid://0"
assert(image:IsA("GuiObject"))
local sound = Instance.new("Sound")
sound.SoundId = "rbxassetid://0"
sound.Volume = 0.75
sound.Looped = true
assert(sound.Volume == 0.75 and sound.Looped)
local intValue = Instance.new("IntValue")
intValue.Value = 128
assert(intValue:IsA("ValueBase") and intValue.Value == 128)
assert(game:GetService("ServerScriptService") == ServerScriptService)

-- Parent change is a tree transaction. Shared ancestors remain descendants and
-- must not receive false DescendantRemoving/DescendantAdded notifications.
local oldParent = Instance.new("Folder")
oldParent.Name = "OldParent"
oldParent.Parent = Workspace
local newParent = Instance.new("Folder")
newParent.Name = "NewParent"
newParent.Parent = Workspace
local moving = Instance.new("Folder")
moving.Name = "Moving"
local leaf = Instance.new("Part")
leaf.Name = "Leaf"
leaf.Parent = moving
moving.Parent = oldParent

local sequence = {}
oldParent.DescendantRemoving:Connect(function(descendant)
    assert(descendant:IsDescendantOf(oldParent), "DescendantRemoving must run before the ancestry changes")
    table.insert(sequence, "removing:" .. descendant.Name)
end)
oldParent.ChildRemoved:Connect(function(child)
    assert(child == moving and child.Parent == newParent, "ChildRemoved observes the committed new parent")
    table.insert(sequence, "child-removed")
end)
moving.AncestryChanged:Connect(function(changed, parent)
    assert(changed == moving and parent == newParent)
    table.insert(sequence, "ancestry-root")
end)
leaf.AncestryChanged:Connect(function(changed, parent)
    assert(changed == moving and parent == newParent)
    table.insert(sequence, "ancestry-leaf")
end)
local parentSignalCount, changedCount = 0, 0
moving:GetPropertyChangedSignal("Parent"):Connect(function() parentSignalCount += 1 end)
moving.Changed:Connect(function(property)
    if property == "Parent" then changedCount += 1 end
end)
newParent.ChildAdded:Connect(function(child)
    assert(child == moving and child.Parent == newParent)
    table.insert(sequence, "child-added")
end)
newParent.DescendantAdded:Connect(function(descendant)
    table.insert(sequence, "added:" .. descendant.Name)
end)
local sharedRemoved, sharedAdded = 0, 0
Workspace.DescendantRemoving:Connect(function() sharedRemoved += 1 end)
Workspace.DescendantAdded:Connect(function() sharedAdded += 1 end)

moving.Parent = newParent
local expected = {
    "removing:Moving", "removing:Leaf", "child-removed",
    "ancestry-root", "ancestry-leaf", "child-added",
    "added:Moving", "added:Leaf",
}
assert(#sequence == #expected, "unexpected parent event count: " .. #sequence)
for index, eventName in ipairs(expected) do
    assert(sequence[index] == eventName, "event order mismatch at " .. index .. ": " .. tostring(sequence[index]))
end
assert(parentSignalCount == 1 and changedCount == 1)
assert(sharedRemoved == 0 and sharedAdded == 0, "shared ancestors must not receive descendant enter/leave events")

-- RBXScriptSignal behavior: Once disconnects before calling, Disconnect takes
-- effect inside a firing snapshot, and Wait resumes with all event arguments.
local event = Instance.new("BindableEvent")
local onceCount, onceValue = 0, nil
local onceConnection = event.Event:Once(function(value)
    onceCount += 1
    onceValue = value
end)
assert(onceConnection.Connected)
event:Fire("first")
assert(not onceConnection.Connected)
event:Fire("second")
assert(onceCount == 1 and onceValue == "first")

local mutationEvent = Instance.new("BindableEvent")
local secondCount = 0
local secondConnection
mutationEvent.Event:Connect(function()
    secondConnection:Disconnect()
end)
secondConnection = mutationEvent.Event:Connect(function() secondCount += 1 end)
mutationEvent:Fire()
assert(secondCount == 0, "disconnected listeners in a firing snapshot must be skipped")

local waitEvent = Instance.new("BindableEvent")
local waitValues
task.spawn(function()
    local first, second = waitEvent.Event:Wait()
    waitValues = {first, second}
end)
DARKZ_STEP(0)
assert(waitValues == nil and DARKZ_PENDING_TASKS() == 0, "Signal:Wait must suspend without being polled")
waitEvent:Fire("wake", 42)
assert(waitValues == nil)
DARKZ_STEP(0)
assert(waitValues[1] == "wake" and waitValues[2] == 42)

local elapsed
task.spawn(function() elapsed = task.wait(0.25) end)
DARKZ_STEP(0)
assert(elapsed == nil)
DARKZ_STEP(0.25)
assert(math.abs(elapsed - 0.25) < 1e-6, "task.wait returns its elapsed time")

-- Script execution starts on eligible parenting, stops on disable/destroy, and
-- restarts when re-enabled. Unparenting a started Script does not kill its thread.
local autoScript = Instance.new("Script")
autoScript.Name = "LifecycleScript"
autoScript.Source = [[
    local target = script.Parent
    target:SetAttribute("Starts", (target:GetAttribute("Starts") or 0) + 1)
    task.wait(0.5)
    target:SetAttribute("Finishes", (target:GetAttribute("Finishes") or 0) + 1)
]]
autoScript.Parent = ServerScriptService
DARKZ_STEP(0)
assert(ServerScriptService:GetAttribute("Starts") == 1)
autoScript.Disabled = true
DARKZ_STEP(1)
assert(ServerScriptService:GetAttribute("Finishes") == nil, "disabled script coroutine must be cancelled")
autoScript.Disabled = false
DARKZ_STEP(0)
assert(ServerScriptService:GetAttribute("Starts") == 2, "re-enabling starts a fresh execution")
DARKZ_STEP(0.5)
assert(ServerScriptService:GetAttribute("Finishes") == 1)
autoScript:Destroy()

local detachedScript = Instance.new("Script")
detachedScript.Source = [[
    local target = script.Parent
    task.wait(0.25)
    target:SetAttribute("DetachedScriptFinished", true)
]]
detachedScript.Parent = ServerScriptService
DARKZ_STEP(0)
detachedScript.Parent = nil
DARKZ_STEP(0.25)
assert(ServerScriptService:GetAttribute("DetachedScriptFinished") == true)

local destroyContainer = Instance.new("Folder")
destroyContainer.Parent = ServerScriptService
local childScript = Instance.new("Script")
childScript.Source = [[
    local target = script.Parent
    target:SetAttribute("ChildStarted", true)
    task.wait(5)
    target:SetAttribute("ChildFinished", true)
]]
childScript.Parent = destroyContainer
DARKZ_STEP(0)
assert(destroyContainer:GetAttribute("ChildStarted") == true)
destroyContainer:Destroy()
DARKZ_STEP(5)
assert(destroyContainer:GetAttribute("ChildFinished") == nil, "destroying an ancestor cancels descendant script threads")

local clientScript = Instance.new("LocalScript")
clientScript.Source = "script.Parent:SetAttribute('LocalRan', true)"
clientScript.Parent = ServerScriptService
DARKZ_STEP(0)
assert(ServerScriptService:GetAttribute("LocalRan") == nil, "LocalScripts do not execute in the server-only host")

-- ModuleScript environments have their own 'script', cache one successful
-- result, clear the loading guard after errors and detect cyclic requires.
local modulesFolder = Instance.new("Folder")
modulesFolder.Parent = ReplicatedStorage
local cachedModule = Instance.new("ModuleScript")
cachedModule.Name = "Cached"
cachedModule.Source = [[
    local target = script.Parent
    target:SetAttribute("ModuleLoads", (target:GetAttribute("ModuleLoads") or 0) + 1)
    return { ModuleName = script.Name }
]]
cachedModule.Parent = modulesFolder
local firstResult = require(cachedModule)
local secondResult = require(cachedModule)
assert(firstResult == secondResult and firstResult.ModuleName == "Cached")
assert(modulesFolder:GetAttribute("ModuleLoads") == 1, "ModuleScript must execute once per cache entry")
DARKZ_CLEAR_MODULE_CACHE(cachedModule)
local thirdResult = require(cachedModule)
assert(thirdResult ~= firstResult and modulesFolder:GetAttribute("ModuleLoads") == 2)

local failingModule = Instance.new("ModuleScript")
failingModule.Source = "error('expected module error')"
failingModule.Parent = modulesFolder
assert(not pcall(require, failingModule))
failingModule.Source = "return 42"
assert(require(failingModule) == 42, "failed module load must clear the in-progress guard")

local cycleA = Instance.new("ModuleScript")
local cycleB = Instance.new("ModuleScript")
cycleA.Name = "CycleA"
cycleB.Name = "CycleB"
cycleA.Source = "return require(script.Parent.CycleB)"
cycleB.Source = "return require(script.Parent.CycleA)"
cycleA.Parent = modulesFolder
cycleB.Parent = modulesFolder
local cycleOk, cycleError = pcall(require, cycleA)
assert(not cycleOk and tostring(cycleError):find("cyclic ModuleScript dependency"), "cyclic modules must fail clearly")

-- DataModel shutdown callbacks execute in reverse registration order.
local shutdownOrder = {}
game:BindToClose(function() table.insert(shutdownOrder, "first") end)
game:BindToClose(function() table.insert(shutdownOrder, "second") end)
DARKZ_SHUTDOWN()
assert(shutdownOrder[1] == "second" and shutdownOrder[2] == "first")

modulesFolder:Destroy()
oldParent:Destroy()
newParent:Destroy()
wedge:Destroy()
textBox:Destroy()
image:Destroy()
sound:Destroy()
intValue:Destroy()
event:Destroy()
mutationEvent:Destroy()
waitEvent:Destroy()
print("PASS: ancestry propagation, parenting order, RBXScriptSignal and script/module lifecycles")
