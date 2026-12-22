print("DARKZ Runtime on ArkOS / ARM64")
print("Luau:", DARKZ_CAPABILITIES.LuauVM)
print("Bindables:", DARKZ_CAPABILITIES.BindableEvent, DARKZ_CAPABILITIES.BindableFunction)
print("CFrame:", DARKZ_CAPABILITIES.CFrameMath)
print("Roblox engine:", DARKZ_CAPABILITIES.RobloxEngine)

local marker = Instance.new("Part")
marker.Name = "DARKZRuntimeCheck"
marker.Anchored = true
marker.Position = Vector3.new(1, 2, 3)
marker.CFrame = CFrame.new(marker.Position) * CFrame.Angles(0, math.rad(45), 0)
assert(marker:IsA("BasePart"))
assert(marker.Anchored and marker.Position.Y == 2)
print("PASS: native Luau VM and offline compatibility APIs are executing.")
print("Note: graphics, physics, networking and Roblox client are not implemented.")
