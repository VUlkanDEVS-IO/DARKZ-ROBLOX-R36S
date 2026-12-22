print("DARKZ Runtime expanded compatibility tests")
assert(DARKZ_CAPABILITIES.LuauVM)
assert(DARKZ_CAPABILITIES.Signals and DARKZ_CAPABILITIES.DeterministicTaskScheduler)
local root = game:GetService("Workspace")
local folder = Instance.new("Folder")
folder.Name = "RootFolder"
folder.Parent = root
local part = Instance.new("Part")
part.Parent = folder
assert(part:IsA("BasePart") and part:IsA("Instance"))
assert(part:IsDescendantOf(root))
assert(root:FindFirstChild("Part", true) == part)
local added = 0
local connection = folder.ChildAdded:Connect(function(child)
    assert(child.ClassName == "Folder")
    added += 1
end)
local second = Instance.new("Folder")
second.Parent = folder
assert(added == 1)
connection:Disconnect()
local changes = 0
part:GetPropertyChangedSignal("Transparency"):Connect(function() changes += 1 end)
part.Transparency = 0.5
assert(changes == 1)
part:SetAttribute("Tag", "test")
assert(part:GetAttribute("Tag") == "test")
assert(part:GetAttributes().Tag == "test")
local clone = folder:Clone()
assert(clone.Name == folder.Name and #clone:GetChildren() == 2)
local v = Vector3.new(1,2,3) + Vector3.new(4,5,6)
assert(v.X == 5 and v.Y == 7 and v.Z == 9)
assert(Color3.fromRGB(255,128,0).R == 1)
assert(UDim2.new(0.5,10,1,-5).X.Offset == 10)
local order = {}
task.spawn(function() table.insert(order, "spawn"); task.wait(0.25); table.insert(order, "wake") end)
task.delay(0.5, function() table.insert(order, "delay") end)
assert(DARKZ_PENDING_TASKS() == 2)
DARKZ_STEP(0)
assert(order[1] == "spawn")
DARKZ_STEP(0.25)
assert(order[2] == "wake")
DARKZ_STEP(0.25)
assert(order[3] == "delay")
clone:Destroy()
folder:Destroy()
assert(#root:GetChildren() == 0)
print("PASS: hierarchy, inheritance, descendant search, signals, property changes")
print("PASS: attributes, clone, datatypes and deterministic task scheduler")
