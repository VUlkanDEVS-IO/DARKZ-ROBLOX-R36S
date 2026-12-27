print("DARKZ Build 004 Instance family behavior tests")

for _, capability in ipairs({
    "PVInstancePivotAPI", "ModelBoundingBoxAPI", "BasePartPivotOffset", "AttachmentWorldSpaceAPI",
    "BasePartClosestPointBlockGeometry"
}) do
    assert(DARKZ_CAPABILITIES[capability] == true, "missing Instance-family capability: " .. capability)
end

local Workspace = game:GetService("Workspace")

-- BasePart contract: Position/CFrame coherence, pivot offsets, size validation,
-- property signals and exact world transform updates.
local part = Instance.new("Part")
part.Name = "BasePartFixture"
part.Size = Vector3.new(2, 4, 6)
part.Position = Vector3.new(3, 5, 7)
assert(part.CFrame.Position == Vector3.new(3, 5, 7))
local positionSignalCount, frameSignalCount, sizeSignalCount = 0, 0, 0
part:GetPropertyChangedSignal("Position"):Connect(function() positionSignalCount += 1 end)
part:GetPropertyChangedSignal("CFrame"):Connect(function() frameSignalCount += 1 end)
part:GetPropertyChangedSignal("Size"):Connect(function() sizeSignalCount += 1 end)
part.CFrame = CFrame.new(10, 11, 12) * CFrame.Angles(0, math.pi / 2, 0)
assert(part.Position == Vector3.new(10, 11, 12))
assert(positionSignalCount == 1 and frameSignalCount == 1)
part.Position = Vector3.new(-2, 8, 4)
assert(part.CFrame.Position == part.Position)
assert(positionSignalCount == 2 and frameSignalCount == 2)
part.Size = Vector3.new(5, 6, 7)
assert(sizeSignalCount == 1)
assert(not pcall(function() part.Size = Vector3.new(2, -1, 3) end), "BasePart.Size rejects negative dimensions")
part.PivotOffset = CFrame.new(0, 2, 0)
assert(part:GetPivot().Position == part.CFrame.Position + Vector3.new(0, 2, 0))
part:PivotTo(CFrame.new(20, 30, 40))
assert((part:GetPivot().Position - Vector3.new(20, 30, 40)).Magnitude < 1e-6)
assert((part.CFrame.Position - Vector3.new(20, 28, 40)).Magnitude < 1e-6)

-- The offline closest-point operation is exact for block Part geometry only.
local queryPart = Instance.new("Part")
queryPart.Size = Vector3.new(2, 4, 6)
queryPart.CFrame = CFrame.new(3, 4, 5) * CFrame.Angles(0, math.pi / 2, 0)
local interiorPoint = queryPart.CFrame:PointToWorldSpace(Vector3.new(0.5, 0.5, 0.5))
assert(queryPart:GetClosestPointOnSurface(interiorPoint) == interiorPoint,
    "points inside the block are returned unchanged")
local outsidePoint = queryPart.CFrame:PointToWorldSpace(Vector3.new(4, 0, 0))
local nearestPoint = queryPart:GetClosestPointOnSurface(outsidePoint)
assert((nearestPoint - queryPart.CFrame:PointToWorldSpace(Vector3.new(1, 0, 0))).Magnitude < 1e-6)
local unsupportedWedge = Instance.new("WedgePart")
assert(not pcall(function() unsupportedWedge:GetClosestPointOnSurface(Vector3.new()) end),
    "unsupported non-block shapes are rejected rather than approximated")
unsupportedWedge:Destroy()
queryPart:Destroy()

-- Model contract: pivot follows PrimaryPart when assigned, otherwise WorldPivot;
-- PivotTo moves all descendant BaseParts by one rigid transform.
local model = Instance.new("Model")
model.Name = "ModelFixture"
model.WorldPivot = CFrame.new(0, 0, 0)
local first = Instance.new("Part")
first.Name = "First"
first.Size = Vector3.new(2, 2, 2)
first.CFrame = CFrame.new(0, 0, 0)
first.Parent = model
local second = Instance.new("WedgePart")
second.Name = "Second"
second.Size = Vector3.new(2, 2, 2)
second.CFrame = CFrame.new(4, 0, 0)
second.Parent = model
assert(model:GetPivot() == model.WorldPivot)
local boxFrame, boxSize = model:GetBoundingBox()
assert(boxFrame.Position == Vector3.new(2, 0, 0))
assert(boxSize == Vector3.new(6, 2, 2))
assert(model:GetExtentsSize() == boxSize)

