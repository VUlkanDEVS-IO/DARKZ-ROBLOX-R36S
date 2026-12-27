print("DARKZ Build 004 core parity tests")

for _, capability in ipairs({
    "AncestryChangedPropagation", "DescendantEvents", "ParentEventOrdering",
    "SharedAncestorFiltering", "SignalConnect", "SignalDisconnect", "SignalOnce",
    "SignalWait", "SignalWaitCancellation", "ScriptLifecycle", "ModuleScriptCache",
    "ScriptEnvironmentIsolation", "InstanceTags", "CollectionServiceTagSubset",
    "FindFirstDescendant", "WaitForChild", "WaitForChildCancellationCleanup", "CloneArchivableSemantics",
    "ParentLockAfterDestroy", "InstanceNewParent", "ConstraintPropertyModel",
    "ProximityPromptPropertyModel", "ClickDetectorPropertyModel",
    "GuiLayoutPropertyModel", "ScrollingFramePropertyModel", "LightingPropertyModel"
}) do
    assert(DARKZ_CAPABILITIES[capability] == true, "missing tested capability flag: " .. capability)
end
assert(DARKZ_CAPABILITIES.Rendering == false and DARKZ_CAPABILITIES.Physics == false)
assert(DARKZ_CAPABILITIES.Networking == false and DARKZ_CAPABILITIES.LocalScriptClientExecution == false)

