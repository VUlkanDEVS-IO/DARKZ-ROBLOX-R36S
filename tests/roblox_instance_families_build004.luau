print("DARKZ Build 004 Instance family behavior tests")

for _, capability in ipairs({
    "PVInstancePivotAPI", "ModelBoundingBoxAPI", "BasePartPivotOffset", "AttachmentWorldSpaceAPI",
    "BasePartClosestPointBlockGeometry", "BasePartJointTopology", "BasePartBreakJoints",
    "ModelCanonicalScaling", "ModelScaleSupportedDescendants"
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
assert(positionSignalCount == 0 and frameSignalCount == 0)
DARKZ_STEP(0)
assert(positionSignalCount == 1 and frameSignalCount == 1)
part.Position = Vector3.new(-2, 8, 4)
assert(part.CFrame.Position == part.Position)
assert(positionSignalCount == 1 and frameSignalCount == 1)
DARKZ_STEP(0)
assert(positionSignalCount == 2 and frameSignalCount == 2)
part.Size = Vector3.new(5, 6, 7)
assert(sizeSignalCount == 0)
DARKZ_STEP(0)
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

-- Model canonical scaling is relative to the original scale and centered on
-- the model pivot. The current tested descendant subset is BasePart geometry,
-- BasePart PivotOffset, Attachment offsets and nested Model scale metadata.
local scaleModel = Instance.new("Model")
scaleModel.WorldPivot = CFrame.new(0, 0, 0)
scaleModel.Parent = Workspace
local scalePart = Instance.new("Part")
scalePart.CFrame = CFrame.new(2, 0, 0)
scalePart.Size = Vector3.new(2, 4, 6)
scalePart.PivotOffset = CFrame.new(0, 1, 0)
scalePart.Parent = scaleModel
local scaleAttachment = Instance.new("Attachment")
scaleAttachment.CFrame = CFrame.new(1, 0, 0)
scaleAttachment.Parent = scalePart
assert(scaleModel:GetScale() == 1)
local originalScalePivot = scaleModel:GetPivot()
scaleModel:ScaleTo(2)
assert(scaleModel:GetScale() == 2)
assert(scalePart.CFrame.Position == Vector3.new(4, 0, 0))
assert(scalePart.Size == Vector3.new(4, 8, 12))
assert(scalePart.PivotOffset.Position == Vector3.new(0, 2, 0))
assert(scaleAttachment.Position == Vector3.new(2, 0, 0))
assert(scaleModel:GetPivot() == originalScalePivot, "ScaleTo preserves the model pivot")
scaleModel:ScaleTo(0.5)
assert(scaleModel:GetScale() == 0.5, "ScaleTo targets a canonical absolute scale")
assert(scalePart.CFrame.Position == Vector3.new(1, 0, 0))
assert(scalePart.Size == Vector3.new(1, 2, 3))
assert(scalePart.PivotOffset.Position == Vector3.new(0, 0.5, 0))
assert(scaleAttachment.Position == Vector3.new(0.5, 0, 0))
assert(not pcall(function() scaleModel:ScaleTo(0) end), "zero scale is invalid")
assert(not pcall(function() scaleModel:ScaleTo(-1) end), "negative scale is invalid")
assert(not pcall(function() scaleModel:ScaleTo(math.huge) end), "infinite scale is invalid")
assert(not pcall(function() scaleModel:ScaleTo(0/0) end), "NaN scale is invalid")
local scaleClone = scaleModel:Clone()
assert(scaleClone:GetScale() == 0.5, "Clone preserves the model canonical scale")
scaleClone:Destroy()
local nestedScaleModel = Instance.new("Model")
nestedScaleModel.WorldPivot = CFrame.new(4, 0, 0)
nestedScaleModel.Parent = scaleModel
local nestedScalePart = Instance.new("Part")
nestedScalePart.CFrame = CFrame.new(5, 0, 0)
nestedScalePart.Parent = nestedScaleModel
scaleModel:ScaleTo(1)
assert(nestedScaleModel:GetScale() == 2, "outer ScaleTo updates nested Model canonical scale")
assert(nestedScaleModel.WorldPivot.Position == Vector3.new(8, 0, 0))
assert(nestedScalePart.CFrame.Position == Vector3.new(10, 0, 0))
scaleModel:Destroy()

-- Rigid joint queries use the modeled joint graph, not a physics solver.
local rig = Instance.new("Model")
rig.Parent = Workspace
local rigA = Instance.new("Part")
local rigB = Instance.new("Part")
local rigC = Instance.new("Part")
rigA.Parent = rig
rigB.Parent = rig
rigC.Parent = rig
local weldAB = Instance.new("Weld")
weldAB.Part0 = rigA
weldAB.Part1 = rigB
weldAB.Parent = rig
local motorBC = Instance.new("Motor6D")
motorBC.Part0 = rigB
motorBC.Part1 = rigC
motorBC.Parent = rig
local attachA = Instance.new("Attachment", rigA)
local attachC = Instance.new("Attachment", rigC)
local hingeAC = Instance.new("HingeConstraint")
hingeAC.Attachment0 = attachA
hingeAC.Attachment1 = attachC
hingeAC.Parent = rig
local immediateParts = rigA:GetConnectedParts()
assert(#immediateParts == 1 and immediateParts[1] == rigB,
    "non-recursive query returns only directly rigidly connected parts")
local assemblyParts = rigA:GetConnectedParts(true)
assert(#assemblyParts == 2 and assemblyParts[1] == rigB and assemblyParts[2] == rigC,
    "recursive query follows Weld and Motor6D connections")
local connectedJoints = rigA:GetJoints()
assert(#connectedJoints == 2 and table.find(connectedJoints, weldAB) and table.find(connectedJoints, hingeAC),
    "GetJoints includes active rigid joints and constraints")
local rigD = Instance.new("Part", rig)
local rigE = Instance.new("Part", rig)
local attachD = Instance.new("Attachment", rigD)
local attachE = Instance.new("Attachment", rigE)
local hingeDE = Instance.new("HingeConstraint")
hingeDE.Attachment0 = attachD
hingeDE.Attachment1 = attachE
hingeDE.Parent = rig
assert(#rigD:GetJoints() == 1 and rigD:GetJoints()[1] == hingeDE)
assert(#rigD:GetConnectedParts(true) == 0,
    "articulated HingeConstraint is not treated as a rigid connection")
local disabledPart = Instance.new("Part", rig)
local disabledWeld = Instance.new("WeldConstraint")
disabledWeld.Part0 = rigD
disabledWeld.Part1 = disabledPart
disabledWeld.Enabled = false
disabledWeld.Parent = rig
assert(not table.find(rigD:GetJoints(), disabledWeld), "disabled joints are not active")
assert(not pcall(function() rigA:GetConnectedParts("yes") end), "recursive argument must be boolean")
assert(rigB:GetConnectedParts(true)[1] == rigA or rigB:GetConnectedParts(true)[1] == rigC)
rigA:BreakJoints()
assert(weldAB._destroyed and hingeAC._destroyed)
assert(#rigA:GetJoints() == 0 and #rigA:GetConnectedParts(true) == 0)
assert(#rigB:GetConnectedParts(true) == 1 and rigB:GetConnectedParts(true)[1] == rigC,
    "BreakJoints removes only joints connected directly to the receiver")
local detachedRig = Instance.new("Model")
local detachedA = Instance.new("Part")
local detachedB = Instance.new("Part")
detachedA.Parent = detachedRig
detachedB.Parent = detachedRig
local detachedWeld = Instance.new("WeldConstraint")
detachedWeld.Part0 = detachedA
detachedWeld.Part1 = detachedB
detachedWeld.Parent = detachedRig
assert(#detachedA:GetJoints() == 0 and #detachedA:GetConnectedParts(true) == 0,
    "joints outside Workspace are not considered active")
detachedRig:Destroy()
rig:Destroy()
assert(rigC._destroyed and rigB._destroyed)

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
assert(attachmentCFrameChanges == 0 and attachmentPositionChanges == 0)
DARKZ_STEP(0)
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
