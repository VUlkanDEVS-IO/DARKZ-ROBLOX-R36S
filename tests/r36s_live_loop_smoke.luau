-- Local frame-loop contract exercised by darkz-r36s in native and ARM64/QEMU modes.
assert(type(DARKZ_INPUT) == "table")
assert(type(game) == "table")
local Workspace = game:GetService("Workspace")
local RunService = game:GetService("RunService")
assert(Workspace:IsA("WorldRoot"))
assert(RunService:IsA("RunService"))
local floor = Instance.new("Part")
floor.Name = "Smoke Ground"
floor.Size = Vector3.new(12, 1, 12)
floor.CFrame = CFrame.new(0, -0.5, 0)
floor.Color = Color3.fromRGB(80, 100, 120)
floor.Anchored = true
floor.Parent = Workspace
local block = Instance.new("Part")
block.Name = "Smoke Cube"
block.Size = Vector3.new(2, 2, 2)
block.CFrame = CFrame.new(0, 1, 0)
block.Color = Color3.fromRGB(240, 80, 70)
block.Anchored = true
block.Parent = Workspace
DARKZ_CAMERA = {Position = Vector3.new(0, 4, 8), Target = Vector3.new(0, 0, 0), FOV = 70}
DARKZ_DEMO_RENDER_COUNT = 0
DARKZ_DEMO_HEARTBEAT_COUNT = 0
RunService.RenderStepped:Connect(function(dt)
    assert(dt > 0 and dt <= 0.05)
    DARKZ_DEMO_RENDER_COUNT += 1
    block.CFrame = CFrame.new(0, 1, 0) * CFrame.Angles(0, dt, 0)
end)
RunService.Heartbeat:Connect(function(dt)
    assert(dt > 0 and dt <= 0.05)
    DARKZ_DEMO_HEARTBEAT_COUNT += 1
end)
