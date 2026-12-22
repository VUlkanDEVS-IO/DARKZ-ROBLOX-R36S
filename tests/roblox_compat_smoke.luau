print("DARKZ Roblox compatibility smoke test")
assert(DARKZ_CAPABILITIES.LuauVM == true)
assert(DARKZ_CAPABILITIES.RobloxEngine == false)
assert(DARKZ_CAPABILITIES.Rendering == false)
local workspaceService = game:GetService("Workspace")
assert(workspaceService == workspace)
assert(game:GetService("ReplicatedStorage").Name == "ReplicatedStorage")
local folder = Instance.new("Folder")
folder.Name = "SmokeFolder"
folder.Parent = workspace
local part = Instance.new("Part")
part.Name = "TestPart"
part.Parent = folder
assert(folder:IsA("Instance"))
assert(part:IsA("Part"))
assert(part.Parent == folder)
assert(folder:FindFirstChild("TestPart") == part)
assert(#folder:GetChildren() == 1)
local secondFolder = Instance.new("Folder")
secondFolder.Parent = workspace
part.Parent = secondFolder
assert(folder:FindFirstChild("TestPart") == nil)
assert(secondFolder:FindFirstChild("TestPart") == part)
part:Destroy()
assert(secondFolder:FindFirstChild("TestPart") == nil)
assert(#secondFolder:GetChildren() == 0)
print("PASS: Instance creation, automatic parenting, reparenting, lookup and destruction")
print("PASS: unsupported engine capabilities remain explicitly disabled")
