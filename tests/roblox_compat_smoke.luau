print("DARKZ Runtime Build 003 compatibility tests")
assert(DARKZ_CAPABILITIES.LuauVM)
assert(DARKZ_CAPABILITIES.BindableEvent and DARKZ_CAPABILITIES.BindableFunction)
assert(DARKZ_CAPABILITIES.ClassPropertyValidation and DARKZ_CAPABILITIES.Enum)
assert(DARKZ_CAPABILITIES.CFrameMath and DARKZ_CAPABILITIES.ModuleScripts)
assert(DARKZ_CAPABILITIES.MemoryLimit and DARKZ_CAPABILITIES.ExecutionTimeLimit)

-- Instance hierarchy, class inheritance, properties and events.
local root=game:GetService("Workspace")
local folder=Instance.new("Folder")
folder.Name="RuntimeRoot"
folder.Parent=root
local part=Instance.new("Part")
part.Parent=folder
assert(part:IsA("BasePart") and part:IsA("PVInstance") and part:IsA("Instance"))
assert(part:IsDescendantOf(root))
assert(root:FindFirstChild("Part",true)==part)
assert(part.Transparency==0 and part.Anchored==false)
part.Transparency=0.5
part.Material=Enum.Material.Neon
assert(part.Material==Enum.Material.Neon)
local invalidPropertyOk=pcall(function() part.UnknownRobloxProperty=10 end)
assert(not invalidPropertyOk,"unknown properties must be rejected")
local invalidValueOk=pcall(function() part.Transparency=2 end)
assert(not invalidValueOk,"Transparency must be range checked")
part.Anchored="yes"
assert(part.Anchored==true,"Roblox boolean properties coerce non-false values to true")
part.Anchored=false
assert(part.Anchored==false,"boolean property can be reset to false")
local added=0
local connection=folder.ChildAdded:Connect(function(child) assert(child.ClassName=="Folder"); added+=1 end)
local nested=Instance.new("Folder")
nested.Parent=folder
assert(added==0,"ChildAdded uses deferred signal dispatch")
DARKZ_STEP(0)
assert(added==1)
connection:Disconnect()
local propertyChanges=0
part:GetPropertyChangedSignal("Transparency"):Connect(function() propertyChanges+=1 end)
part.Transparency=0.25
assert(propertyChanges==0,"property change signals use deferred dispatch")
DARKZ_STEP(0)
assert(propertyChanges==1)
part:SetAttribute("Purpose","test")
assert(part:GetAttribute("Purpose")=="test")
assert(part:GetAttributes().Purpose=="test")
assert(#folder:GetDescendants()==2)
local cloned=folder:Clone()
assert(cloned.Name==folder.Name and #cloned:GetChildren()==2)
cloned:Destroy()
assert(#cloned:GetChildren()==0)

-- BindableEvent and BindableFunction.
local bindableEvent=Instance.new("BindableEvent")
local eventValue=0
bindableEvent.Event:Connect(function(value) eventValue=value end)
bindableEvent:Fire(73)
assert(eventValue==0,"BindableEvent callbacks are deferred")
DARKZ_STEP(0)
assert(eventValue==73)
local bindableFunction=Instance.new("BindableFunction")
bindableFunction.OnInvoke=function(a,b) return a+b,"ok" end
local sum,status=bindableFunction:Invoke(19,23)
assert(sum==42 and status=="ok")

-- Enum API and typed enum validation.
assert(tostring(Enum.Material.Neon)=="Enum.Material.Neon")
assert(Enum.Material:GetName()=="Material")
assert(#Enum.Material:GetEnumItems()>=10)
assert(Enum.KeyCode.Space.Value>=0)
local enumTypeOk=pcall(function() part.Material=Enum.Font.Gotham end)
assert(not enumTypeOk)

-- Vector and CFrame mathematics.
local v=Vector3.new(1,2,3)+Vector3.new(4,5,6)
assert(v.X==5 and v.Y==7 and v.Z==9)
assert(math.abs(Vector3.new(3,4,0).Magnitude-5)<1e-6)
assert(Vector3.xAxis:Cross(Vector3.yAxis)==Vector3.zAxis)
assert(Color3.fromRGB(255,128,0).R==1)
assert(UDim2.fromOffset(12,24).X.Offset==12)
local cf=CFrame.new(10,0,0)*CFrame.Angles(0,math.pi/2,0)
local world=cf*Vector3.new(0,0,-1)
assert(math.abs(world.X-9)<1e-5)
local recovered=cf:Inverse()*world
assert(recovered:FuzzyEq(Vector3.new(0,0,-1),1e-5))
local midpoint=CFrame.new(0,0,0):Lerp(CFrame.new(10,0,0),0.5)
assert(math.abs(midpoint.Position.X-5)<1e-5)
local lx,ly,lz=CFrame.Angles(0.2,0.3,0.4):ToEulerAnglesXYZ()
assert(math.abs(lx-0.2)<1e-5 and math.abs(ly-0.3)<1e-5 and math.abs(lz-0.4)<1e-5)
local yx,yY,yz=CFrame.fromOrientation(0.2,0.3,0.4):ToEulerAnglesYXZ()
assert(math.abs(yx-0.2)<1e-5 and math.abs(yY-0.3)<1e-5 and math.abs(yz-0.4)<1e-5)
local axis,angle=CFrame.fromAxisAngle(Vector3.yAxis,0.75):ToAxisAngle()
assert(math.abs(axis.Y-1)<1e-5 and math.abs(angle-0.75)<1e-5)
assert(CFrame.Angles(0.2,0.3,0.4):Orthonormalize().LookVector.Magnitude>0.99)

-- ModuleScript loading, return values and require cache.
local module=Instance.new("ModuleScript")
module.Name="MathModule"
module.Source="return {Answer=40+2, Label='loaded'}"
local moduleA=require(module)
local moduleB=require(module)
assert(moduleA==moduleB and moduleA.Answer==42 and moduleA.Label=="loaded")
local scriptTarget=Instance.new("Folder")
scriptTarget.Parent=game:GetService("ReplicatedStorage")
local scriptObject=Instance.new("Script")
scriptObject.Source="script.Parent:SetAttribute('ScriptRuns', (script.Parent:GetAttribute('ScriptRuns') or 0) + 1)"
scriptObject.Parent=scriptTarget
DARKZ_RUN_SCRIPT(scriptObject)
DARKZ_STEP(0)
assert(scriptTarget:GetAttribute("ScriptRuns")==1)
scriptTarget:Destroy()

-- Deterministic cooperative scheduler and cancellation.
local order={}
local pendingBefore=DARKZ_PENDING_TASKS()
task.spawn(function() table.insert(order,"spawn"); task.wait(0.25); table.insert(order,"wake") end)
task.delay(0.5,function() table.insert(order,"delay") end)
local cancelled=task.delay(5,function() table.insert(order,"cancelled") end)
assert(DARKZ_PENDING_TASKS()==pendingBefore+3,"three new tasks must be queued")
task.cancel(cancelled)
assert(DARKZ_PENDING_TASKS()==pendingBefore+2,"cancelling a delayed task removes exactly one queue item")
DARKZ_STEP(0)
assert(order[1]=="spawn")
DARKZ_STEP(0.25)
assert(order[2]=="wake")
DARKZ_STEP(0.25)
assert(order[3]=="delay" and #order==3)
-- Build 004: deeper Instance query, attribute and destruction semantics.
assert(game:IsA("DataModel") and game:IsA("Instance"))
assert(game:GetService("Workspace")==root and root.Parent==game)
assert(game:IsLoaded()==true)
local attrChanges=0
part:GetAttributeChangedSignal("Mode"):Connect(function() attrChanges+=1 end)
part:SetAttribute("Mode","A")
part:SetAttribute("Mode","A") -- equal writes do not emit duplicate changes
part:SetAttribute("Mode","B")
assert(attrChanges==0,"attribute signals use deferred dispatch")
DARKZ_STEP(0)
assert(attrChanges==2)
assert(part:FindFirstAncestor("RuntimeRoot")==folder)
assert(part:FindFirstAncestorOfClass("Folder")==folder)
assert(part:FindFirstAncestorWhichIsA("Model")==root)
assert(folder:IsAncestorOf(part) and not part:IsAncestorOf(folder))
assert(part:GetRoot()==game)
local nonArchivable=Instance.new("Folder")
nonArchivable.Name="Transient"
nonArchivable.Archivable=false
nonArchivable.Parent=folder
local archivableClone=folder:Clone()
assert(archivableClone:FindFirstChild("Transient")==nil)
archivableClone:Destroy()
local destroyingCount=0
local destroyingConnection=nested.Destroying:Connect(function() destroyingCount+=1 end)
nested:Destroy()
nested:Destroy()
assert(destroyingCount==1,"Destroying is delivered before teardown disconnects listeners")
DARKZ_STEP(0)
assert(nested.Parent==nil and #nested:GetChildren()==0)
assert(not pcall(function() nested.Parent=folder end))
destroyingConnection:Disconnect()
local closeCalled=0
game:BindToClose(function() closeCalled+=1 end)
DARKZ_SHUTDOWN()
assert(closeCalled==1)
folder:Destroy()
assert(#root:GetChildren()==0)

print("PASS: Instance hierarchy, property validation, attributes and signals")
print("PASS: BindableEvent, BindableFunction, Enum and CFrame mathematics")
print("PASS: ModuleScript cache, Script execution, task scheduling and cancellation")
