-- DARKZ local 3D sandbox demo (offline; no Roblox network connection)
local Workspace = game:GetService("Workspace")
local RunService = game:GetService("RunService")

local function makePart(name, size, position, color)
    local part = Instance.new("Part")
    part.Name = name
    part.Size = size
    part.CFrame = CFrame.new(position)
    part.Color = color
    part.Anchored = true
    part.Parent = Workspace
    return part
end

makePart("Ground", Vector3.new(60, 1, 60), Vector3.new(0, -0.5, 0), Color3.fromRGB(48, 62, 76))
makePart("Red Tower", Vector3.new(2, 5, 2), Vector3.new(-6, 2.5, -4), Color3.fromRGB(235, 76, 76))
makePart("Blue Tower", Vector3.new(2, 7, 2), Vector3.new(-2, 3.5, -7), Color3.fromRGB(64, 147, 245))
makePart("Green Tower", Vector3.new(2, 4, 2), Vector3.new(3, 2, -5), Color3.fromRGB(74, 204, 126))
makePart("Gold Tower", Vector3.new(2, 6, 2), Vector3.new(7, 3, -9), Color3.fromRGB(246, 190, 70))
makePart("Purple Block", Vector3.new(3, 3, 3), Vector3.new(0, 1.5, -12), Color3.fromRGB(170, 110, 235))

local player = makePart("Local Player", Vector3.new(1.4, 2, 1.4), Vector3.new(0, 1, 4),
    Color3.fromRGB(255, 245, 220))
player.Anchored = true
local spinner = makePart("Spin Marker", Vector3.new(1.5, 1.5, 1.5), Vector3.new(0, 1.2, -3),
    Color3.fromRGB(255, 110, 190))

local position = Vector3.new(0, 1, 4)
local yaw, pitch = 0, -0.12
local verticalVelocity = 0
local jumpWasDown = false
local elapsed = 0

DARKZ_CAMERA = {Position = Vector3.new(0, 4, 12), Target = Vector3.new(0, 1, 0), FOV = 70}
DARKZ_DEMO_RENDER_COUNT = 0
DARKZ_DEMO_HEARTBEAT_COUNT = 0

RunService.RenderStepped:Connect(function(dt)
    DARKZ_DEMO_RENDER_COUNT += 1
    local input = DARKZ_INPUT
    yaw -= (input.LookX or 0) * dt * 2.0
    pitch = math.clamp(pitch + (input.LookY or 0) * dt * 1.4, -0.75, 0.55)
    local forward = Vector3.new(math.sin(yaw), 0, -math.cos(yaw))
    local right = Vector3.new(math.cos(yaw), 0, math.sin(yaw))
    local move = forward * (input.MoveY or 0) + right * (input.MoveX or 0)
    if move.Magnitude > 1 then move = move.Unit end
    position += move * (7.0 * dt)

    if input.ButtonA and not jumpWasDown and position.Y <= 1.001 then verticalVelocity = 7.0 end
    jumpWasDown = input.ButtonA
    verticalVelocity -= 18.0 * dt
    position += Vector3.new(0, verticalVelocity * dt, 0)
    if position.Y < 1 then
        position = Vector3.new(position.X, 1, position.Z)
        verticalVelocity = 0
    end
    player.CFrame = CFrame.new(position) * CFrame.Angles(0, yaw, 0)
    local lookDirection = Vector3.new(math.sin(yaw) * math.cos(pitch), math.sin(pitch),
        -math.cos(yaw) * math.cos(pitch))
    local eye = position + Vector3.new(0, 2.8, 0) - forward * 5.5
    DARKZ_CAMERA.Position = eye
    DARKZ_CAMERA.Target = position + Vector3.new(0, 1.0, 0) + lookDirection * 10
end)

RunService.Heartbeat:Connect(function(dt)
    DARKZ_DEMO_HEARTBEAT_COUNT += 1
    elapsed += dt
    spinner.CFrame = CFrame.new(0, 1.2, -3) * CFrame.Angles(0, elapsed * 0.8, elapsed * 0.22)
end)

print("[DARKZ DEMO] Move: left stick/D-pad | Look: right stick | Jump: A | Exit: START+SELECT")
print("[DARKZ DEMO] Scene created with Instance, Workspace, Vector3, CFrame and Color3.")
