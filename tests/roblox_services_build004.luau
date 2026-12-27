print("DARKZ Build 004 offline service contract tests")

for _, capability in ipairs({
    "CollectionServiceDataModelMembership", "CollectionServiceGetAllTags",
    "CollectionServiceGlobalTagSignals", "PlayersServiceSubset", "TeamsServiceSubset",
    "DebrisService", "RunServiceServerContext", "RunServiceHeartbeatDispatch",
    "ContextActionServiceBindingRegistry"
}) do
    assert(DARKZ_CAPABILITIES[capability] == true, "missing service capability: " .. capability)
end

local Workspace = game:GetService("Workspace")
local Players = game:GetService("Players")
local Teams = game:GetService("Teams")
local Debris = game:GetService("Debris")
local CollectionService = game:GetService("CollectionService")
local RunService = game:GetService("RunService")

-- GetService is stable and singleton; FindService is a non-creating lookup.
assert(game:GetService("Workspace") == Workspace)
assert(game:GetService("Players") == Players)
assert(game:FindService("Teams") == Teams)
assert(game:FindService("MissingService") == nil)
assert(game:GetService("Folder") == nil, "known Instance classes are not services")
assert(not pcall(function() game:GetService("NotARealClass") end))
assert(not pcall(function() game:GetService(42) end))

-- CollectionService only tracks instances while they are descendants of the
-- DataModel. Tags assigned while detached become visible when inserted.
local tag = "DARKZ_SERVICE_TAG_TEST"
local added, removed, tagNamesAdded, tagNamesRemoved = {}, {}, 0, 0
local addedSignal = CollectionService:GetInstanceAddedSignal(tag)
local removedSignal = CollectionService:GetInstanceRemovedSignal(tag)
assert(addedSignal == CollectionService:GetInstanceAddedSignal(tag))
assert(removedSignal == CollectionService:GetInstanceRemovedSignal(tag))
addedSignal:Connect(function(instance) table.insert(added, instance) end)
removedSignal:Connect(function(instance) table.insert(removed, instance) end)
CollectionService.TagAdded:Connect(function(name)
    if name == tag then tagNamesAdded += 1 end
end)
CollectionService.TagRemoved:Connect(function(name)
    if name == tag then tagNamesRemoved += 1 end
end)

