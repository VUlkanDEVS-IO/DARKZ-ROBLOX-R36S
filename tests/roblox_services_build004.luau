print("DARKZ Build 004 offline service contract tests")

for _, capability in ipairs({
    "CollectionServiceDataModelMembership", "CollectionServiceGetAllTags",
    "CollectionServiceGlobalTagSignals", "PlayersServiceSubset", "TeamsServiceSubset",
    "DebrisService", "RunServiceServerContext", "RunServiceHeartbeatDispatch",
    "ContextActionServiceBindingRegistry", "TweenServiceCreate", "TweenServiceGetValue",
    "TweenInfoValidation", "TweenPlaybackLifecycle", "TweenConflictCancellation",
    "TweenServiceSmoothDampSubset", "TweenTaskStartTiming",
    "TweenServiceCFrameSmoothDamp", "TweenServiceFullCreateTypes",
    "TweenServiceFullGetValueContract", "TweenReadonlyConfiguration", "TweenInstanceInheritance",
    "TweenDelayedPauseResume", "TweenPlaybackMethodClassGuards",
    "TweenPropertyBoundEnforcement", "TweenCFrameEasingExtrapolation"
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
assert(#added == 0 and tagNamesAdded == 0,"tag notifications are deferred")
DARKZ_STEP(0)
assert(#added == 1 and added[1] == detached)
assert(tagNamesAdded == 1)
assert(#CollectionService:GetTagged(tag) == 1 and CollectionService:GetTagged(tag)[1] == detached)
assert(table.find(CollectionService:GetAllTags(), tag) ~= nil)

local secondTagged = Instance.new("Part")
secondTagged:AddTag(tag)
secondTagged.Parent = Workspace
assert(#added == 1 and tagNamesAdded == 1)
DARKZ_STEP(0)
assert(#added == 2 and added[2] == secondTagged)
assert(tagNamesAdded == 1, "TagAdded fires only when the first live instance uses a tag")
assert(#CollectionService:GetTagged(tag) == 2)

detached.Parent = nil
assert(#removed == 0)
DARKZ_STEP(0)
assert(#removed == 1 and removed[1] == detached)
assert(#CollectionService:GetTagged(tag) == 1 and CollectionService:GetTagged(tag)[1] == secondTagged)
assert(tagNamesRemoved == 0, "TagRemoved waits until the last live instance leaves")

CollectionService:RemoveTag(secondTagged, tag)
assert(#removed == 1 and tagNamesRemoved == 0)
DARKZ_STEP(0)
assert(#removed == 2 and removed[2] == secondTagged)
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
assert(directAdded == 0)
DARKZ_STEP(0)
assert(directAdded == 1)
CollectionService:RemoveTag(directTagged, "DARKZ_DIRECT_TAG")
DARKZ_STEP(0)
assert(directAdded == 1)
directTagged:Destroy()

-- Players service: direct player children, user lookup and character lookup.
local playerAdded, playerRemoving, childRemoved = 0, 0, 0
Players.PlayerAdded:Connect(function(player)
    assert(player.Parent == Players)
    playerAdded += 1
end)
Players.PlayerRemoving:Connect(function(player)
    assert(player.Parent == nil, "deferred PlayerRemoving observes the committed removal")
    playerRemoving += 1
end)
Players.ChildRemoved:Connect(function(child)
    if child:IsA("Player") then childRemoved += 1 end
end)
local player = Instance.new("Player")
player.Name = "OfflinePlayer"
player.UserId = 36004
player.Parent = Players
assert(playerAdded == 0)
DARKZ_STEP(0)
assert(playerAdded == 1)
assert(#Players:GetPlayers() == 1 and Players:GetPlayers()[1] == player)
assert(Players:GetPlayerByUserId(36004) == player)
assert(Players:GetPlayerByUserId(999999) == nil)
local character = Instance.new("Model")
local characterAdded, characterRemoving = 0, 0
player.CharacterAdded:Connect(function(value) assert(value == character); characterAdded += 1 end)
player.CharacterRemoving:Connect(function(value) assert(value == character); characterRemoving += 1 end)
player.Character = character
assert(characterAdded == 0 and Players:GetPlayerFromCharacter(character) == player)
DARKZ_STEP(0)
assert(characterAdded == 1)
player.Character = nil
assert(characterRemoving == 0 and Players:GetPlayerFromCharacter(character) == nil)
DARKZ_STEP(0)
assert(characterRemoving == 1)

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
assert(teamAdded == 0 and #Teams:GetTeams() == 2)
DARKZ_STEP(0)
assert(teamAdded == 2)
player.Team = redTeam
assert(teamPlayerAdded == 0 and redTeam:GetPlayers()[1] == player)
DARKZ_STEP(0)
assert(teamPlayerAdded == 1)
player.Team = nil
assert(teamPlayerRemoved == 0 and #redTeam:GetPlayers() == 0)
DARKZ_STEP(0)
assert(teamPlayerRemoved == 1)
redTeam.Parent = nil
assert(teamRemoved == 0)
DARKZ_STEP(0)
assert(teamRemoved == 1)
blueTeam:Destroy()

player.Parent = nil
assert(playerRemoving == 0 and childRemoved == 0)
DARKZ_STEP(0)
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

-- TweenInfo validation, easing and immutable value semantics.
local TweenService = game:GetService("TweenService")
local defaultTweenInfo = TweenInfo.new()
assert(defaultTweenInfo.Time == 1)
assert(defaultTweenInfo.EasingStyle == Enum.EasingStyle.Quad)
assert(defaultTweenInfo.EasingDirection == Enum.EasingDirection.Out)
assert(defaultTweenInfo.RepeatCount == 0 and defaultTweenInfo.Reverses == false and defaultTweenInfo.DelayTime == 0)
assert(not pcall(function() defaultTweenInfo.Time = 4 end), "TweenInfo is immutable")
assert(not pcall(function() TweenInfo.new(-1) end), "negative TweenInfo.Time is rejected")
assert(not pcall(function() TweenInfo.new(math.huge) end), "infinite TweenInfo.Time is rejected")
assert(not pcall(function() TweenInfo.new(0/0) end), "NaN TweenInfo.Time is rejected")
assert(not pcall(function() TweenInfo.new(1, Enum.EasingStyle.Linear, Enum.EasingDirection.Out, 0.5) end),
    "fractional RepeatCount is rejected")
assert(not pcall(function() TweenInfo.new(1, Enum.EasingStyle.Linear, Enum.EasingDirection.Out, -2) end),
    "RepeatCount below -1 is rejected")
local zeroDurationInfo=TweenInfo.new(0,Enum.EasingStyle.Linear,Enum.EasingDirection.Out,-1)
assert(zeroDurationInfo.Time==0 and zeroDurationInfo.RepeatCount==-1,
    "zero-duration infinite repeat is accepted by TweenInfo; host playback resolves it immediately")
assert(not pcall(function() TweenInfo.new(1, Enum.EasingStyle.Bezier) end),
    "TweenInfo rejects EasingStyle.Bezier as documented")
assert(not pcall(function() TweenInfo.new(1, Enum.EasingStyle.Spring) end),
    "TweenInfo rejects EasingStyle.Spring as documented")
assert(math.abs(TweenService:GetValue(0.5, Enum.EasingStyle.Linear, Enum.EasingDirection.In) - 0.5) < 1e-6)
assert(TweenService:GetValue(-1, Enum.EasingStyle.Linear, Enum.EasingDirection.Out) == 0)
assert(TweenService:GetValue(2, Enum.EasingStyle.Linear, Enum.EasingDirection.Out) == 1)
assert(math.abs(TweenService:GetValue(0.5, Enum.EasingStyle.Quad, Enum.EasingDirection.In) - 0.25) < 1e-6)
assert(math.abs(TweenService:GetValue(0.5, Enum.EasingStyle.Quad, Enum.EasingDirection.Out) - 0.75) < 1e-6)
assert(math.abs(TweenService:GetValue(0.5, Enum.EasingStyle.Quad, Enum.EasingDirection.InOut) - 0.5) < 1e-6)
assert(math.abs(TweenService:GetValue(0.25, Enum.EasingStyle.Sine, Enum.EasingDirection.In)
    - (1-math.cos(math.pi/8))) < 1e-6)
assert(math.abs(TweenService:GetValue(0.25, Enum.EasingStyle.Cubic, Enum.EasingDirection.In)-0.015625) < 1e-6)
assert(math.abs(TweenService:GetValue(0.25, Enum.EasingStyle.Exponential, Enum.EasingDirection.In)-2^(-7.5)) < 1e-6)
assert(math.abs(TweenService:GetValue(0.25,Enum.EasingStyle.Quart,Enum.EasingDirection.In)-0.00390625)<1e-7)
assert(math.abs(TweenService:GetValue(0.25,Enum.EasingStyle.Quint,Enum.EasingDirection.In)-0.0009765625)<1e-7)
assert(math.abs(TweenService:GetValue(0.5,Enum.EasingStyle.Circular,Enum.EasingDirection.In)
    -(1-math.sqrt(0.75)))<1e-6)
assert(math.abs(TweenService:GetValue(0.5,Enum.EasingStyle.Bounce,Enum.EasingDirection.In)-0.234375)<1e-6)
assert(math.abs(TweenService:GetValue(0.5,Enum.EasingStyle.Elastic,Enum.EasingDirection.In)+0.015625)<1e-6)
assert(math.abs(TweenService:GetValue(0.5,Enum.EasingStyle.Back,Enum.EasingDirection.In)+0.0876975)<1e-6)
for _, style in ipairs(Enum.EasingStyle:GetEnumItems()) do
    if style~=Enum.EasingStyle.Bezier and style~=Enum.EasingStyle.Spring then
        for _, direction in ipairs(Enum.EasingDirection:GetEnumItems()) do
            assert(math.abs(TweenService:GetValue(0, style, direction)) < 1e-6,
                "all supported easing combinations start at zero")
            assert(math.abs(TweenService:GetValue(1, style, direction)-1) < 1e-6,
                "all supported easing combinations end at one")
        end
        local easeIn = TweenService:GetValue(0.25, style, Enum.EasingDirection.In)
        local easeOut = TweenService:GetValue(0.75, style, Enum.EasingDirection.Out)
        assert(math.abs(easeIn-(1-easeOut)) < 1e-5,
            "Out is the time-reversed In curve for every supported style")
    end
end
assert(TweenService:GetValue(-math.huge, Enum.EasingStyle.Linear, Enum.EasingDirection.In)==0)
assert(TweenService:GetValue(math.huge, Enum.EasingStyle.Linear, Enum.EasingDirection.Out)==1)
assert(not pcall(function() TweenService:GetValue(0.5, Enum.EasingStyle.Bezier, Enum.EasingDirection.Out) end))
assert(not pcall(function() TweenService:GetValue(0.5, Enum.EasingStyle.Spring, Enum.EasingDirection.Out) end))
assert(not pcall(function() TweenService:GetValue(0.5, Enum.Material.Plastic, Enum.EasingDirection.Out) end))
assert(not pcall(function() TweenService:GetValue(0.5, Enum.EasingStyle.Linear, Enum.Material.Plastic) end))
assert(not pcall(function() TweenService:GetValue(0/0, Enum.EasingStyle.Linear, Enum.EasingDirection.Out) end))

-- SmoothDamp covers all documented Variant inputs: number, Vector2,
-- Vector3 and CFrame. Velocity is returned as state and fed into the next call.
local smoothed, smoothVelocity = TweenService:SmoothDamp(0, 10, 0, 1, math.huge, 0.1)
assert(smoothed > 0 and smoothed < 10 and smoothVelocity > 0)
local smoothedAgain, smoothVelocityAgain = TweenService:SmoothDamp(smoothed, 10, smoothVelocity, 1, math.huge, 0.1)
assert(smoothedAgain > smoothed and smoothedAgain < 10 and smoothVelocityAgain > 0)
local smoothVector, smoothVectorVelocity = TweenService:SmoothDamp(
    Vector3.zero, Vector3.new(10, 0, 0), Vector3.zero, 1, math.huge, 0.1)
assert(smoothVector.X > 0 and smoothVector.X < 10 and smoothVectorVelocity.X > 0)
local smoothVector2, smoothVectorVelocity2 = TweenService:SmoothDamp(
    Vector2.zero, Vector2.new(0, 10), Vector2.zero, 1, math.huge, 0.1)
assert(smoothVector2.Y > 0 and smoothVector2.Y < 10 and smoothVectorVelocity2.Y > 0)
local unchanged, unchangedVelocity = TweenService:SmoothDamp(2, 10, 3, 1, math.huge, 0)
assert(unchanged == 2 and unchangedVelocity == 3, "zero dt leaves SmoothDamp state unchanged")
local stoppedBySpeedLimit,stoppedVelocity=TweenService:SmoothDamp(2,100,0,1,0,0.1)
assert(stoppedBySpeedLimit==2 and stoppedVelocity==0,"maxSpeed zero prevents movement when initial velocity is zero")
local zeroSmooth, zeroSmoothVelocity = TweenService:SmoothDamp(0, 10, 0, 0, math.huge, 0.01)
assert(zeroSmooth > 0 and zeroSmooth < 10 and zeroSmoothVelocity > 0,
    "zero smoothTime is safely clamped to a minimum stable interval")
assert(not pcall(function() TweenService:SmoothDamp(0, 1, 0, -1) end), "negative smoothTime is rejected")
assert(not pcall(function() TweenService:SmoothDamp(0, 1, 0, 1, -1) end), "maxSpeed must be non-negative")
assert(not pcall(function() TweenService:SmoothDamp(0, 1, 0, 1, nil, 0/0) end), "dt must be finite")
assert(not pcall(function() TweenService:SmoothDamp(0, Vector3.one, 0, 1) end), "input value types must match")
assert(not pcall(function() TweenService:SmoothDamp(CFrame.new(0/0,0,0),CFrame.identity,CFrame.identity,1) end),
    "CFrame SmoothDamp rejects non-finite positions")
assert(not pcall(function() TweenService:SmoothDamp(0, 1, Vector3.zero, 1) end),
    "velocity type must match current and target")
local targetCFrame = CFrame.new(10, 3, -2) * CFrame.Angles(0, math.rad(90), 0)
local currentCFrame, cframeVelocity = CFrame.identity, CFrame.identity
local previousPositionError = math.huge
local previousAngleError = math.huge
for _=1,120 do
    currentCFrame,cframeVelocity=TweenService:SmoothDamp(
        currentCFrame,targetCFrame,cframeVelocity,0.35,math.huge,1/60)
    local positionError=(targetCFrame.Position-currentCFrame.Position).Magnitude
    local relative=currentCFrame.Rotation:ToObjectSpace(targetCFrame.Rotation)
    local _,angleError=relative:ToAxisAngle()
    assert(positionError<=previousPositionError+1e-6,"CFrame position damping must converge monotonically")
    assert(angleError<=previousAngleError+1e-6,"CFrame orientation damping must converge monotonically")
    previousPositionError,previousAngleError=positionError,angleError
end
assert(previousPositionError<0.01 and previousAngleError<0.01,
    "CFrame SmoothDamp converges position and orientation")
assert(cframeVelocity._darkzType=="CFrame","CFrame SmoothDamp returns CFrame velocity state")
assert(math.abs(cframeVelocity.RightVector.Magnitude-1)<1e-6
    and math.abs(cframeVelocity.UpVector.Magnitude-1)<1e-6
    and math.abs(cframeVelocity.RightVector:Dot(cframeVelocity.UpVector))<1e-6,
    "CFrame velocity remains a valid orthonormal transform")
local beforeDefaultDt = TweenService:SmoothDamp(0, 10, 0, 0.5, math.huge, 0.125)
DARKZ_STEP(0.125)
local defaultDtValue,defaultDtVelocity=TweenService:SmoothDamp(0, 10, 0, 0.5)
local explicitDtValue,explicitDtVelocity=TweenService:SmoothDamp(0, 10, 0, 0.5, math.huge, 0.125)
assert(defaultDtValue==explicitDtValue and defaultDtVelocity==explicitDtVelocity,
    "omitted dt uses the most recent deterministic host frame delta")
assert(not pcall(function() TweenService:SmoothDamp(0, 1, 0, 1, nil, math.huge) end),
    "positive infinite dt is rejected")

-- Rect and Vector2int16 are among the documented TweenService value types.
local rectA,rectB=Rect.new(0,0,10,20),Rect.new(10,20,30,60)
local rectMid=DARKZ_TWEEN_TEST_INTERPOLATE(rectA,rectB,0.5)
assert(rectMid.Min==Vector2.new(5,10) and rectMid.Max==Vector2.new(20,40))
assert(rectMid.Width==15 and rectMid.Height==30)
assert(not pcall(function() Rect.new(Vector3.zero,Vector2.zero) end),"Rect rejects incompatible constructor types")
local int16A,int16B=Vector2int16.new(0,0),Vector2int16.new(10,20)
local int16Mid=DARKZ_TWEEN_TEST_INTERPOLATE(int16A,int16B,0.5)
assert(int16Mid==Vector2int16.new(5,10))
assert(Vector2int16.new(1.9,-1.1)==Vector2int16.new(1,-2),"Vector2int16 floors constructor components")
assert(Vector2int16.new(32768,-32769)==Vector2int16.new(-32768,32767),"Vector2int16 wraps signed 16-bit overflow")
assert(Vector2int16.new(-5,5)/2==Vector2int16.new(-2,2),
    "Vector2int16 scalar division rounds toward zero")
assert(Vector2int16.new(-5,5)/Vector2int16.new(2,2)==Vector2int16.new(-2,2),
    "Vector2int16 component division rounds toward zero")
assert(not pcall(function() local _=Vector2int16.new(1,0)/Vector2int16.zero end),
    "Vector2int16 rejects division by zero")
assert(not pcall(function() Vector2int16.new(math.huge,0) end),"Vector2int16 rejects non-finite components")

-- Create captures compatible property goals; Play advances only via DARKZ_STEP.
local tweenPart = Instance.new("Part", Workspace)
tweenPart.Transparency = 0
assert(not pcall(function() tweenPart:Play() end),"Tween playback methods reject non-Tween Instances")
assert(not pcall(function() tweenPart:Pause() end),"Tween Pause rejects non-Tween Instances")
assert(not pcall(function() tweenPart:Cancel() end),"Tween Cancel rejects non-Tween Instances")
local tweenCompletedState = nil
local tween = TweenService:Create(tweenPart, TweenInfo.new(2, Enum.EasingStyle.Linear), {Transparency = 1})
assert(tween.ClassName=="Tween" and tween:IsA("Tween") and tween:IsA("TweenBase")
    and tween:IsA("Instance") and tween:IsA("Object"),"Create returns a Tween Instance in the documented class hierarchy")
assert(tween.Name=="Tween" and tween.Parent==nil and tween:GetFullName()=="Tween")
local tweenFolder=Instance.new("Folder")
tween.Parent=tweenFolder
assert(tween:GetFullName()=="Folder.Tween" and tweenFolder:GetChildren()[1]==tween)
tween.Parent=nil
tweenFolder:Destroy()
assert(not pcall(function() Instance.new("Tween") end),"Tween is not directly creatable")
assert(not pcall(function() Instance.new("TweenBase") end),"TweenBase is not directly creatable")
assert(tween.Instance == tweenPart and tween.TweenInfo.Time == 2)
assert(tween.PlaybackState == Enum.PlaybackState.Begin)
assert(tween.Archivable==false and tween:Clone()==nil)
assert(not pcall(function() tween.Instance = Instance.new("Part") end),"Tween.Instance is read-only")
assert(not pcall(function() tween.TweenInfo = TweenInfo.new(4) end),"Tween.TweenInfo is read-only")
assert(not pcall(function() tween.PlaybackState = Enum.PlaybackState.Completed end),"Tween.PlaybackState is read-only")
local playbackSignal=tween:GetPropertyChangedSignal("PlaybackState")
assert(playbackSignal==tween:GetPropertyChangedSignal("PlaybackState"))
local playbackChanges,completedEvents=0,0
playbackSignal:Connect(function() playbackChanges+=1 end)
tween.Completed:Connect(function(state) tweenCompletedState = state; completedEvents+=1 end)
tween:Play()
assert(tween.PlaybackState == Enum.PlaybackState.Playing)
DARKZ_STEP(0.5)
assert(math.abs(tweenPart.Transparency - 0.25) < 1e-6)
tween:Pause()
assert(tween.PlaybackState == Enum.PlaybackState.Paused)
assert(completedEvents==0,"Pause does not fire Completed")
DARKZ_STEP(0.5)
assert(math.abs(tweenPart.Transparency - 0.25) < 1e-6, "paused Tween does not advance")
tween:Play()
DARKZ_STEP(0.5)
assert(math.abs(tweenPart.Transparency - 0.5) < 1e-6, "Play resumes a paused Tween")
tween:Cancel()
assert(tween.PlaybackState == Enum.PlaybackState.Cancelled)
assert(tweenCompletedState == nil,"Tween.Completed expected deferred dispatch; mode="..tostring(DARKZ_SIGNAL_BEHAVIOR)..", state="..tostring(tweenCompletedState))
DARKZ_STEP(0)
assert(tweenCompletedState == Enum.PlaybackState.Cancelled)
assert(math.abs(tweenPart.Transparency - 0.5) < 1e-6, "Cancel does not restore initial property values")
tween:Play()
DARKZ_STEP(2)
assert(tween.PlaybackState == Enum.PlaybackState.Completed and tweenCompletedState == Enum.PlaybackState.Completed)
assert(tweenPart.Transparency == 1)
assert(completedEvents==2 and playbackChanges>=5,"PlaybackState changes and terminal events are emitted")
tween:Play()
DARKZ_STEP(2)
assert(tween.PlaybackState==Enum.PlaybackState.Completed and completedEvents==3,
    "Play after Completed starts a fresh playback")
tween:Destroy()
assert(tween._destroyed and not pcall(function() tween:Play() end),"Destroy turns the Tween into a destroyed Instance")
assert(completedEvents==3,"Destroy after completion does not emit a duplicate Cancelled event")

-- Empty goal dictionaries still create a valid no-op Tween with normal lifecycle.
local emptyTarget=Instance.new("Part")
local emptyTween=TweenService:Create(emptyTarget,TweenInfo.new(0),{})
local emptyCompleted=false
emptyTween.Completed:Connect(function(state) emptyCompleted=state==Enum.PlaybackState.Completed end)
emptyTween:Play()
DARKZ_STEP(0)
assert(emptyCompleted and emptyTween.PlaybackState==Enum.PlaybackState.Completed)
emptyTween:Destroy()
emptyTarget:Destroy()

-- Pause/Play during DelayTime preserves the delay remainder and emits
-- PlaybackState changes without completing the tween.
local delayedTarget=Instance.new("Part")
local delayedTween=TweenService:Create(delayedTarget,
    TweenInfo.new(1,Enum.EasingStyle.Linear,Enum.EasingDirection.Out,0,false,1),
    {Transparency=1})
local delayedStates={}
delayedTween:GetPropertyChangedSignal("PlaybackState"):Connect(function()
    table.insert(delayedStates,delayedTween.PlaybackState)
end)
delayedTween:Play()
assert(delayedTween.PlaybackState==Enum.PlaybackState.Delayed)
DARKZ_STEP(0.4)
delayedTween:Pause()
assert(delayedTween.PlaybackState==Enum.PlaybackState.Paused)
DARKZ_STEP(2)
assert(delayedTween.PlaybackState==Enum.PlaybackState.Paused and delayedTarget.Transparency==0)
delayedTween:Play()
assert(delayedTween.PlaybackState==Enum.PlaybackState.Delayed)
DARKZ_STEP(0.59)
assert(delayedTween.PlaybackState==Enum.PlaybackState.Delayed and delayedTarget.Transparency==0)
DARKZ_STEP(0.01)
assert(delayedTween.PlaybackState==Enum.PlaybackState.Playing)
DARKZ_STEP(1)
assert(delayedTween.PlaybackState==Enum.PlaybackState.Completed and delayedTarget.Transparency==1)
assert(table.find(delayedStates,Enum.PlaybackState.Paused)~=nil)
delayedTween:Destroy()
delayedTarget:Destroy()

-- A Tween started by a task resumed during this step starts at the new
-- scheduler timestamp; it does not consume the dt that preceded its Play().
local taskTweenPart = Instance.new("Part", Workspace)
local taskTween = TweenService:Create(taskTweenPart, TweenInfo.new(1, Enum.EasingStyle.Linear),
    {Transparency = 1})
task.spawn(function() taskTween:Play() end)
DARKZ_STEP(0.5)
assert(taskTween.PlaybackState == Enum.PlaybackState.Playing and taskTweenPart.Transparency == 0)
DARKZ_STEP(0.5)
assert(math.abs(taskTweenPart.Transparency - 0.5) < 1e-6)
DARKZ_STEP(0.5)
assert(taskTween.PlaybackState == Enum.PlaybackState.Completed and taskTweenPart.Transparency == 1)
taskTween:Destroy()
taskTweenPart:Destroy()

-- TweenService interpolates the documented value-type subset without a
-- renderer: Color3, CFrame, UDim2, EnumItem and boolean endpoint values.
local typedPart = Instance.new("Part", Workspace)
typedPart.Color = Color3.new(0, 0, 0)
local typedFrame = Instance.new("Frame")
local typedImage = Instance.new("ImageLabel")
local typedPadding = Instance.new("UIPadding")
local typedVector3 = Instance.new("Vector3Value")
local typedInfo = TweenInfo.new(2, Enum.EasingStyle.Linear)
local typedTween = TweenService:Create(typedPart, typedInfo, {
    Color = Color3.new(1, 0, 0),
    CFrame = CFrame.new(10, 0, 0),
    Material = Enum.Material.Metal,
    Anchored = true,
})
local frameTween = TweenService:Create(typedFrame, typedInfo, {
    Size = UDim2.fromOffset(200, 100),
})
local imageRectTween = TweenService:Create(typedImage, typedInfo, {
    ImageRectOffset = Vector2.new(20, 40),
    ImageRectSize = Vector2.new(80, 60),
})
local paddingTween = TweenService:Create(typedPadding, typedInfo, {
    PaddingLeft = UDim.new(1, 20),
})
local vector3Tween = TweenService:Create(typedVector3, typedInfo, {
    Value = Vector3.new(10, 20, 30),
})
typedTween:Play()
frameTween:Play()
imageRectTween:Play()
paddingTween:Play()
vector3Tween:Play()
DARKZ_STEP(1)
assert(typedPart.Color == Color3.new(0.5, 0, 0))
assert(typedPart.CFrame.Position == Vector3.new(5, 0, 0))
assert(typedPart.Material == Enum.Material.Plastic and typedPart.Anchored == false)
assert(typedFrame.Size.X.Offset == 100 and typedFrame.Size.Y.Offset == 50)
assert(typedImage.ImageRectOffset==Vector2.new(10,20) and typedImage.ImageRectSize==Vector2.new(40,30))
assert(typedPadding.PaddingLeft.Scale==0.5 and typedPadding.PaddingLeft.Offset==10)
assert(typedVector3.Value==Vector3.new(5,10,15))
DARKZ_STEP(1)
assert(typedPart.Color == Color3.new(1, 0, 0))
assert(typedPart.CFrame.Position == Vector3.new(10, 0, 0))
assert(typedPart.Material == Enum.Material.Metal and typedPart.Anchored == true)
assert(typedFrame.Size.X.Offset == 200 and typedFrame.Size.Y.Offset == 100)
assert(typedImage.ImageRectOffset==Vector2.new(20,40) and typedImage.ImageRectSize==Vector2.new(80,60))
assert(typedPadding.PaddingLeft.Scale==1 and typedPadding.PaddingLeft.Offset==20)
assert(typedVector3.Value==Vector3.new(10,20,30))

-- Back easing overshoots continuous numeric properties, but discrete
-- boolean/EnumItem goals switch only at the actual end of a cycle.
local discretePart=Instance.new("Part")
local discreteTween=TweenService:Create(discretePart,
    TweenInfo.new(1,Enum.EasingStyle.Back,Enum.EasingDirection.Out),
    {Position=Vector3.new(10,0,0),Anchored=true,Material=Enum.Material.Metal})
discreteTween:Play()
DARKZ_STEP(0.5)
assert(discretePart.Position.X>10,"continuous Vector3 goal follows Back overshoot")
assert(discretePart.Anchored==false and discretePart.Material==Enum.Material.Plastic,
    "boolean and EnumItem goals do not switch on easing overshoot")
DARKZ_STEP(0.5)
assert(discretePart.Position==Vector3.new(10,0,0))
assert(discretePart.Anchored==true and discretePart.Material==Enum.Material.Metal)
discreteTween:Destroy()
discretePart:Destroy()

-- CFrame tweens extrapolate Back overshoot while bounded numeric properties
-- remain within their documented descriptor ranges instead of cancelling.
local overshootPart=Instance.new("Part")
local overshootGoalCFrame=CFrame.new(10,0,0)*CFrame.Angles(0,math.pi/2,0)
local overshootTween=TweenService:Create(overshootPart,
    TweenInfo.new(1,Enum.EasingStyle.Back,Enum.EasingDirection.Out),
    {CFrame=overshootGoalCFrame,Transparency=1})
overshootTween:Play()
DARKZ_STEP(0.5)
assert(overshootPart.Position.X>10,"CFrame tween preserves Back translation extrapolation")
local rotationAxis,rotationOvershoot= (overshootGoalCFrame.Rotation:ToObjectSpace(overshootPart.CFrame.Rotation)):ToAxisAngle()
assert(rotationOvershoot>0.01,"CFrame tween preserves Back rotational extrapolation")
assert(overshootPart.Transparency==1,"bounded Transparency is clamped during easing overshoot")
assert(overshootTween.PlaybackState==Enum.PlaybackState.Playing,
    "bounded property overshoot does not cancel the tween")
DARKZ_STEP(0.5)
assert(overshootTween.PlaybackState==Enum.PlaybackState.Completed)
assert((overshootPart.Position-overshootGoalCFrame.Position).Magnitude<1e-5)
local finalRelativeRotation=overshootPart.CFrame.Rotation:ToObjectSpace(overshootGoalCFrame.Rotation)
local _,finalRotationError=finalRelativeRotation:ToAxisAngle()
assert(finalRotationError<1e-5 and overshootPart.Transparency==1,
    "CFrame reaches the requested endpoint within numeric tolerance")
overshootTween:Destroy()
overshootPart:Destroy()

local sizeOvershootPart=Instance.new("Part")
sizeOvershootPart.Size=Vector3.one
local sizeOvershootTween=TweenService:Create(sizeOvershootPart,
    TweenInfo.new(1,Enum.EasingStyle.Back,Enum.EasingDirection.Out),
    {Size=Vector3.zero})
sizeOvershootTween:Play()
DARKZ_STEP(0.5)
assert(sizeOvershootPart.Size.X>=0 and sizeOvershootPart.Size.Y>=0 and sizeOvershootPart.Size.Z>=0)
assert(sizeOvershootTween.PlaybackState==Enum.PlaybackState.Playing,
    "BasePart.Size easing overshoot clamps instead of cancelling")
DARKZ_STEP(0.5)
assert(sizeOvershootTween.PlaybackState==Enum.PlaybackState.Completed and sizeOvershootPart.Size==Vector3.zero)
assert(not pcall(function()
    TweenService:Create(sizeOvershootPart,TweenInfo.new(1),{Size=Vector3.new(-1,1,1)})
end),"Create rejects negative BasePart.Size goal components")
sizeOvershootTween:Destroy()
sizeOvershootPart:Destroy()

-- Zero duration with an infinite repeat is finite in the headless host: no
-- scheduler time exists to advance another cycle, so the endpoint is applied once.
local zeroDurationPart=Instance.new("Part")
local zeroDurationTween=TweenService:Create(zeroDurationPart,zeroDurationInfo,{Transparency=1})
zeroDurationTween:Play()
DARKZ_STEP(0)
assert(zeroDurationTween.PlaybackState==Enum.PlaybackState.Completed
    and zeroDurationPart.Transparency==1)
zeroDurationTween:Destroy()
zeroDurationPart:Destroy()

typedTween:Destroy()
frameTween:Destroy()
imageRectTween:Destroy()
paddingTween:Destroy()
vector3Tween:Destroy()
typedPart:Destroy()
typedFrame:Destroy()
typedImage:Destroy()
typedPadding:Destroy()
typedVector3:Destroy()

-- Delay, repeat and reverse semantics, including a large step crossing a cycle.
local reversePart = Instance.new("Part", Workspace)
local reverseTween = TweenService:Create(reversePart,
    TweenInfo.new(1, Enum.EasingStyle.Linear, Enum.EasingDirection.Out, 1, true, 0.5),
    {Transparency = 1})
reverseTween:Play()
assert(reverseTween.PlaybackState == Enum.PlaybackState.Delayed)
DARKZ_STEP(0.5)
assert(reverseTween.PlaybackState == Enum.PlaybackState.Playing and reversePart.Transparency == 0)
DARKZ_STEP(0.5)
assert(math.abs(reversePart.Transparency - 0.5) < 1e-6)
DARKZ_STEP(0.5)
assert(reversePart.Transparency == 1)
DARKZ_STEP(0.5)
assert(math.abs(reversePart.Transparency - 0.5) < 1e-6)
DARKZ_STEP(0.5)
assert(reverseTween.PlaybackState == Enum.PlaybackState.Completed and reversePart.Transparency == 0)

-- RepeatCount=-1 remains active until explicitly cancelled; finite time steps
-- continue to advance/reverse the loop without exhausting a fixed repeat count.
local loopingPart=Instance.new("Part")
local loopingTween=TweenService:Create(loopingPart,
    TweenInfo.new(0.25,Enum.EasingStyle.Linear,Enum.EasingDirection.In,-1,true),
    {Transparency=1})
local loopingCompletedState=nil
loopingTween.Completed:Connect(function(state) loopingCompletedState=state end)
loopingTween:Play()
for _=1,20 do DARKZ_STEP(0.25) end
assert(loopingTween.PlaybackState==Enum.PlaybackState.Playing and loopingCompletedState==nil,
    "infinite repeats remain playing until cancellation")
loopingTween:Cancel()
assert(loopingTween.PlaybackState==Enum.PlaybackState.Cancelled and loopingCompletedState==nil,
    "Tween.Completed cancellation callback is deferred")
DARKZ_STEP(0)
assert(loopingCompletedState==Enum.PlaybackState.Cancelled)
loopingTween:Destroy()
loopingPart:Destroy()

-- A newer Tween cancels an active Tween that writes the same target property.
local conflictPart = Instance.new("Part", Workspace)
local firstConflictState = nil
local firstConflict = TweenService:Create(conflictPart, TweenInfo.new(2, Enum.EasingStyle.Linear),
    {Position = Vector3.new(10, 0, 0)})
firstConflict.Completed:Connect(function(state) firstConflictState = state end)
local secondConflict = TweenService:Create(conflictPart, TweenInfo.new(1, Enum.EasingStyle.Linear),
    {Position = Vector3.new(-10, 0, 0)})
firstConflict:Play()
DARKZ_STEP(0.5)
secondConflict:Play()
assert(firstConflict.PlaybackState == Enum.PlaybackState.Cancelled)
assert(firstConflictState == nil,"conflicting Tween cancellation callback is deferred")
DARKZ_STEP(0)
assert(firstConflictState == Enum.PlaybackState.Cancelled)
DARKZ_STEP(1)
assert(secondConflict.PlaybackState == Enum.PlaybackState.Completed)
assert(conflictPart.Position == Vector3.new(-10, 0, 0))

-- Invalid goals and unsupported value types fail rather than silently no-op.
assert(not pcall(function() TweenService:Create(tweenPart, TweenInfo.new(), {NotAProperty = 1}) end))
assert(not pcall(function() TweenService:Create(tweenPart, TweenInfo.new(), {NotAProperty = 1}) end))
assert(not pcall(function() TweenService:Create(tweenPart, TweenInfo.new(), {Name = "not tweenable"}) end))
assert(not pcall(function() TweenService:Create(tweenPart, TweenInfo.new(), {Transparency = "opaque"}) end))
local destroyTarget = Instance.new("Part", Workspace)
local destroyTween = TweenService:Create(destroyTarget, TweenInfo.new(10), {Transparency = 1})
destroyTween:Play()
destroyTarget:Destroy()
assert(destroyTween.PlaybackState == Enum.PlaybackState.Cancelled,
    "destroying a tween target cancels its active tweens")
tween:Destroy()
reverseTween:Destroy()
firstConflict:Destroy()
secondConflict:Destroy()
destroyTween:Destroy()
tweenPart:Destroy()
reversePart:Destroy()
conflictPart:Destroy()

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
assert(boundAdded == 0)
DARKZ_STEP(0)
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
assert(boundChanged == 0 and ContextActionService:GetBoundActionInfo("DARKZ_TEST_ACTION").priorityLevel == 50)
DARKZ_STEP(0)
assert(boundChanged == 1)
assert(DARKZ_FIRE_CONTEXT_ACTION("DARKZ_TEST_ACTION", Enum.UserInputState.Begin, "synthetic-input")
    == Enum.ContextActionResult.Pass)
assert(actionCalls == 1, "re-binding replaces the original callback")
ContextActionService:UnbindAction("DARKZ_TEST_ACTION")
ContextActionService:UnbindAction("DARKZ_TEST_ACTION")
assert(boundRemoved == 0 and ContextActionService:GetBoundActionInfo("DARKZ_TEST_ACTION") == nil)
DARKZ_STEP(0)
assert(boundRemoved == 1)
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
