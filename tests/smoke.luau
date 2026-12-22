print("DARKZ ROBLOX: Luau runtime smoke test")
local function checksum(text)
    local value = 0
    for i = 1, #text do
        value = (value + string.byte(text, i) * i) % 65521
    end
    return value
end
assert(checksum("R36S") > 0)
print("PASS: Luau VM executed script; checksum =", checksum("R36S"))