local detached = Instance.new("Folder")
detached:AddTag(tag)
assert(CollectionService:HasTag(detached, tag))
assert(CollectionService:GetTags(detached)[1] == tag)
assert(#CollectionService:GetTagged(tag) == 0)
assert(not table.find(CollectionService:GetAllTags(), tag))
assert(#added == 0 and tagNamesAdded == 0, "detached tags must not enter live collections")

detached.Parent = Workspace
assert(#added == 1 and added[1] == detached)
assert(tagNamesAdded == 0, "global TagAdded is deferred to the next scheduler resumption")
DARKZ_STEP(0)
assert(tagNamesAdded == 1)
assert(#CollectionService:GetTagged(tag) == 1 and CollectionService:GetTagged(tag)[1] == detached)
assert(table.find(CollectionService:GetAllTags(), tag) ~= nil)

local secondTagged = Instance.new("Part")
secondTagged:AddTag(tag)
secondTagged.Parent = Workspace
assert(#added == 2 and added[2] == secondTagged)
assert(tagNamesAdded == 1, "TagAdded fires only when the first live instance uses a tag")
assert(#CollectionService:GetTagged(tag) == 2)

detached.Parent = nil
assert(#removed == 1 and removed[1] == detached)
assert(#CollectionService:GetTagged(tag) == 1 and CollectionService:GetTagged(tag)[1] == secondTagged)
assert(tagNamesRemoved == 0, "TagRemoved waits until the last live instance leaves")

CollectionService:RemoveTag(secondTagged, tag)
assert(#removed == 2 and removed[2] == secondTagged)
assert(tagNamesRemoved == 0, "global TagRemoved is deferred to the next scheduler resumption")
DARKZ_STEP(0)
assert(tagNamesRemoved == 1)
assert(not table.find(CollectionService:GetAllTags(), tag))
assert(#CollectionService:GetTagged(tag) == 0)
CollectionService:RemoveTag(detached, tag)
assert(#removed == 2, "removing an already detached tag does not emit a live removal event")
detached:Destroy()
secondTagged:Destroy()

-- Instance tag API and service tag API share one registry and duplicate calls
-- are idempotent.
local directTagged = Instance.new("Folder", Workspace)
local directAdded = 0
CollectionService:GetInstanceAddedSignal("DARKZ_DIRECT_TAG"):Connect(function(value)
    assert(value == directTagged)
    directAdded += 1
end)
directTagged:AddTag("DARKZ_DIRECT_TAG")
directTagged:AddTag("DARKZ_DIRECT_TAG")
assert(directAdded == 1)
CollectionService:RemoveTag(directTagged, "DARKZ_DIRECT_TAG")
assert(directAdded == 1)
directTagged:Destroy()

-- Players service: direct player children, user lookup and character lookup.
local playerAdded, playerRemoving, childRemoved = 0, 0, 0
Players.PlayerAdded:Connect(function(player)
    assert(player.Parent == Players)
    playerAdded += 1
end)
Players.PlayerRemoving:Connect(function(player)
    assert(player.Parent == Players, "PlayerRemoving fires before the Player is unparented")
    playerRemoving += 1
end)
Players.ChildRemoved:Connect(function(child)
    if child:IsA("Player") then childRemoved += 1 end
end)
local player = Instance.new("Player")
player.Name = "OfflinePlayer"
player.UserId = 36004
player.Parent = Players
assert(playerAdded == 1)
assert(#Players:GetPlayers() == 1 and Players:GetPlayers()[1] == player)
assert(Players:GetPlayerByUserId(36004) == player)
assert(Players:GetPlayerByUserId(999999) == nil)
local character = Instance.new("Model")
local characterAdded, characterRemoving = 0, 0
player.CharacterAdded:Connect(function(value) assert(value == character); characterAdded += 1 end)
player.CharacterRemoving:Connect(function(value) assert(value == character); characterRemoving += 1 end)
player.Character = character
assert(characterAdded == 1 and Players:GetPlayerFromCharacter(character) == player)
player.Character = nil
assert(characterRemoving == 1 and Players:GetPlayerFromCharacter(character) == nil)

-- Teams service and Player.Team relationship signals.
local redTeam = Instance.new("Team")
redTeam.Name = "Red"
local blueTeam = Instance.new("Team")
blueTeam.Name = "Blue"
local teamAdded, teamRemoved, teamPlayerAdded, teamPlayerRemoved = 0, 0, 0, 0
Teams.TeamAdded:Connect(function(team) assert(team == redTeam or team == blueTeam); teamAdded += 1 end)
Teams.TeamRemoved:Connect(function(team) assert(team == redTeam or team == blueTeam); teamRemoved += 1 end)
redTeam.PlayerAdded:Connect(function(value) assert(value == player); teamPlayerAdded += 1 end)
redTeam.PlayerRemoved:Connect(function(value) assert(value == player); teamPlayerRemoved += 1 end)
redTeam.Parent = Teams
blueTeam.Parent = Teams
assert(teamAdded == 2 and #Teams:GetTeams() == 2)
player.Team = redTeam
assert(teamPlayerAdded == 1 and redTeam:GetPlayers()[1] == player)
player.Team = nil
assert(teamPlayerRemoved == 1 and #redTeam:GetPlayers() == 0)
redTeam.Parent = nil
assert(teamRemoved == 1)
blueTeam:Destroy()

player.Parent = nil
assert(playerRemoving == 1 and childRemoved == 1)
player:Destroy()
character:Destroy()

-- Debris schedules guaranteed destruction without yielding and clears timers
-- when an item is destroyed early.
local debrisTarget = Instance.new("Folder", Workspace)
Debris:AddItem(debrisTarget, 0.5)
DARKZ_STEP(0.49)
assert(not debrisTarget._destroyed)
DARKZ_STEP(0.02)
assert(debrisTarget._destroyed and debrisTarget.Parent == nil)

local earlyDebris = Instance.new("Part", Workspace)
local pendingBefore = DARKZ_PENDING_TASKS()
Debris:AddItem(earlyDebris, 20)
assert(DARKZ_PENDING_TASKS() == pendingBefore + 1)
earlyDebris:Destroy()
assert(DARKZ_PENDING_TASKS() == pendingBefore, "early destruction cancels Debris timer")

local priorMaxItems = Debris.MaxItems
Debris.MaxItems = 2
local oldest = Instance.new("Folder", Workspace)
local middle = Instance.new("Folder", Workspace)
local newest = Instance.new("Folder", Workspace)
Debris:AddItem(oldest, 50)
Debris:AddItem(middle, 50)
Debris:AddItem(newest, 50)
assert(oldest._destroyed, "Debris evicts the oldest item when its bounded list is full")
middle:Destroy()
newest:Destroy()
Debris.MaxItems = priorMaxItems

-- ContextActionService stores offline bindings and can dispatch synthetic
-- actions for the harness. It does not claim to read physical keyboard/gamepad input.
local ContextActionService = game:GetService("ContextActionService")
local actionCalls = 0
local boundAdded, boundChanged, boundRemoved = 0, 0, 0
ContextActionService.BoundActionAdded:Connect(function(name)
    assert(name == "DARKZ_TEST_ACTION")
    boundAdded += 1
end)
ContextActionService.BoundActionChanged:Connect(function(name)
    assert(name == "DARKZ_TEST_ACTION")
    boundChanged += 1
end)
ContextActionService.BoundActionRemoved:Connect(function(name)
    assert(name == "DARKZ_TEST_ACTION")
    boundRemoved += 1
end)
local lastActionName, lastActionState, lastActionInput
ContextActionService:BindAction("DARKZ_TEST_ACTION", function(name, state, input)
    actionCalls += 1
    lastActionName, lastActionState, lastActionInput = name, state, input
    return Enum.ContextActionResult.Sink
end, false, Enum.KeyCode.E, Enum.UserInputType.Keyboard)
assert(boundAdded == 1)
assert(DARKZ_FIRE_CONTEXT_ACTION("DARKZ_TEST_ACTION", Enum.UserInputState.Begin, "synthetic-input")
    == Enum.ContextActionResult.Sink)
assert(actionCalls == 1 and lastActionName == "DARKZ_TEST_ACTION")
assert(lastActionState == Enum.UserInputState.Begin and lastActionInput == "synthetic-input")
ContextActionService:SetTitle("DARKZ_TEST_ACTION", "Interact")
ContextActionService:SetDescription("DARKZ_TEST_ACTION", "DARKZ offline test")
ContextActionService:SetImage("DARKZ_TEST_ACTION", "rbxassetid://1")
ContextActionService:SetPosition("DARKZ_TEST_ACTION", UDim2.fromOffset(8, 9))
local actionInfo = ContextActionService:GetBoundActionInfo("DARKZ_TEST_ACTION")
assert(actionInfo.title == "Interact" and actionInfo.image == "rbxassetid://1")
assert(actionInfo.description == "DARKZ offline test" and actionInfo.createTouchButton == false)
assert(actionInfo.stackOrder > 0)
assert(actionInfo.position.X.Scale == 0 and actionInfo.position.X.Offset == 8
    and actionInfo.position.Y.Scale == 0 and actionInfo.position.Y.Offset == 9)
assert(#actionInfo.inputTypes == 2 and actionInfo.priorityLevel == 2000)
local allActions = ContextActionService:GetAllBoundActionInfo()
assert(allActions.DARKZ_TEST_ACTION ~= nil)
ContextActionService:BindActionAtPriority("DARKZ_TEST_ACTION", function() return Enum.ContextActionResult.Pass end,
    false, 50, Enum.KeyCode.E)
assert(boundChanged == 1 and ContextActionService:GetBoundActionInfo("DARKZ_TEST_ACTION").priorityLevel == 50)
assert(DARKZ_FIRE_CONTEXT_ACTION("DARKZ_TEST_ACTION", Enum.UserInputState.Begin, "synthetic-input")
    == Enum.ContextActionResult.Pass)
assert(actionCalls == 1, "re-binding replaces the original callback")
ContextActionService:UnbindAction("DARKZ_TEST_ACTION")
ContextActionService:UnbindAction("DARKZ_TEST_ACTION")
assert(boundRemoved == 1 and ContextActionService:GetBoundActionInfo("DARKZ_TEST_ACTION") == nil)
assert(DARKZ_FIRE_CONTEXT_ACTION("DARKZ_TEST_ACTION", Enum.UserInputState.Begin, "synthetic-input") == nil)

-- The embedded host is a server context. Heartbeat is driven deterministically
-- by DARKZ_STEP; RenderStepped is not treated as a real client render loop.
assert(RunService:IsServer() == true)
assert(RunService:IsClient() == false and RunService:IsStudio() == false)
local heartbeatCount, heartbeatDt = 0, nil
RunService.Heartbeat:Connect(function(dt) heartbeatCount += 1; heartbeatDt = dt end)
DARKZ_STEP(0.125)
assert(heartbeatCount == 1 and math.abs(heartbeatDt - 0.125) < 1e-6)

print("PASS: GetService, CollectionService, Players, Teams, Debris and RunService offline contracts")