model:PivotTo(CFrame.new(10, 5, -3))
assert(first.CFrame.Position == Vector3.new(10, 5, -3))
assert(second.CFrame.Position == Vector3.new(14, 5, -3))
assert(model.WorldPivot.Position == Vector3.new(10, 5, -3))
local movedBoxFrame, movedBoxSize = model:GetBoundingBox()
assert(movedBoxFrame.Position == Vector3.new(12, 5, -3) and movedBoxSize == boxSize)

model.PrimaryPart = first
assert(model:GetPivot() == first:GetPivot())
model:PivotTo(CFrame.new(20, 0, 0))
assert(first.CFrame.Position == Vector3.new(20, 0, 0))
assert(second.CFrame.Position == Vector3.new(24, 0, 0))
model:SetPrimaryPartCFrame(CFrame.new(30, 1, 2))
assert(model:GetPrimaryPartCFrame().Position == Vector3.new(30, 1, 2))
assert(first.CFrame.Position == Vector3.new(30, 1, 2))
model:MoveTo(Vector3.new(40, 2, 3))
assert(model:GetPivot().Position == Vector3.new(40, 2, 3))
assert((second.CFrame.Position - first.CFrame.Position) == Vector3.new(4, 0, 0))

-- Attachment contract: local aliases map to CFrame and world-space properties
-- resolve through the nearest ancestor Attachment or PVInstance.
local attachmentPart = Instance.new("Part")
attachmentPart.CFrame = CFrame.new(5, 0, 0)
attachmentPart.PivotOffset = CFrame.new(100, 0, 0)
attachmentPart.Parent = Workspace
local attachment = Instance.new("Attachment")
attachment.CFrame = CFrame.new(1, 2, 3)
attachment.Parent = attachmentPart
assert(attachment.Position == Vector3.new(1, 2, 3))
assert(attachment.WorldPosition == Vector3.new(6, 2, 3),
    "Attachment world transforms use parent BasePart.CFrame, not PivotOffset")
assert(attachment.WorldCFrame == attachmentPart.CFrame * attachment.CFrame)

local attachmentCFrameChanges, attachmentPositionChanges = 0, 0
attachment:GetPropertyChangedSignal("CFrame"):Connect(function() attachmentCFrameChanges += 1 end)
attachment:GetPropertyChangedSignal("Position"):Connect(function() attachmentPositionChanges += 1 end)
attachment.Position = Vector3.new(2, 0, 0)
assert(attachment.CFrame.Position == Vector3.new(2, 0, 0))
assert(attachment.WorldPosition == Vector3.new(7, 0, 0))
assert(attachmentCFrameChanges == 1 and attachmentPositionChanges == 1)

attachment.WorldPosition = Vector3.new(8, 4, 2)
assert((attachment.WorldPosition - Vector3.new(8, 4, 2)).Magnitude < 1e-6)
local desiredWorldFrame = CFrame.new(12, 6, 4) * CFrame.Angles(0, math.pi / 2, 0)
attachment.WorldCFrame = desiredWorldFrame
assert((attachment.WorldCFrame.Position - Vector3.new(12, 6, 4)).Magnitude < 1e-6)
assert(attachment.WorldCFrame == desiredWorldFrame)

local nestedAttachment = Instance.new("Attachment")
nestedAttachment.CFrame = CFrame.new(0, 3, 0)
nestedAttachment.Parent = attachment
assert((nestedAttachment.WorldPosition - (attachment.WorldCFrame * nestedAttachment.CFrame).Position).Magnitude < 1e-6)
nestedAttachment.WorldPosition = Vector3.new(2, 9, 1)
assert((nestedAttachment.WorldPosition - Vector3.new(2, 9, 1)).Magnitude < 1e-6)

local expectedWorldAxis = Vector3.new(0, 0, -1)
attachment.WorldAxis = expectedWorldAxis
assert((attachment.WorldAxis - expectedWorldAxis).Magnitude < 1e-6)
attachment.Axis = Vector3.xAxis
assert((attachment.Axis - Vector3.xAxis).Magnitude < 1e-6)
attachment.SecondaryAxis = Vector3.yAxis
assert(math.abs(attachment.Axis:Dot(attachment.SecondaryAxis)) < 1e-6)

-- Constraints consume real Attachment instances but are still data-only models:
-- no solver, force integration, collisions or physical contacts are claimed.
local constraint = Instance.new("HingeConstraint")
constraint.Attachment0 = attachment
constraint.Attachment1 = nestedAttachment
constraint.Enabled = true
constraint.ActuatorType = Enum.ActuatorType.Servo
assert(constraint.Attachment0 == attachment and constraint.Attachment1 == nestedAttachment)
assert(not pcall(function() constraint.Attachment0 = attachmentPart end))

constraint:Destroy()
model:Destroy()
part:Destroy()
attachmentPart:Destroy()
print("PASS: BasePart, Model, Attachment and constraint data contracts")