local Workspace = game:GetService("Workspace")
local ServerScriptService = game:GetService("ServerScriptService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

-- Instance inheritance and the expanded class/property surface.
assert(Workspace:IsA("WorldRoot"))
assert(Workspace:IsA("Model") and Workspace:IsA("PVInstance") and Workspace:IsA("Object"))
assert(game:IsA("DataModel") and game:IsA("Instance") and game:IsA("Object"))
local tagged = Instance.new("Folder", Workspace)
tagged:AddTag("DARKZ_TEST")
tagged:AddTag("SECOND_TAG")
assert(tagged:HasTag("DARKZ_TEST"))
assert(table.concat(tagged:GetTags(),",") == "DARKZ_TEST,SECOND_TAG")
local taggedClone = tagged:Clone()
assert(taggedClone:HasTag("DARKZ_TEST"), "Clone preserves instance tags")
tagged:RemoveTag("DARKZ_TEST")
assert(not tagged:HasTag("DARKZ_TEST"))
local CollectionService = game:GetService("CollectionService")
local tagAddedCount, tagRemovedCount = 0, 0
CollectionService:GetInstanceAddedSignal("COLLECTION_SERVICE_TEST"):Connect(function(instance)
    assert(instance == tagged)
    tagAddedCount += 1
end)
CollectionService:GetInstanceRemovedSignal("COLLECTION_SERVICE_TEST"):Connect(function(instance)
    assert(instance == tagged)
    tagRemovedCount += 1
end)
CollectionService:AddTag(tagged, "COLLECTION_SERVICE_TEST")
assert(CollectionService:HasTag(tagged, "COLLECTION_SERVICE_TEST"))
local taggedInstances = CollectionService:GetTagged("COLLECTION_SERVICE_TEST")
assert(#taggedInstances == 1 and taggedInstances[1] == tagged)
CollectionService:RemoveTag(tagged, "COLLECTION_SERVICE_TEST")
assert(tagAddedCount == 0 and tagRemovedCount == 0,"CollectionService signals are deferred")
DARKZ_STEP(0)
assert(tagAddedCount == 1 and tagRemovedCount == 1)
local nestedTagged = Instance.new("Folder", tagged)
nestedTagged.Name = "NestedTagged"
assert(tagged:FindFirstDescendant("NestedTagged") == nestedTagged)
assert(tagged:FindFirstDescendant("Missing") == nil)
local nonArchivable = Instance.new("Folder")
nonArchivable.Archivable = false
assert(nonArchivable:Clone() == nil, "Clone returns nil for a non-Archivable root")
nonArchivable:Destroy()
local lockTest = Instance.new("Part")
lockTest:Destroy()
assert(not pcall(function() lockTest.Parent = nil end), "Destroy locks Parent even when setting nil")
assert(not pcall(function() lockTest.Parent = Workspace end))
local wedge = Instance.new("WedgePart")
assert(wedge:IsA("BasePart") and wedge:IsA("PVInstance"))
local attachmentA = Instance.new("Attachment")
local attachmentB = Instance.new("Attachment")
local hinge = Instance.new("HingeConstraint")
assert(hinge:IsA("Constraint") and hinge:IsA("Instance"))
hinge.Attachment0 = attachmentA
hinge.Attachment1 = attachmentB
hinge.ActuatorType = Enum.ActuatorType.Servo
hinge.LimitsEnabled = true
hinge.LowerAngle = -30
hinge.UpperAngle = 30
assert(hinge.Attachment0 == attachmentA and hinge.ActuatorType == Enum.ActuatorType.Servo)
assert(not pcall(function() hinge.Attachment0 = Workspace end), "Constraint attachments require Attachment instances")
local weld = Instance.new("WeldConstraint")
weld.Part0 = wedge
weld.Part1 = Instance.new("Part")
assert(not pcall(function() weld.Part0 = attachmentA end), "WeldConstraint.Part0 requires a BasePart")
local prompt = Instance.new("ProximityPrompt")
prompt.ActionText = "Open"
prompt.ObjectText = "Door"
prompt.KeyboardKeyCode = Enum.KeyCode.E
prompt.HoldDuration = 0.3
assert(prompt.Style == Enum.ProximityPromptStyle.Default and prompt.KeyboardKeyCode == Enum.KeyCode.E)
local clickDetector = Instance.new("ClickDetector")
clickDetector.MaxActivationDistance = 48
assert(clickDetector.MaxActivationDistance == 48)
local gridLayout = Instance.new("UIGridLayout")
gridLayout.CellSize = UDim2.fromOffset(64,64)
gridLayout.FillDirection = Enum.FillDirection.Horizontal
gridLayout.SortOrder = Enum.SortOrder.LayoutOrder
assert(gridLayout.CellSize.X.Offset == 64)
local scrollFrame = Instance.new("ScrollingFrame")
scrollFrame.CanvasSize = UDim2.fromOffset(320,640)
scrollFrame.AutomaticCanvasSize = Enum.AutomaticCanvasSize.Y
assert(scrollFrame.CanvasSize.Y.Offset == 640)
local lighting = game:GetService("Lighting")
lighting.Brightness = 2
lighting.ClockTime = 18.5
assert(lighting.Brightness == 2 and lighting.ClockTime == 18.5)
wedge.Position = Vector3.new(4, 5, 6)
assert(wedge.Position == Vector3.new(4, 5, 6))
local model = Instance.new("Model")
model.PrimaryPart = wedge
assert(model.PrimaryPart == wedge)
assert(not pcall(function() model.PrimaryPart = Workspace end), "Model.PrimaryPart requires a BasePart")
local camera = Instance.new("Camera")
Workspace.CurrentCamera = camera
assert(Workspace.CurrentCamera == camera)
assert(not pcall(function() Workspace.CurrentCamera = model end), "Workspace.CurrentCamera requires a Camera")
assert(wedge.CFrame.Position == wedge.Position)
local frameChanges, positionChanges = 0, 0
wedge:GetPropertyChangedSignal("CFrame"):Connect(function() frameChanges += 1 end)
wedge:GetPropertyChangedSignal("Position"):Connect(function() positionChanges += 1 end)
wedge.CFrame = CFrame.new(10, 20, 30)
assert(wedge.Position == Vector3.new(10, 20, 30))
assert(frameChanges == 0 and positionChanges == 0,"property notifications are deferred")
DARKZ_STEP(0)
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
assert(not pcall(function() intValue.Value = 1.5 end), "IntValue must reject fractional values")
local boolValue = Instance.new("BoolValue")
boolValue.Value = true
assert(not pcall(function() boolValue.Value = "true" end))
local objectValue = Instance.new("ObjectValue")
objectValue.Value = wedge
assert(objectValue.Value == wedge)
assert(not pcall(function() objectValue.Value = "not an Instance" end))
assert(game:GetService("ServerScriptService") == ServerScriptService)
local loadedCount = 0
game.Loaded:Once(function() loadedCount += 1 end)
game.Loaded:Fire()
game.Loaded:Fire()
assert(loadedCount == 0,"Once callbacks are deferred")
DARKZ_STEP(0)
assert(loadedCount == 1)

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
    assert(descendant:IsDescendantOf(newParent) and not descendant:IsDescendantOf(oldParent),
        "deferred DescendantRemoving observes the committed ancestry")
    table.insert(sequence, "removing:" .. descendant.Name)
end)
oldParent.ChildRemoved:Connect(function(child)
    assert(child == moving and child.Parent == newParent, "ChildRemoved observes the committed new parent")
    table.insert(sequence, "child-removed")
end)
local rootAncestryConnectionData, leafAncestryConnectionData
local rootAncestryConnection = moving.AncestryChanged:Connect(function(changed, parent)
    table.insert(sequence, "ancestry-root")
    rootAncestryConnectionData = {changed, parent}
end)
local leafAncestryConnection = leaf.AncestryChanged:Connect(function(changed, parent)
    table.insert(sequence, "ancestry-leaf")
    leafAncestryConnectionData = {changed, parent}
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
assert(#sequence==0,"parent notifications are deferred")
DARKZ_STEP(0)
local expected = {
    "removing:Moving", "removing:Leaf", "child-removed",
    "child-added", "ancestry-leaf", "ancestry-root",
    "added:Moving", "added:Leaf",
}
assert(#sequence == #expected, "unexpected parent event count: " .. #sequence)
for index, eventName in ipairs(expected) do
    assert(sequence[index] == eventName, "event order mismatch at " .. index .. ": " .. tostring(sequence[index]))
end
assert(parentSignalCount == 1 and changedCount == 1)
assert(rootAncestryConnectionData[1] == moving and rootAncestryConnectionData[2] == newParent)
assert(leafAncestryConnectionData[1] == moving and leafAncestryConnectionData[2] == newParent)
assert(sharedRemoved == 0 and sharedAdded == 0, "shared ancestors must not receive descendant enter/leave events")
rootAncestryConnection:Disconnect()
leafAncestryConnection:Disconnect()

-- WaitForChild returns an existing child, suspends until a new child arrives,
-- and supports a timeout without leaving a stale ChildAdded connection.
local waitRoot = Instance.new("Folder", Workspace)
local childResult
task.spawn(function() childResult = waitRoot:WaitForChild("Arrived", 0.5) end)
DARKZ_STEP(0)
assert(childResult == nil)
local arrived = Instance.new("Part")
arrived.Name = "Arrived"
arrived.Parent = waitRoot
DARKZ_STEP(0)
assert(childResult == arrived)
local timeoutResult = "pending"
task.spawn(function() timeoutResult = waitRoot:WaitForChild("NeverArrives", 0.25) end)
DARKZ_STEP(0)
assert(timeoutResult == "pending")
DARKZ_STEP(0.25)
assert(timeoutResult == nil)
local cancelledWaitForChildResult = "pending"
local waitForChildThread = task.spawn(function()
    cancelledWaitForChildResult = waitRoot:WaitForChild("CancelledWait", 10)
end)
DARKZ_STEP(0)
assert(#waitRoot.ChildAdded._connections == 1 and DARKZ_PENDING_TASKS() == 1)
task.cancel(waitForChildThread)
assert(#waitRoot.ChildAdded._connections == 0 and DARKZ_PENDING_TASKS() == 0,
    "cancelling timed WaitForChild disconnects ChildAdded and cancels its timer")
local lateChild = Instance.new("Folder")
lateChild.Name = "CancelledWait"
lateChild.Parent = waitRoot
DARKZ_STEP(10)
assert(cancelledWaitForChildResult == "pending", "cancelled WaitForChild must not resume later")
local noTimeoutResult
task.spawn(function() noTimeoutResult = waitRoot:WaitForChild("NoTimeout") end)
DARKZ_STEP(0)
local noTimeoutChild = Instance.new("Folder")
noTimeoutChild.Name = "NoTimeout"
noTimeoutChild.Parent = waitRoot
DARKZ_STEP(0)
assert(noTimeoutResult == noTimeoutChild)
waitRoot:Destroy()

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
assert(onceConnection.Connected,"Once disconnects when its deferred callback runs")
event:Fire("second")
DARKZ_STEP(0)
assert(not onceConnection.Connected)
assert(onceCount == 1 and onceValue == "first")

local mutationEvent = Instance.new("BindableEvent")
local secondCount = 0
local secondConnection
secondConnection = mutationEvent.Event:Connect(function() secondCount += 1 end)
mutationEvent.Event:Connect(function()
    secondConnection:Disconnect()
end)
mutationEvent:Fire()
assert(secondCount == 0)
DARKZ_STEP(0)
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
local cancelledWaitResumed = false
local cancelledWaitThread = task.spawn(function()
    waitEvent.Event:Wait()
    cancelledWaitResumed = true
end)
DARKZ_STEP(0)
assert(#waitEvent.Event._connections == 1)
task.cancel(cancelledWaitThread)
assert(#waitEvent.Event._connections == 0, "cancelling a Signal:Wait coroutine disconnects its listener")
waitEvent:Fire("must-not-resume")
DARKZ_STEP(0)
assert(not cancelledWaitResumed, "cancelled signal waiter must not resume")

local elapsed
task.spawn(function() elapsed = task.wait(0.25) end)
DARKZ_STEP(0)
assert(elapsed == nil)
DARKZ_STEP(0.4)
assert(math.abs(elapsed - 0.4) < 1e-6, "task.wait returns actual elapsed time, including scheduler overshoot")

-- Script execution starts on eligible parenting, stops on disable/destroy, and
-- restarts when re-enabled. Unparenting a started Script does not kill its thread.
local scheduledThreadResult
local coroutineTask = coroutine.create(function(first,second) scheduledThreadResult={first,second} end)
task.spawn(coroutineTask,"spawned",17)
DARKZ_STEP(0)
assert(scheduledThreadResult[1]=="spawned" and scheduledThreadResult[2]==17)
local delayedThreadResult
local delayedCoroutine = coroutine.create(function(value) delayedThreadResult=value end)
task.delay(0.2,delayedCoroutine,"delayed")
DARKZ_STEP(0.2)
assert(delayedThreadResult=="delayed","task.delay accepts an existing coroutine")
local currentCancelRejected
task.spawn(function()
    currentCancelRejected=not pcall(task.cancel,coroutine.running())
end)
DARKZ_STEP(0)
assert(currentCancelRejected,"task.cancel rejects a currently executing coroutine")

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

local selfDisablingScript = Instance.new("Script")
selfDisablingScript.Source = [[
    local target = script.Parent
    target:SetAttribute("SelfDisableStarted", true)
    script.Enabled = false
    task.wait(0.1)
    target:SetAttribute("SelfDisableAfterYield", true)
]]
selfDisablingScript.Parent = ServerScriptService
DARKZ_STEP(0)
assert(ServerScriptService:GetAttribute("SelfDisableStarted") == true)
DARKZ_STEP(1)
assert(ServerScriptService:GetAttribute("SelfDisableAfterYield") == nil,
    "a running script may finish its current slice, but is not resumed after disabling itself")
selfDisablingScript:Destroy()

local ineligibleScript = Instance.new("Script")
ineligibleScript.Source = [[
    local target = script.Parent
    target:SetAttribute("MovedScriptStarted", true)
    task.wait(0.25)
    target:SetAttribute("MovedScriptFinished", true)
]]
ineligibleScript.Parent = ServerScriptService
DARKZ_STEP(0)
assert(ServerScriptService:GetAttribute("MovedScriptStarted") == true)
ineligibleScript.Parent = ReplicatedStorage
DARKZ_STEP(1)
assert(ServerScriptService:GetAttribute("MovedScriptFinished") == nil,
    "Legacy Script stops when moved out of an executable container")
ineligibleScript:Destroy()

local contextSwitchScript = Instance.new("Script")
contextSwitchScript.RunContext = Enum.RunContext.Server
contextSwitchScript.Source = [[
    local target = script.Parent
    target:SetAttribute("ContextStarts", (target:GetAttribute("ContextStarts") or 0) + 1)
    task.wait(0.25)
    target:SetAttribute("ContextFinishes", (target:GetAttribute("ContextFinishes") or 0) + 1)
]]
contextSwitchScript.Parent = ReplicatedStorage
DARKZ_STEP(0)
assert(ReplicatedStorage:GetAttribute("ContextStarts") == 1)
contextSwitchScript.RunContext = Enum.RunContext.Client
DARKZ_STEP(1)
assert(ReplicatedStorage:GetAttribute("ContextFinishes") == nil,
    "changing RunContext stops the old execution context")
contextSwitchScript.RunContext = Enum.RunContext.Server
DARKZ_STEP(0)
assert(ReplicatedStorage:GetAttribute("ContextStarts") == 2,
    "changing RunContext to a supported server context starts a fresh thread")
contextSwitchScript:Destroy()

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

local serverContextScript = Instance.new("Script")
serverContextScript.RunContext = Enum.RunContext.Server
serverContextScript.Source = "script.Parent:SetAttribute('ServerContextRan', true)"
serverContextScript.Parent = ReplicatedStorage
DARKZ_STEP(0)
assert(ReplicatedStorage:GetAttribute("ServerContextRan") == true, "RunContext.Server scripts may run under DataModel services")
serverContextScript:Destroy()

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
tagged:Destroy()
taggedClone:Destroy()
attachmentA:Destroy()
attachmentB:Destroy()
hinge:Destroy()
weld:Destroy()
prompt:Destroy()
clickDetector:Destroy()
gridLayout:Destroy()
scrollFrame:Destroy()
model:Destroy()
camera:Destroy()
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
