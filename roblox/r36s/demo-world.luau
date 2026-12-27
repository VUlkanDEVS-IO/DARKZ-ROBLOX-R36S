-- Offline API/scene smoke test for DARKZ Runtime.
-- This builds a Roblox-like Workspace hierarchy. It is headless until the
-- native SDL2/EGL renderer is integrated; no pixels are presented by this build.
local Workspace = game:GetService("Workspace")
local RunService = game:GetService("RunService")
assert(Workspace and RunService, "required services are unavailable")

local function makePart(name, size, position, color)
    local part = Instance.new("Part")
    part.Name = name
    part.Anchored = true
    part.Size = size
    part.Position = position
    part.Color = color
    part.Parent = Workspace
    return part
end

makePart("DARKZ_Ground", Vector3.new(28, 1, 28), Vector3.new(0, -1, 0), Color3.fromRGB(70, 82, 94))
makePart("DARKZ_Red", Vector3.new(3, 3, 3), Vector3.new(-5, 1, 0), Color3.fromRGB(235, 70, 70))
makePart("DARKZ_Green", Vector3.new(3, 3, 3), Vector3.new(0, 1, 0), Color3.fromRGB(75, 210, 115))
makePart("DARKZ_Blue", Vector3.new(3, 3, 3), Vector3.new(5, 1, 0), Color3.fromRGB(70, 130, 240))

local frames = 0
local elapsed = 0
local heartbeat = RunService.Heartbeat:Connect(function(dt)
    frames += 1
    elapsed += dt
end)

-- Exercise the frame scheduler and Heartbeat signal without an endless loop.
for _ = 1, 3 do
    DARKZ_STEP(1 / 60)
end
heartbeat:Disconnect()

local children = Workspace:GetChildren()
assert(#children >= 4, "scene hierarchy did not retain the four Parts")
assert(Workspace:FindFirstChild("DARKZ_Ground") ~= nil, "ground lookup failed")
assert(children[2]:IsA("BasePart"), "Part inheritance check failed")

print("[DARKZ-R36S] OFFLINE SCENE PASS")
print("[DARKZ-R36S] Workspace children:", #children)
print("[DARKZ-R36S] Heartbeat frames:", frames, "delta:", elapsed)
print("[DARKZ-R36S] Ground + red/green/blue Parts created.")
print("[DARKZ-R36S] Renderer/input status: HEADLESS - pending SDL2/EGL backend.")
