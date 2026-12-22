-- Expected to fail cleanly when the native VM allocator reaches its cap.
local huge = string.rep("DARKZ", 8 * 1024 * 1024)
print(#huge)
