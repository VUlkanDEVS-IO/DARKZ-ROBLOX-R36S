-- DARKZ Runtime: offline Luau compatibility layer.
-- This models selected APIs; it is not the proprietary Roblox engine.
DARKZ_SIGNAL_BEHAVIOR = "deferred"
local function safeWarn(message)
    if type(warn) == "function" then warn("[DARKZ] " .. tostring(message)) else print("[DARKZ] " .. tostring(message)) end
end

-- Signals -------------------------------------------------------------------
local enqueueSignalWaiter
local enqueueSignalCallback
local cloneBindableArgs
local signalWaitConnections=setmetatable({}, {__mode="k"})
local Signal = {}
Signal.__index = Signal
function Signal.new(debugName)
    return setmetatable({_connections = {}, _destroyed = false, _firing = 0, _debugName=debugName}, Signal)
end
function Signal.__tostring(self)
    return "Signal "..tostring(self._debugName or "")
end
function Signal:Connect(callback)
    assert(type(callback) == "function", "Connect expects a function")
    assert(not self._destroyed, "cannot connect to a destroyed signal")
    local connection = {Connected = true, _signal = self, _callback = callback}
    function connection:Disconnect()
        if not self.Connected then return end
        self.Connected = false
        local listeners = self._signal._connections
        for i = #listeners, 1, -1 do
            if listeners[i] == self then table.remove(listeners, i); break end
        end
    end
    table.insert(self._connections, connection)
    return connection
end
function Signal:Once(callback)
    assert(type(callback) == "function", "Once expects a function")
    local connection
    connection = self:Connect(function(...)
        connection:Disconnect()
        callback(...)
    end)
    return connection
end
function Signal:Fire(...)
    if self._destroyed then return end
    local snapshot=table.clone(self._connections)
    local args=table.pack(...)
    if self._bindable and cloneBindableArgs then cloneBindableArgs(args) end -- validate before queuing any listener
    self._firing+=1
    local dispatch={}
    -- Snapshot each Bindable listener's independent argument copy at Fire
    -- time, not later when the deferred scheduler gets to the callback.
    for index=#snapshot,1,-1 do
        local connection=snapshot[index]
        if connection.Connected then
            local callbackArgs=(self._bindable and cloneBindableArgs) and cloneBindableArgs(args) or args
            if DARKZ_SIGNAL_BEHAVIOR=="immediate" then
                local ok,err=pcall(connection._callback,table.unpack(callbackArgs,1,callbackArgs.n))
                if not ok then safeWarn("signal callback failed: "..tostring(err)) end
            else
                table.insert(dispatch,{connection=connection,args=callbackArgs})
            end
        end
    end
    if DARKZ_SIGNAL_BEHAVIOR~="immediate" and #dispatch>0 then
        if enqueueSignalCallback then
            enqueueSignalCallback(dispatch)
        else
            for _,entry in ipairs(dispatch) do
                if entry.connection.Connected then
                    local ok,err=pcall(entry.connection._callback,table.unpack(entry.args,1,entry.args.n))
                    if not ok then safeWarn("signal callback failed: "..tostring(err)) end
                end
            end
        end
    end
    self._firing-=1
end
function Signal:Wait()
    local thread, isMain = coroutine.running()
    assert(thread and not isMain, "Signal:Wait must run in a coroutine")
    local connection
    connection = self:Connect(function(...)
        connection:Disconnect()
        signalWaitConnections[thread]=nil
        local args = table.pack(...)
        if enqueueSignalWaiter then enqueueSignalWaiter(thread,args) end
    end)
    signalWaitConnections[thread]=connection
    return coroutine.yield()
end
function Signal:DisconnectAll()
    local snapshot = table.clone(self._connections)
    for _, connection in ipairs(snapshot) do connection:Disconnect() end
end
function Signal:Destroy()
    if self._destroyed then return end
    self:DisconnectAll()
    self._destroyed = true
end

-- Value types ---------------------------------------------------------------
local function isType(value, typeName)
    return type(value) == "table" and rawget(value, "_darkzType") == typeName
end
local function bindableKeyString(key)
    local keyType=type(key)
    if keyType=="string" then return key end
    if keyType=="boolean" then error("Invalid table key type used",0) end
    if keyType=="number" then
        if key==math.huge or key==-math.huge or key~=key
            or key>=9223372036854775808 or key< -9223372036854775808 then
            return "-9223372036854775808"
        end
        return tostring(math.modf(key))
    end
    if keyType=="function" then return "<Function> ("..tostring(key)..")" end
    if keyType=="table" then
        local darkzType=rawget(key,"_darkzType")
        if darkzType=="Vector3" then return "<Vector3> ("..tostring(key)..")" end
        if darkzType=="CFrame" then return "<CoordinateFrame> ("..tostring(key)..")" end
        if darkzType=="BrickColor" then return "<int> ("..tostring(key)..")" end
        if darkzType=="EnumItem" then return "<token> ("..tostring(key)..")" end
        if rawget(key,"_properties") then return "<Instance> ("..tostring(key.Name)..")" end
        return "<Table> ("..tostring(key)..")"
    end
    error("Invalid table key type used",0)
end
local function cloneBindableValue(value,stack)
    if type(value)=="thread" then return nil end
    if type(value)~="table" or rawget(value,"_darkzType")~=nil or rawget(value,"_properties")~=nil then return value end
    if stack[value] then error("tables cannot be cyclic",0) end
    stack[value]=true
    local copy={}
    local length=#value
    if length>0 then
        for index=1,length do
            local item=rawget(value,index)
            if item~=nil then copy[index]=cloneBindableValue(item,stack) end
        end
    else
        for key,item in pairs(value) do
            copy[bindableKeyString(key)]=cloneBindableValue(item,stack)
        end
    end
    stack[value]=nil
    return copy
end
cloneBindableArgs=function(args)
    local result={n=args.n}
    local stack={}
    for index=1,args.n do result[index]=cloneBindableValue(args[index],stack) end
    return result
end

local function float32(value)
    if type(value)~="number" or value==0 or value~=value or value==math.huge or value==-math.huge then return value end
    local magnitude=math.abs(value)
    local exponent=math.floor(math.log(magnitude)/math.log(2))
    local quantum=2^(math.max(exponent,-126)-23)
    return (value<0 and -1 or 1)*math.floor(magnitude/quantum+0.5)*quantum
end
local Vector2 = {}
local Vector2Mt = {}
function Vector2.new(x, y)
    return setmetatable({_darkzType="Vector2", X=float32(x or 0), Y=float32(y or 0)}, Vector2Mt)
end
function Vector2Mt.__index(v, key)
    if key == "Magnitude" then return math.sqrt(v.X*v.X + v.Y*v.Y) end
    if key == "Unit" then local m = math.sqrt(v.X*v.X+v.Y*v.Y); return m == 0 and Vector2.new() or Vector2.new(v.X/m,v.Y/m) end
    return Vector2[key]
end
function Vector2.Dot(a,b) return a.X*b.X+a.Y*b.Y end
function Vector2:Lerp(b,t) return Vector2.new(self.X+(b.X-self.X)*t,self.Y+(b.Y-self.Y)*t) end
function Vector2:FuzzyEq(b,epsilon) epsilon=epsilon or 1e-5; return math.abs(self.X-b.X)<=epsilon and math.abs(self.Y-b.Y)<=epsilon end
Vector2Mt.__add=function(a,b) return Vector2.new(a.X+b.X,a.Y+b.Y) end
Vector2Mt.__sub=function(a,b) return Vector2.new(a.X-b.X,a.Y-b.Y) end
Vector2Mt.__unm=function(a) return Vector2.new(-a.X,-a.Y) end
Vector2Mt.__mul=function(a,b) if type(a)=="number" then a,b=b,a end; if type(b)=="number" then return Vector2.new(a.X*b,a.Y*b) end; return Vector2.new(a.X*b.X,a.Y*b.Y) end
Vector2Mt.__div=function(a,b) if type(b)=="number" then return Vector2.new(a.X/b,a.Y/b) end; return Vector2.new(a.X/b.X,a.Y/b.Y) end
Vector2Mt.__eq=function(a,b) return a.X==b.X and a.Y==b.Y end
Vector2Mt.__tostring=function(a) return string.format("%.6g, %.6g",a.X,a.Y) end
Vector2.zero=Vector2.new(0,0); Vector2.one=Vector2.new(1,1)

local Vector2int16 = {}
local Vector2int16Mt = {}
local function toInt16(value)
    assert(type(value)=="number" and value==value and value~=math.huge and value~=-math.huge,
        "Vector2int16 components must be finite numbers")
    local integer=math.floor(value)
    return ((integer+32768)%65536)-32768
end
function Vector2int16.new(x,y)
    return setmetatable({_darkzType="Vector2int16",X=toInt16(x or 0),Y=toInt16(y or 0)},Vector2int16Mt)
end
function Vector2int16:Lerp(goal,alpha)
    assert(isType(goal,"Vector2int16"),"Vector2int16:Lerp expects Vector2int16")
    return Vector2int16.new(self.X+(goal.X-self.X)*alpha,self.Y+(goal.Y-self.Y)*alpha)
end
Vector2int16Mt.__index=function(value,key)
    if key=="x" then return value.X elseif key=="y" then return value.Y end
    return Vector2int16[key]
end
Vector2int16Mt.__add=function(a,b) return Vector2int16.new(a.X+b.X,a.Y+b.Y) end
Vector2int16Mt.__sub=function(a,b) return Vector2int16.new(a.X-b.X,a.Y-b.Y) end
Vector2int16Mt.__mul=function(a,b)
    if type(a)=="number" then a,b=b,a end
    if type(b)=="number" then return Vector2int16.new(a.X*b,a.Y*b) end
    assert(isType(b,"Vector2int16"),"Vector2int16 multiplication expects a number or Vector2int16")
    return Vector2int16.new(a.X*b.X,a.Y*b.Y)
end
local function truncateTowardZero(value)
    return value<0 and math.ceil(value) or math.floor(value)
end
Vector2int16Mt.__div=function(a,b)
    if type(b)=="number" then
        assert(b~=0,"Vector2int16 division by zero")
        return Vector2int16.new(truncateTowardZero(a.X/b),truncateTowardZero(a.Y/b))
    end
    assert(isType(b,"Vector2int16") and b.X~=0 and b.Y~=0,"Vector2int16 division expects non-zero Vector2int16")
    return Vector2int16.new(truncateTowardZero(a.X/b.X),truncateTowardZero(a.Y/b.Y))
end
Vector2int16Mt.__eq=function(a,b) return a.X==b.X and a.Y==b.Y end
Vector2int16Mt.__tostring=function(a) return string.format("%d, %d",a.X,a.Y) end
Vector2int16.zero=Vector2int16.new(0,0)

local Vector3 = {}
local Vector3Mt = {}
function Vector3.new(x,y,z) return setmetatable({_darkzType="Vector3",_x=float32(x or 0),_y=float32(y or 0),_z=float32(z or 0)},Vector3Mt) end
function Vector3Mt.__index(v,key)
    if key=="X" then return rawget(v,"_x") end
    if key=="Y" then return rawget(v,"_y") end
    if key=="Z" then return rawget(v,"_z") end
    if key=="Magnitude" then return math.sqrt(v.X*v.X+v.Y*v.Y+v.Z*v.Z) end
    if key=="Unit" then local m=math.sqrt(v.X*v.X+v.Y*v.Y+v.Z*v.Z); return m==0 and Vector3.new() or Vector3.new(v.X/m,v.Y/m,v.Z/m) end
    local member=Vector3[key]
    if member~=nil then return member end
    error(tostring(key).." is not a valid member of Vector3",0)
end
Vector3Mt.__newindex=function(_,key,_) error(tostring(key).." cannot be assigned to",0) end
function Vector3.Dot(a,b)
    if not isType(b,"Vector3") then error("invalid argument #2 (Vector3 expected, got "..typeof(b)..")",0) end
    return a.X*b.X+a.Y*b.Y+a.Z*b.Z
end
function Vector3.Cross(a,b) return Vector3.new(a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X) end
function Vector3:Lerp(b,t) return Vector3.new(self.X+(b.X-self.X)*t,self.Y+(b.Y-self.Y)*t,self.Z+(b.Z-self.Z)*t) end
function Vector3:FuzzyEq(b,e) e=e or 1e-5; return math.abs(self.X-b.X)<=e and math.abs(self.Y-b.Y)<=e and math.abs(self.Z-b.Z)<=e end
function Vector3.Min(a,b) return Vector3.new(math.min(a.X,b.X),math.min(a.Y,b.Y),math.min(a.Z,b.Z)) end
function Vector3.Max(a,b) return Vector3.new(math.max(a.X,b.X),math.max(a.Y,b.Y),math.max(a.Z,b.Z)) end
Vector3Mt.__add=function(a,b) return Vector3.new(a.X+b.X,a.Y+b.Y,a.Z+b.Z) end
Vector3Mt.__sub=function(a,b) return Vector3.new(a.X-b.X,a.Y-b.Y,a.Z-b.Z) end
Vector3Mt.__unm=function(a) return Vector3.new(-a.X,-a.Y,-a.Z) end
Vector3Mt.__mul=function(a,b) if type(a)=="number" then a,b=b,a end; if type(b)=="number" then return Vector3.new(a.X*b,a.Y*b,a.Z*b) end; return Vector3.new(a.X*b.X,a.Y*b.Y,a.Z*b.Z) end
Vector3Mt.__div=function(a,b) if type(b)=="number" then return Vector3.new(a.X/b,a.Y/b,a.Z/b) end; return Vector3.new(a.X/b.X,a.Y/b.Y,a.Z/b.Z) end
Vector3Mt.__eq=function(a,b) return a.X==b.X and a.Y==b.Y and a.Z==b.Z end
Vector3Mt.__tostring=function(a) return string.format("%.17g, %.17g, %.17g",a.X,a.Y,a.Z) end
Vector3.zero=Vector3.new(0,0,0); Vector3.one=Vector3.new(1,1,1)
Vector3.xAxis=Vector3.new(1,0,0); Vector3.yAxis=Vector3.new(0,1,0); Vector3.zAxis=Vector3.new(0,0,1)

local Color3 = {}
local Color3Mt = {}
function Color3.new(r,g,b) return setmetatable({_darkzType="Color3",R=r or 0,G=g or 0,B=b or 0},Color3Mt) end
function Color3.fromRGB(r,g,b) return Color3.new((r or 0)/255,(g or 0)/255,(b or 0)/255) end
function Color3.fromHSV(h,s,v)
    h=(h%1)*6; local i=math.floor(h); local f=h-i
    local p=v*(1-s); local q=v*(1-f*s); local t=v*(1-(1-f)*s)
    local values={{v,t,p},{q,v,p},{p,v,t},{p,q,v},{t,p,v},{v,p,q}}
    local c=values[(i%6)+1]; return Color3.new(c[1],c[2],c[3])
end
function Color3:Lerp(goal,alpha)
    if not isType(goal,"Color3") then
        local expected=type(goal)=="number" and "double" or typeof(goal)
        error("Unable to cast "..expected.." to Color3",0)
    end
    return Color3.new(self.R+(goal.R-self.R)*alpha,self.G+(goal.G-self.G)*alpha,self.B+(goal.B-self.B)*alpha)
end

function Color3:ToHSV()
    local maxv=math.max(self.R,self.G,self.B); local minv=math.min(self.R,self.G,self.B); local d=maxv-minv
    local h=0
    if d~=0 then
        if maxv==self.R then h=((self.G-self.B)/d)%6 elseif maxv==self.G then h=(self.B-self.R)/d+2 else h=(self.R-self.G)/d+4 end
        h=h/6
    end
    return h, maxv==0 and 0 or d/maxv, maxv
end
Color3Mt.__index=Color3
Color3Mt.__eq=function(a,b) return a.R==b.R and a.G==b.G and a.B==b.B end
Color3Mt.__tostring=function(a) return string.format("(%g, %g, %g)",a.R,a.G,a.B) end

local BrickColor={}
local BrickColorMt={}
local brickColorPalette={
    ["Medium stone grey"]={194,0.64,0.64,0.62},
    ["Bright red"]={21,0.77,0.16,0.11},
    ["Really red"]={1004,1,0,0},
    ["Bright blue"]={23,0.05,0.41,0.67},
    ["Bright green"]={37,0.01,0.75,0.53},
    ["White"]={1,0.97,0.97,0.97},
    ["Black"]={26,0.11,0.11,0.11}
}
local brickColorByNumber={}
for name,entry in pairs(brickColorPalette) do brickColorByNumber[entry[1]]=name end
function BrickColor.new(value)
    local name
    if type(value)=="string" then name=brickColorPalette[value] and value
    elseif type(value)=="number" then name=brickColorByNumber[value] end
    if not name then error("BrickColor.new(): invalid BrickColor",2) end
    local entry=brickColorPalette[name]
    return setmetatable({_darkzType="BrickColor",Name=name,Number=entry[1],Color=Color3.new(entry[2],entry[3],entry[4])},BrickColorMt)
end
BrickColorMt.__index=BrickColor
BrickColorMt.__tostring=function(value) return value.Name end
BrickColorMt.__eq=function(a,b) return a.Number==b.Number end
BrickColor.new("Medium stone grey")
BrickColor.White=BrickColor.new("White")
BrickColor.Black=BrickColor.new("Black")

local UDim = {}
function UDim.new(scale,offset) return {_darkzType="UDim",Scale=scale or 0,Offset=offset or 0} end
local UDim2 = {}
local UDim2Mt={}
function UDim2.new(xs,xo,ys,yo) return setmetatable({_darkzType="UDim2",X=UDim.new(xs,xo),Y=UDim.new(ys,yo)},UDim2Mt) end
function UDim2.fromScale(x,y) return UDim2.new(x,0,y,0) end
function UDim2.fromOffset(x,y) return UDim2.new(0,x,0,y) end
function UDim2:Lerp(goal,alpha)
    if not isType(goal,"UDim2") then
        local expected=type(goal)=="number" and "double" or typeof(goal)
        error("Unable to cast "..expected.." to UDim2",0)
    end
    return UDim2.new(self.X.Scale+(goal.X.Scale-self.X.Scale)*alpha,
        self.X.Offset+(goal.X.Offset-self.X.Offset)*alpha,
        self.Y.Scale+(goal.Y.Scale-self.Y.Scale)*alpha,
        self.Y.Offset+(goal.Y.Offset-self.Y.Offset)*alpha)
end
UDim2Mt.__index=UDim2

local Rect = {}
local RectMt = {}
function Rect.new(...)
    local args=table.pack(...)
    local minimum,maximum
    if args.n==0 then
        minimum,maximum=Vector2.zero,Vector2.zero
    elseif args.n==2 and isType(args[1],"Vector2") and isType(args[2],"Vector2") then
        minimum,maximum=args[1],args[2]
    elseif args.n==4 and type(args[1])=="number" and type(args[2])=="number"
        and type(args[3])=="number" and type(args[4])=="number" then
        minimum,maximum=Vector2.new(args[1],args[2]),Vector2.new(args[3],args[4])
    else
        error("Rect.new expects no arguments, two Vector2 values, or four numbers",2)
    end
    return setmetatable({_darkzType="Rect",Min=minimum,Max=maximum},RectMt)
end
function Rect:Lerp(goal,alpha)
    assert(isType(goal,"Rect"),"Rect:Lerp expects Rect")
    return Rect.new(self.Min:Lerp(goal.Min,alpha),self.Max:Lerp(goal.Max,alpha))
end
RectMt.__index=function(value,key)
    if key=="Width" then return value.Max.X-value.Min.X end
    if key=="Height" then return value.Max.Y-value.Min.Y end
    return Rect[key]
end
RectMt.__eq=function(a,b) return a.Min==b.Min and a.Max==b.Max end
RectMt.__tostring=function(a) return "Rect("..tostring(a.Min)..", "..tostring(a.Max)..")" end
Rect.zero=Rect.new()

-- Enum ----------------------------------------------------------------------
local Enum = {}
local function makeEnum(name, names)
    local enumType={Name=name,_items={}}
    local lookup={}
    local items={}
    for index,itemName in ipairs(names) do
        local item=setmetatable({_darkzType="EnumItem",Name=itemName,Value=index-1,EnumType=enumType,_enumType=name},
            {__tostring=function(v) return "Enum."..name.."."..v.Name end})
        lookup[itemName]=item; table.insert(items,item)
    end
    local methods={}
    function methods:GetEnumItems() return table.clone(items) end
    function methods:GetName() return name end
    setmetatable(enumType,{__index=function(_,key) return lookup[key] or methods[key] end,__newindex=function() error("Enum types are read-only",2) end})
    return enumType
end
Enum.Material=makeEnum("Material",{"Plastic","SmoothPlastic","Neon","Wood","WoodPlanks","Metal","Grass","Concrete","Fabric","Glass","Brick","Sand","Ice"})
Enum.PartType=makeEnum("PartType",{"Ball","Block","Cylinder"})
Enum.KeyCode=makeEnum("KeyCode",{"Unknown","W","A","S","D","E","Space","Escape","Return","LeftShift","RightShift","Up","Down","Left","Right","ButtonA","ButtonB"})
Enum.Font=makeEnum("Font",{"Legacy","Arial","ArialBold","SourceSans","SourceSansBold","Gotham","GothamBold"})
Enum.CameraType=makeEnum("CameraType",{"Fixed","Attach","Watch","Track","Follow","Custom","Scriptable"})
Enum.RunContext=makeEnum("RunContext",{"Legacy","Server","Client","Plugin"})
Enum.HumanoidStateType=makeEnum("HumanoidStateType",{"FallingDown","Running","RunningNoPhysics","Jumping","Freefall","Landed","Dead","Physics","Seated"})
Enum.EasingStyle=makeEnum("EasingStyle",{"Linear","Sine","Back","Quad","Quart","Quint","Bounce","Elastic","Exponential","Circular","Cubic","Bezier","Spring"})
Enum.EasingDirection=makeEnum("EasingDirection",{"In","Out","InOut"})
Enum.PlaybackState=makeEnum("PlaybackState",{"Begin","Delayed","Playing","Paused","Completed","Cancelled"})
Enum.UserInputType=makeEnum("UserInputType",{"None","MouseButton1","MouseButton2","MouseButton3","MouseWheel","MouseMovement","Keyboard","Touch","Gamepad1"})
Enum.UserInputState=makeEnum("UserInputState",{"Begin","Change","End","Cancel"})
Enum.ContextActionResult=makeEnum("ContextActionResult",{"Sink","Pass"})
Enum.NormalId=makeEnum("NormalId",{"Right","Top","Back","Left","Bottom","Front"})
Enum.Axis=makeEnum("Axis",{"X","Y","Z"})
Enum.SurfaceType=makeEnum("SurfaceType",{"Smooth","Glue","Weld","Studs","Inlet","Universal","Hinge","Motor","SteppingMotor"})
Enum.SizeConstraint=makeEnum("SizeConstraint",{"RelativeXY","RelativeXX","RelativeYY"})
Enum.ZIndexBehavior=makeEnum("ZIndexBehavior",{"Sibling","Global"})
Enum.TextXAlignment=makeEnum("TextXAlignment",{"Left","Center","Right"})
Enum.TextYAlignment=makeEnum("TextYAlignment",{"Top","Center","Bottom"})
Enum.ActuatorType=makeEnum("ActuatorType",{"None","Motor","Servo"})
Enum.ProximityPromptStyle=makeEnum("ProximityPromptStyle",{"Default","Custom"})
Enum.FillDirection=makeEnum("FillDirection",{"Horizontal","Vertical"})
Enum.HorizontalAlignment=makeEnum("HorizontalAlignment",{"Left","Center","Right"})
Enum.VerticalAlignment=makeEnum("VerticalAlignment",{"Top","Center","Bottom"})
Enum.SortOrder=makeEnum("SortOrder",{"Name","LayoutOrder"})
Enum.StartCorner=makeEnum("StartCorner",{"TopLeft","TopRight","BottomLeft","BottomRight"})
Enum.ScaleType=makeEnum("ScaleType",{"Stretch","Slice","Tile","Fit","Crop"})
Enum.AutomaticSize=makeEnum("AutomaticSize",{"None","X","Y","XY"})
Enum.AutomaticCanvasSize=makeEnum("AutomaticCanvasSize",{"None","X","Y","XY"})
Enum.ScrollingDirection=makeEnum("ScrollingDirection",{"X","Y","XY"})
Enum.ScrollBarInset=makeEnum("ScrollBarInset",{"None","ScrollBar","Always"})
Enum.AspectType=makeEnum("AspectType",{"FitWithinMaxSize","ScaleWithParentSize"})
Enum.DominantAxis=makeEnum("DominantAxis",{"Width","Height"})
Enum.ApplyStrokeMode=makeEnum("ApplyStrokeMode",{"Contextual","Border"})
Enum.HumanoidRigType=makeEnum("HumanoidRigType",{"R6","R15"})
Enum.ActuatorRelativeTo=makeEnum("ActuatorRelativeTo",{"Attachment0","World"})

local Ray={}
local RayMt={}
function Ray.new(origin,direction)
    if not isType(origin,"Vector3") then error("invalid argument #1 to 'new' (Vector3 expected, got "..typeof(origin)..")",0) end
    if not isType(direction,"Vector3") then error("invalid argument #2 to 'new' (Vector3 expected, got "..typeof(direction)..")",0) end
    return setmetatable({_darkzType="Ray",Origin=origin,Direction=direction},RayMt)
end
function Ray:ClosestPoint(point)
    if not isType(point,"Vector3") then error("invalid argument #2 (Vector3 expected, got "..typeof(point)..")",0) end
    local denominator=self.Direction:Dot(self.Direction)
    if denominator==0 then return self.Origin end
    local distance=math.max(0,(point-self.Origin):Dot(self.Direction)/denominator)
    return self.Origin+self.Direction*distance
end
RayMt.__index=Ray
RayMt.__tostring=function(value) return "Ray("..tostring(value.Origin)..", "..tostring(value.Direction)..")" end

-- TweenInfo is immutable; values are kept outside the exposed object table.
TweenInfo={}
local tweenInfoValues=setmetatable({}, {__mode="k"})
function TweenInfo.new(time,easingStyle,easingDirection,repeatCount,reverses,delayTime)
    if time~=nil and type(time)~="number" then
        error("TweenInfo.new first argument expects a number for time.",0)
    end
    if time==nil then time=1 end
    if easingStyle==nil then easingStyle=Enum.EasingStyle.Quad end
    if easingDirection==nil then easingDirection=Enum.EasingDirection.Out end
    if repeatCount==nil then repeatCount=0 end
    if reverses==nil then reverses=false end
    if delayTime==nil then delayTime=0 end
    assert(type(time)=="number" and time==time and time>=0 and time<math.huge,"TweenInfo.Time must be finite and non-negative")
    assert(isType(easingStyle,"EnumItem") and easingStyle._enumType=="EasingStyle","TweenInfo.EasingStyle must be EasingStyle")
    assert(easingStyle~=Enum.EasingStyle.Bezier and easingStyle~=Enum.EasingStyle.Spring,
        "TweenInfo.new does not accept EasingStyle.Bezier or EasingStyle.Spring")
    assert(isType(easingDirection,"EnumItem") and easingDirection._enumType=="EasingDirection","TweenInfo.EasingDirection must be EasingDirection")
    assert(type(repeatCount)=="number" and repeatCount%1==0 and repeatCount>=-1 and repeatCount<math.huge,
        "TweenInfo.RepeatCount must be an integer greater than or equal to -1")
    assert(type(reverses)=="boolean","TweenInfo.Reverses must be boolean")
    assert(type(delayTime)=="number" and delayTime==delayTime and delayTime>=0 and delayTime<math.huge,
        "TweenInfo.DelayTime must be finite and non-negative")
    local result=setmetatable({_darkzType="TweenInfo"},{
        __index=function(self,key) local values=tweenInfoValues[self]; return values and values[key] end,
        __newindex=function() error("[DARKZ] TweenInfo is immutable",2) end,
        __metatable="TweenInfo"
    })
    tweenInfoValues[result]={Time=time,EasingStyle=easingStyle,EasingDirection=easingDirection,
        RepeatCount=repeatCount,Reverses=reverses,DelayTime=delayTime}
    return result
end

-- CFrame --------------------------------------------------------------------
local Random={}
local RandomMt={}
local RANDOM_MOD=4294967296
local RANDOM_MULT_LO=1284865837
local RANDOM_MULT_HI=1481765933
local function mul32(a,b)
    local a0=a%65536
    local a1=math.floor(a/65536)
    local b0=b%65536
    local b1=math.floor(b/65536)
    local p0=a0*b0
    local p1=a0*b1+a1*b0
    local p2=a1*b1
    local lowBase=p0+(p1%65536)*65536
    local low=lowBase%RANDOM_MOD
    local high=(p2+math.floor(p1/65536)+math.floor(lowBase/RANDOM_MOD))%RANDOM_MOD
    return low,high
end
local function randomStep(self)
    local oldHi,oldLo=self._hi,self._lo
    local newLo,carry=mul32(oldLo,RANDOM_MULT_LO)
    local crossA=select(1,mul32(oldLo,RANDOM_MULT_HI))
    local crossB=select(1,mul32(oldHi,RANDOM_MULT_LO))
    newLo=newLo+105
    local carryAdd=0
    if newLo>=RANDOM_MOD then newLo-=RANDOM_MOD; carryAdd=1 end
    self._lo=newLo
    self._hi=(carry+crossA+crossB+carryAdd)%RANDOM_MOD
    local shiftedHi=math.floor(oldHi/262144)
    local shiftedLo=(math.floor(oldLo/262144)+(oldHi%262144)*16384)%RANDOM_MOD
    local mixedHi=bit32.bxor(oldHi,shiftedHi)
    local mixedLo=bit32.bxor(oldLo,shiftedLo)
    local xorshifted=bit32.bor(bit32.lshift(mixedHi,5),bit32.rshift(mixedLo,27))
    local rotation=math.floor(oldHi/134217728)
    return bit32.rrotate(xorshifted,rotation)
end
local function seedRandom(self,seed)
    self._hi=0; self._lo=0
    randomStep(self)
    local integer=math.modf(seed)
    local seedLo=integer%RANDOM_MOD
    local seedHi=math.floor(integer/RANDOM_MOD)%RANDOM_MOD
    local sum=self._lo+seedLo
    local carry=0
    if sum>=RANDOM_MOD then sum-=RANDOM_MOD; carry=1 end
    self._lo=sum
    self._hi=(self._hi+seedHi+carry)%RANDOM_MOD
    randomStep(self)
end
local function randomUnit(self)
    local low=randomStep(self)
    local high=randomStep(self)
    return (high+low/RANDOM_MOD)/RANDOM_MOD
end
function Random.new(seed)
    local originalType=type(seed)
    if seed==nil then
        local entropy=0
        if os and os.time then entropy=os.time() end
        if os and os.clock then entropy=entropy+math.floor(os.clock()*1000000000) end
        seed=entropy
    elseif originalType=="string" then
        seed=tonumber(seed)
    end
    if type(seed)~="number" then
        error("invalid argument #1 to 'new' (number expected, got "..originalType..")",0)
    end
    local self=setmetatable({_darkzType="Random",_hi=0,_lo=0},RandomMt)
    seedRandom(self,seed)
    return self
end
function Random:NextNumber(a,b)
    local low=a==nil and 0 or a
    local high=b==nil and 1 or b
    if type(low)~="number" or type(high)~="number" then
        error("invalid argument #1 to 'NextNumber' (number expected)",0)
    end
    return math.min(low,high)+randomUnit(self)*math.abs(high-low)
end
function Random:NextInteger(a,b)
    if type(a)~="number" or type(b)~="number" then
        error("invalid arguments to 'NextInteger' (number expected)",0)
    end
    local integerA=math.modf(a)
    local integerB=math.modf(b)
    local low=math.min(integerA,integerB)
    local high=math.max(integerA,integerB)
    local range=high-low+1
    if range<RANDOM_MOD then
        local word=randomStep(self)
        local _,upper=mul32(word,range)
        return low+upper
    end
    local logarithm=math.log(range)/math.log(2)
    local scale=(math.abs(logarithm-math.floor(logarithm))<1e-12) and range or (range-1)
    return low+math.floor(randomUnit(self)*scale)
end
function Random:NextUnitVector()
    local low=randomStep(self)
    local high=randomStep(self)
    local angle=2*math.pi*(low/RANDOM_MOD)
    local z=2*((high+low/RANDOM_MOD)/RANDOM_MOD)-1
    local radius=math.sqrt(math.max(0,1-z*z))
    return Vector3.new(radius*math.cos(angle),radius*math.sin(angle),z)
end
function Random:Shuffle(t)
    assert(type(t)=="table","invalid argument #1 to 'Shuffle' (table expected)")
    if table.isfrozen and table.isfrozen(t) then error("attempt to modify a readonly table",0) end
    local length=#t
    local maxIndex=0
    for key in pairs(t) do
        if type(key)=="number" and key>=1 and key%1==0 and key>maxIndex then maxIndex=key end
    end
    if length>0 and maxIndex>length then
        error("Attempted to shuffle table containing nil values. This is not allowed because the table length may change.",0)
    end
    for index=1,length do
        if rawget(t,index)==nil then
            error("Attempted to shuffle table containing nil values. This is not allowed because the table length may change.",0)
        end
    end
    for index=length,2,-1 do
        local _,upper=mul32(randomStep(self),index)
        local other=1+upper
        t[index],t[other]=t[other],t[index]
    end
    return nil
end
function Random:Clone()
    return setmetatable({_darkzType="Random",_hi=self._hi,_lo=self._lo},RandomMt)
end
RandomMt.__index=Random
RandomMt.__tostring=function() return "Random" end
RandomMt.__eq=function(a,b) return a._hi==b._hi and a._lo==b._lo end

local CFrame = {}
local CFrameMt = {}
local function matrixIdentity() return {1,0,0,0,1,0,0,0,1} end
local function newCFrame(position, rotation)
    return setmetatable({_darkzType="CFrame",_p=position or Vector3.new(),_r=rotation or matrixIdentity()},CFrameMt)
end
local function rotateVector(r,v)
    return Vector3.new(r[1]*v.X+r[2]*v.Y+r[3]*v.Z,r[4]*v.X+r[5]*v.Y+r[6]*v.Z,r[7]*v.X+r[8]*v.Y+r[9]*v.Z)
end
local function multiplyRotation(a,b)
    local r={}
    for row=0,2 do for col=0,2 do
        local value=0
        for k=0,2 do value += a[row*3+k+1]*b[k*3+col+1] end
        r[row*3+col+1]=value
    end end
    return r
end
function CFrame.new(...)
    local args=table.pack(...)
    if args.n==1 and isType(args[1],"Vector3") then return newCFrame(args[1]) end
    if args.n==1 and type(args[1])~="number" then
        error("invalid argument #1 to 'new' (Vector3 expected, got "..typeof(args[1])..")",0)
    end
    if args.n==0 then return newCFrame() end
    if args.n>=12 then
        local p=Vector3.new(args[1],args[2],args[3]); local r={}
        for i=1,9 do r[i]=args[i+3] end
        return newCFrame(p,r)
    end
    return newCFrame(Vector3.new(args[1] or 0,args[2] or 0,args[3] or 0))
end
function CFrame.fromMatrix(position,right,up,back)
    right=right or Vector3.xAxis; up=up or Vector3.yAxis; back=back or right:Cross(up)
    return newCFrame(position,{right.X,up.X,back.X,right.Y,up.Y,back.Y,right.Z,up.Z,back.Z})
end
function CFrame.Angles(rx,ry,rz)
    local sx,cx=math.sin(rx),math.cos(rx); local sy,cy=math.sin(ry),math.cos(ry); local sz,cz=math.sin(rz),math.cos(rz)
    return newCFrame(Vector3.new(),{cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx,
        sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx,-sy,cy*sx,cy*cx})
end
CFrame.fromEulerAnglesXYZ=CFrame.Angles
function CFrame.fromEulerAnglesYXZ(rx,ry,rz)
    return CFrame.Angles(0,ry,0)*CFrame.Angles(rx,0,0)*CFrame.Angles(0,0,rz)
end
CFrame.fromOrientation=CFrame.fromEulerAnglesYXZ
function CFrame.lookAt(position,target,up)
    up=up or Vector3.yAxis
    local back=(position-target).Unit
    if back.Magnitude==0 then back=Vector3.zAxis end
    local right=up:Cross(back).Unit
    if right.Magnitude==0 then right=Vector3.xAxis end
    local realUp=back:Cross(right).Unit
    return CFrame.fromMatrix(position,right,realUp,back)
end
function CFrame.fromAxisAngle(axis,angle)
    axis=axis.Unit
    local x,y,z=axis.X,axis.Y,axis.Z
    local c=math.cos(angle); local s=math.sin(angle); local t=1-c
    return newCFrame(Vector3.new(),{
        t*x*x+c,t*x*y-s*z,t*x*z+s*y,
        t*x*y+s*z,t*y*y+c,t*y*z-s*x,
        t*x*z-s*y,t*y*z+s*x,t*z*z+c})
end
function CFrameMt.__index(cf,key)
    if key=="Position" then return cf._p end
    if key=="Rotation" then return newCFrame(Vector3.new(),cf._r) end
    if key=="RightVector" or key=="XVector" then return Vector3.new(cf._r[1],cf._r[4],cf._r[7]) end
    if key=="UpVector" or key=="YVector" then return Vector3.new(cf._r[2],cf._r[5],cf._r[8]) end
    if key=="ZVector" then return Vector3.new(cf._r[3],cf._r[6],cf._r[9]) end
    if key=="LookVector" then return Vector3.new(-cf._r[3],-cf._r[6],-cf._r[9]) end
    return CFrame[key]
end
function CFrameMt.__mul(a,b)
    if isType(b,"Vector3") then return a._p+rotateVector(a._r,b) end
    if not isType(b,"CFrame") then
        error("invalid argument #2 (Vector3 expected, got "..typeof(b)..")",0)
    end
    return newCFrame(a._p+rotateVector(a._r,b._p),multiplyRotation(a._r,b._r))
end
function CFrameMt.__add(a,b) return newCFrame(a._p+b,a._r) end
function CFrameMt.__sub(a,b) return newCFrame(a._p-b,a._r) end
function CFrameMt.__eq(a,b) return a._p==b._p and table.concat(a._r,",")==table.concat(b._r,",") end
function CFrameMt.__tostring(a)
    local values=table.pack(a:GetComponents())
    local parts={}
    for index=1,values.n do parts[index]=string.format("%.17g",values[index]) end
    return table.concat(parts,", ")
end
function CFrame:Inverse()
    local r=self._r
    local rt={r[1],r[4],r[7],r[2],r[5],r[8],r[3],r[6],r[9]}
    return newCFrame(rotateVector(rt,-self._p),rt)
end
function CFrame:ToWorldSpace(other)
    if not isType(other,"CFrame") then error("invalid argument #2 (CFrame expected, got "..typeof(other)..")",0) end
    return self*other
end
function CFrame:ToObjectSpace(other) return self:Inverse()*other end
function CFrame:PointToWorldSpace(point) return self*point end
function CFrame:PointToObjectSpace(point) return self:Inverse()*point end
function CFrame:VectorToWorldSpace(vector) return rotateVector(self._r,vector) end
function CFrame:VectorToObjectSpace(vector) return rotateVector({self._r[1],self._r[4],self._r[7],self._r[2],self._r[5],self._r[8],self._r[3],self._r[6],self._r[9]},vector) end
function CFrame:GetComponents()
    local r=self._r
    return self._p.X,self._p.Y,self._p.Z,r[1],r[2],r[3],r[4],r[5],r[6],r[7],r[8],r[9]
end
function CFrame:ToEulerAnglesXYZ()
    local r=self._r
    local y=math.asin(math.clamp(-r[7],-1,1))
    local x,z
    if math.abs(r[7])<0.999999 then x=math.atan2(r[8],r[9]); z=math.atan2(r[4],r[1])
    else x=math.atan2(-r[6],r[5]); z=0 end
    return x,y,z
end
CFrame.ToOrientation=CFrame.ToEulerAnglesXYZ
function CFrame:ToEulerAnglesYXZ()
    local r=self._r
    local x=math.asin(math.clamp(-r[6],-1,1))
    local y,z
    if math.abs(r[6])<0.999999 then
        y=math.atan2(r[3],r[9]); z=math.atan2(r[4],r[5])
    else
        y=math.atan2(-r[7],r[1]); z=0
    end
    return x,y,z
end
local function rotationToQuaternion(r)
    local trace=r[1]+r[5]+r[9]
    local x,y,z,w
    if trace>0 then
        local s=math.sqrt(trace+1)*2; w=0.25*s; x=(r[8]-r[6])/s; y=(r[3]-r[7])/s; z=(r[4]-r[2])/s
    elseif r[1]>r[5] and r[1]>r[9] then
        local s=math.sqrt(1+r[1]-r[5]-r[9])*2; w=(r[8]-r[6])/s; x=0.25*s; y=(r[2]+r[4])/s; z=(r[3]+r[7])/s
    elseif r[5]>r[9] then
        local s=math.sqrt(1+r[5]-r[1]-r[9])*2; w=(r[3]-r[7])/s; x=(r[2]+r[4])/s; y=0.25*s; z=(r[6]+r[8])/s
    else
        local s=math.sqrt(1+r[9]-r[1]-r[5])*2; w=(r[4]-r[2])/s; x=(r[3]+r[7])/s; y=(r[6]+r[8])/s; z=0.25*s
    end
    return x,y,z,w
end
local function quaternionToRotation(x,y,z,w)
    return {1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),
        2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),
        2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)}
end
function CFrame:ToAxisAngle()
    local x,y,z,w=rotationToQuaternion(self._r)
    if w<0 then x,y,z,w=-x,-y,-z,-w end
    local angle=2*math.acos(math.clamp(w,-1,1))
    local scale=math.sqrt(math.max(0,1-w*w))
    if scale<1e-7 then return Vector3.xAxis,0 end
    return Vector3.new(x/scale,y/scale,z/scale),angle
end
function CFrame:Orthonormalize()
    local right=self.RightVector.Unit
    local up=(self.UpVector-right*right:Dot(self.UpVector)).Unit
    local back=right:Cross(up).Unit
    return CFrame.fromMatrix(self.Position,right,up,back)
end
function CFrame:Lerp(goal,alpha)
    alpha=math.clamp(alpha,0,1)
    local ax,ay,az,aw=rotationToQuaternion(self._r)
    local bx,by,bz,bw=rotationToQuaternion(goal._r)
    local dot=ax*bx+ay*by+az*bz+aw*bw
    if dot<0 then dot=-dot; bx,by,bz,bw=-bx,-by,-bz,-bw end
    local s0,s1
    if dot>0.9995 then s0=1-alpha; s1=alpha
    else
        local theta=math.acos(math.clamp(dot,-1,1)); local sinTheta=math.sin(theta)
        s0=math.sin((1-alpha)*theta)/sinTheta; s1=math.sin(alpha*theta)/sinTheta
    end
    local r=quaternionToRotation(ax*s0+bx*s1,ay*s0+by*s1,az*s0+bz*s1,aw*s0+bw*s1)
    return newCFrame(self._p:Lerp(goal._p,alpha),r)
end
local function cframeTweenLerp(startFrame,goalFrame,alpha)
    -- Tween easings may intentionally overshoot [0,1] (Back/Elastic).
    -- Keep ordinary CFrame:Lerp clamped, but allow property tweens to
    -- extrapolate both translation and quaternion rotation.
    local ax,ay,az,aw=rotationToQuaternion(startFrame._r)
    local bx,by,bz,bw=rotationToQuaternion(goalFrame._r)
    local dot=ax*bx+ay*by+az*bz+aw*bw
    if dot<0 then dot=-dot; bx,by,bz,bw=-bx,-by,-bz,-bw end
    local s0,s1
    if dot>0.9995 then s0=1-alpha; s1=alpha
    else
        local theta=math.acos(math.clamp(dot,-1,1))
        local sinTheta=math.sin(theta)
        s0=math.sin((1-alpha)*theta)/sinTheta
        s1=math.sin(alpha*theta)/sinTheta
    end
    local qx=ax*s0+bx*s1
    local qy=ay*s0+by*s1
    local qz=az*s0+bz*s1
    local qw=aw*s0+bw*s1
    local norm=math.sqrt(qx*qx+qy*qy+qz*qz+qw*qw)
    assert(norm>1e-12 and norm==norm,"Tween CFrame quaternion interpolation became degenerate")
    local rotation=quaternionToRotation(qx/norm,qy/norm,qz/norm,qw/norm)
    return newCFrame(startFrame.Position:Lerp(goalFrame.Position,alpha),rotation)
end
CFrame.identity=newCFrame()

-- Runtime types and property descriptors -----------------------------------
local classParents = {
    Instance="Object", DataModel="Instance", HttpService="Instance", WorldRoot="Model", Workspace="WorldRoot",
    Model="PVInstance", PVInstance="Instance", BasePart="PVInstance", Part="BasePart",
    MeshPart="BasePart", WedgePart="BasePart", CornerWedgePart="BasePart", SpawnLocation="Part",
    Camera="PVInstance", Terrain="BasePart", Folder="Instance",
    Attachment="Instance", JointInstance="Instance", Weld="JointInstance", Motor6D="JointInstance",
    WeldConstraint="Instance", Constraint="Instance", BallSocketConstraint="Constraint",
    HingeConstraint="Constraint", PrismaticConstraint="Constraint", CylindricalConstraint="Constraint",
    SpringConstraint="Constraint", RopeConstraint="Constraint", RodConstraint="Constraint",
    UniversalConstraint="Constraint", RigidConstraint="Constraint", AlignPosition="Constraint",
    AlignOrientation="Constraint", VectorForce="Constraint", LinearVelocity="Constraint",
    AngularVelocity="Constraint", Torque="Constraint", PlaneConstraint="Constraint",
    NoCollisionConstraint="Instance",
    ParticleEmitter="Instance", BloomEffect="Instance", BlurEffect="Instance", ColorCorrectionEffect="Instance",
    ColorGradingEffect="Instance", DepthOfFieldEffect="Instance", SunRaysEffect="Instance",
    BrickColorValue="ValueBase", RayValue="ValueBase", IntConstrainedValue="ValueBase",
    DoubleConstrainedValue="ValueBase", BinaryStringValue="ValueBase",
    BlockMesh="Instance", CylinderMesh="Instance", FileMesh="Instance", SpecialMesh="Instance",
    TrussPart="BasePart", UnionOperation="BasePart", NegateOperation="UnionOperation", IntersectOperation="UnionOperation",
    Shirt="Instance", Pants="Instance", ShirtGraphic="Instance", BodyColors="Instance",
    Hint="Instance", NumberPose="Instance", Plane="PlaneConstraint",
    FloatCurve="Instance", TeleportOptions="Instance", DataStoreOptions="Instance", GetTextBoundsParams="Instance",
    Humanoid="Instance", AnimationController="Instance", Animator="Instance", Animation="Instance",
    Player="Instance", Players="Instance", Teams="Instance", Team="Instance", Debris="Instance",
    ContextActionService="Instance",
    ReplicatedStorage="Instance", ReplicatedFirst="Instance",
    ServerScriptService="Instance", ServerStorage="Instance", StarterGui="Instance", StarterPack="Instance",
    StarterPlayer="Instance", Lighting="Instance", SoundService="Instance", RunService="Instance",
    TweenService="Instance", CollectionService="Instance", UserInputService="Instance", GuiService="Instance",
    TweenBase="Instance", Tween="TweenBase",
    RemoteEvent="Instance", UnreliableRemoteEvent="RemoteEvent", RemoteFunction="Instance",
    BindableEvent="Instance", BindableFunction="Instance",
    LuaSourceContainer="Instance", BaseScript="LuaSourceContainer",
    ModuleScript="LuaSourceContainer", Script="BaseScript", LocalScript="BaseScript",
    GuiBase="Instance", GuiBase2d="GuiBase", GuiObject="GuiBase2d", LayerCollector="GuiBase2d",
    Frame="GuiObject", ScrollingFrame="GuiObject", TextLabel="GuiObject", TextButton="GuiObject",
    TextBox="GuiObject", ImageLabel="GuiObject", ImageButton="GuiObject",
    ScreenGui="LayerCollector", BillboardGui="LayerCollector", SurfaceGui="LayerCollector",
    UIListLayout="GuiBase2d", UIGridLayout="GuiBase2d", UIPadding="GuiBase2d",
    UIScale="GuiBase2d", UICorner="GuiBase2d", UIStroke="GuiBase2d",
    UIAspectRatioConstraint="GuiBase2d", UISizeConstraint="GuiBase2d", UIPageLayout="GuiBase2d",
    Decal="Instance", Texture="Decal", Sound="Instance", SoundGroup="Instance",
    ClickDetector="Instance", ProximityPrompt="Instance", Team="Instance",
    Tool="Model", Accoutrement="Instance", Accessory="Accoutrement",
    Highlight="Instance", ValueBase="Instance", BoolValue="ValueBase", NumberValue="ValueBase",
    IntValue="NumberValue", StringValue="ValueBase", ObjectValue="ValueBase",
    Vector2Value="ValueBase", Vector3Value="ValueBase", Color3Value="ValueBase", CFrameValue="ValueBase",
}
local properties = {
    Object={},
    Instance={Name={kind="string",default="Instance"},Archivable={kind="boolean",default=true},
        Sandboxed={kind="boolean",default=true}},
    DataModel={PlaceId={kind="number",default=0,min=0},GameId={kind="number",default=0,min=0},JobId={kind="string",default=""},
        PrivateServerId={kind="string",default=""},PrivateServerOwnerId={kind="number",default=0,min=0}},
    Debris={MaxItems={kind="integer",default=1000,min=1}},
    Workspace={Gravity={kind="number",default=196.2,min=0},FallenPartsDestroyHeight={kind="number",default=-50000},
        CurrentCamera={kind="optionalInstance",instanceClass="Camera",default=nil}},
    Lighting={Brightness={kind="number",default=1,min=0},ClockTime={kind="number",default=14,min=0,max=24},
        TimeOfDay={kind="string",default="14:00:00"},Ambient={kind="Color3",default=Color3.new()},
        OutdoorAmbient={kind="Color3",default=Color3.new()},FogStart={kind="number",default=0,min=0},
        FogEnd={kind="number",default=100000,min=0},GlobalShadows={kind="boolean",default=true}},
    TweenBase={PlaybackState={kind="enum",enum="PlaybackState",default=Enum.PlaybackState.Begin}},
    Tween={Instance={kind="optionalInstance",default=nil,optional=true},
        TweenInfo={kind="TweenInfo",default=nil,optional=true}},
    Team={AutoAssignable={kind="boolean",default=true}},
    SpawnLocation={Neutral={kind="boolean",default=true},AllowTeamChangeOnTouch={kind="boolean",default=true},
        Duration={kind="number",default=10,min=0}},
    BasePart={BrickColor={kind="BrickColor",default=BrickColor.new("Medium stone grey")},
        Anchored={kind="boolean",default=false},CanCollide={kind="boolean",default=true},
        CanTouch={kind="boolean",default=true},CanQuery={kind="boolean",default=true},CastShadow={kind="boolean",default=true},
        Massless={kind="boolean",default=false},Transparency={kind="number",default=0,min=0,max=1},
        LocalTransparencyModifier={kind="number",default=0,min=0,max=1},Reflectance={kind="number",default=0,min=0,max=1},
        Size={kind="Vector3",default=Vector3.new(4,1.2,2)},Position={kind="Vector3",default=nil,optional=true},
        CFrame={kind="CFrame",default=CFrame.identity},PivotOffset={kind="CFrame",default=CFrame.identity},
        Color={kind="Color3",default=Color3.new(0.64,0.64,0.64)},Material={kind="enum",enum="Material",default=Enum.Material.Plastic},
        TopSurface={kind="enum",enum="SurfaceType",default=nil,optional=true},BottomSurface={kind="enum",enum="SurfaceType",default=nil,optional=true}},
    Part={Shape={kind="enum",enum="PartType",default=Enum.PartType.Block}},
    MeshPart={MeshId={kind="string",default=""},TextureID={kind="string",default=""}},
    Attachment={CFrame={kind="CFrame",default=CFrame.identity},Position={kind="Vector3",default=Vector3.new()},
        Orientation={kind="Vector3",default=Vector3.new()},Axis={kind="Vector3",default=Vector3.xAxis},
        SecondaryAxis={kind="Vector3",default=Vector3.yAxis},WorldCFrame={kind="CFrame",default=nil,optional=true},
        WorldPosition={kind="Vector3",default=nil,optional=true},WorldOrientation={kind="Vector3",default=nil,optional=true},
        WorldAxis={kind="Vector3",default=nil,optional=true},WorldSecondaryAxis={kind="Vector3",default=nil,optional=true},
        Visible={kind="boolean",default=false}},
    JointInstance={Enabled={kind="boolean",default=true},
        Part0={kind="optionalInstance",instanceClass="BasePart",default=nil},
        Part1={kind="optionalInstance",instanceClass="BasePart",default=nil},C0={kind="CFrame",default=CFrame.identity},C1={kind="CFrame",default=CFrame.identity}},
    Motor6D={Transform={kind="CFrame",default=CFrame.identity},MaxVelocity={kind="number",default=0.1,min=0},DesiredAngle={kind="number",default=0}},
    WeldConstraint={Enabled={kind="boolean",default=true},Part0={kind="optionalInstance",instanceClass="BasePart",default=nil},
        Part1={kind="optionalInstance",instanceClass="BasePart",default=nil}},
    Constraint={Enabled={kind="boolean",default=true},Visible={kind="boolean",default=false},
        Attachment0={kind="optionalInstance",instanceClass="Attachment",default=nil},
        Attachment1={kind="optionalInstance",instanceClass="Attachment",default=nil}},
    HingeConstraint={ActuatorType={kind="enum",enum="ActuatorType",default=Enum.ActuatorType.None},
        LimitsEnabled={kind="boolean",default=false},LowerAngle={kind="number",default=-45},UpperAngle={kind="number",default=45},
        AngularVelocity={kind="number",default=0},MotorMaxTorque={kind="number",default=0,min=0},
        ServoMaxTorque={kind="number",default=0,min=0},TargetAngle={kind="number",default=0}},
    BallSocketConstraint={LimitsEnabled={kind="boolean",default=false},UpperAngle={kind="number",default=45,min=0,max=180},
        TwistLimitsEnabled={kind="boolean",default=false},TwistLowerAngle={kind="number",default=-45},TwistUpperAngle={kind="number",default=45}},
    PrismaticConstraint={ActuatorType={kind="enum",enum="ActuatorType",default=Enum.ActuatorType.None},
        LimitsEnabled={kind="boolean",default=false},LowerLimit={kind="number",default=0},UpperLimit={kind="number",default=0},
        Velocity={kind="number",default=0},MotorMaxForce={kind="number",default=0,min=0},
        ServoMaxForce={kind="number",default=0,min=0},TargetPosition={kind="number",default=0}},
    SpringConstraint={FreeLength={kind="number",default=0,min=0},Stiffness={kind="number",default=100,min=0},
        Damping={kind="number",default=1,min=0},MaxForce={kind="number",default=10000,min=0},
        LimitsEnabled={kind="boolean",default=false},MinLength={kind="number",default=0,min=0},MaxLength={kind="number",default=0,min=0}},
    AlignPosition={Attachment0={kind="optionalInstance",instanceClass="Attachment",default=nil},
        Attachment1={kind="optionalInstance",instanceClass="Attachment",default=nil},Position={kind="Vector3",default=Vector3.new()},
        MaxForce={kind="number",default=10000,min=0},MaxVelocity={kind="number",default=10000,min=0},
        Responsiveness={kind="number",default=10,min=0},RigidityEnabled={kind="boolean",default=false}},
    AlignOrientation={Attachment0={kind="optionalInstance",instanceClass="Attachment",default=nil},
        Attachment1={kind="optionalInstance",instanceClass="Attachment",default=nil},CFrame={kind="CFrame",default=CFrame.identity},
        MaxTorque={kind="number",default=10000,min=0},MaxAngularVelocity={kind="number",default=10000,min=0},
        Responsiveness={kind="number",default=10,min=0},RigidityEnabled={kind="boolean",default=false}},
    VectorForce={Force={kind="Vector3",default=Vector3.new()},RelativeTo={kind="enum",enum="ActuatorRelativeTo",default=Enum.ActuatorRelativeTo.Attachment0},
        ApplyAtCenterOfMass={kind="boolean",default=false}},
    LinearVelocity={VectorVelocity={kind="Vector3",default=Vector3.new()},MaxForce={kind="number",default=10000,min=0},
        RelativeTo={kind="enum",enum="ActuatorRelativeTo",default=Enum.ActuatorRelativeTo.Attachment0}},
    AngularVelocity={AngularVelocity={kind="Vector3",default=Vector3.new()},MaxTorque={kind="number",default=10000,min=0},
        RelativeTo={kind="enum",enum="ActuatorRelativeTo",default=Enum.ActuatorRelativeTo.Attachment0}},
    Torque={Torque={kind="Vector3",default=Vector3.new()},RelativeTo={kind="enum",enum="ActuatorRelativeTo",default=Enum.ActuatorRelativeTo.Attachment0}},
    Animation={AnimationId={kind="string",default=""}},
    Model={PrimaryPart={kind="optionalInstance",instanceClass="BasePart",default=nil},WorldPivot={kind="CFrame",default=CFrame.identity}},
    Humanoid={WalkSpeed={kind="number",default=16,min=0},JumpPower={kind="number",default=50,min=0},
        JumpHeight={kind="number",default=7.2,min=0},HipHeight={kind="number",default=0},
        Health={kind="number",default=100,min=0},MaxHealth={kind="number",default=100,min=0},
        DisplayName={kind="string",default=""},NameDisplayDistance={kind="number",default=100,min=0},
        AutoRotate={kind="boolean",default=true},PlatformStand={kind="boolean",default=false},
        UseJumpPower={kind="boolean",default=true},Sit={kind="boolean",default=false},
        RigType={kind="enum",enum="HumanoidRigType",default=Enum.HumanoidRigType.R15}},
    Camera={FieldOfView={kind="number",default=70,min=1,max=120},CameraType={kind="enum",enum="CameraType",default=Enum.CameraType.Custom},
        CFrame={kind="CFrame",default=CFrame.identity},Focus={kind="CFrame",default=CFrame.identity},
        ViewportSize={kind="Vector2",default=Vector2.new(640,480)},NearPlaneZ={kind="number",default=-0.5}},
    GuiObject={Position={kind="UDim2",default=UDim2.new()},Size={kind="UDim2",default=UDim2.new()},
        AnchorPoint={kind="Vector2",default=Vector2.new()},Visible={kind="boolean",default=true},Active={kind="boolean",default=false},
        Selectable={kind="boolean",default=false},Rotation={kind="number",default=0},ZIndex={kind="number",default=1},
        BackgroundTransparency={kind="number",default=0,min=0,max=1},BackgroundColor3={kind="Color3",default=Color3.new(1,1,1)},
        ClipsDescendants={kind="boolean",default=false},SizeConstraint={kind="enum",enum="SizeConstraint",default=nil,optional=true}},
    LayerCollector={Enabled={kind="boolean",default=true},ResetOnSpawn={kind="boolean",default=true},ZIndexBehavior={kind="enum",enum="ZIndexBehavior",default=nil,optional=true}},
    TextLabel={Text={kind="string",default=""},TextColor3={kind="Color3",default=Color3.new(0,0,0)},
        TextTransparency={kind="number",default=0,min=0,max=1},TextSize={kind="number",default=8,min=1},
        Font={kind="enum",enum="Font",default=Enum.Font.Legacy},TextScaled={kind="boolean",default=false},
        TextWrapped={kind="boolean",default=false},RichText={kind="boolean",default=false},TextXAlignment={kind="enum",enum="TextXAlignment",default=nil,optional=true},
        TextYAlignment={kind="enum",enum="TextYAlignment",default=nil,optional=true}},
    TextButton={Text={kind="string",default=""},TextColor3={kind="Color3",default=Color3.new(0,0,0)},
        TextTransparency={kind="number",default=0,min=0,max=1},TextSize={kind="number",default=14,min=1},
        Font={kind="enum",enum="Font",default=Enum.Font.Legacy},TextScaled={kind="boolean",default=false},
        TextWrapped={kind="boolean",default=false},RichText={kind="boolean",default=false},AutoButtonColor={kind="boolean",default=true}},
    TextBox={Text={kind="string",default=""},PlaceholderText={kind="string",default=""},ClearTextOnFocus={kind="boolean",default=true},
        TextEditable={kind="boolean",default=true},MultiLine={kind="boolean",default=false},
        TextColor3={kind="Color3",default=Color3.new(0,0,0)},TextSize={kind="number",default=14,min=1},
        PlaceholderColor3={kind="Color3",default=Color3.new(0.7,0.7,0.7)}},
    ScrollingFrame={CanvasPosition={kind="Vector2",default=Vector2.new()},CanvasSize={kind="UDim2",default=UDim2.new()},
        AutomaticCanvasSize={kind="enum",enum="AutomaticCanvasSize",default=Enum.AutomaticCanvasSize.None},
        ScrollingDirection={kind="enum",enum="ScrollingDirection",default=Enum.ScrollingDirection.XY},
        ScrollingEnabled={kind="boolean",default=true},ScrollBarThickness={kind="number",default=12,min=0},
        VerticalScrollBarInset={kind="enum",enum="ScrollBarInset",default=nil,optional=true},
        HorizontalScrollBarInset={kind="enum",enum="ScrollBarInset",default=nil,optional=true}},
    UIListLayout={FillDirection={kind="enum",enum="FillDirection",default=Enum.FillDirection.Vertical},
        HorizontalAlignment={kind="enum",enum="HorizontalAlignment",default=Enum.HorizontalAlignment.Center},
        VerticalAlignment={kind="enum",enum="VerticalAlignment",default=Enum.VerticalAlignment.Top},
        SortOrder={kind="enum",enum="SortOrder",default=Enum.SortOrder.Name},Padding={kind="UDim",default=UDim.new()}},
    UIGridLayout={CellPadding={kind="UDim2",default=UDim2.new()},CellSize={kind="UDim2",default=UDim2.new()},
        FillDirection={kind="enum",enum="FillDirection",default=Enum.FillDirection.Horizontal},
        FillDirectionMaxCells={kind="integer",default=0,min=0},SortOrder={kind="enum",enum="SortOrder",default=Enum.SortOrder.Name}},
    UIPadding={PaddingTop={kind="UDim",default=UDim.new()},PaddingBottom={kind="UDim",default=UDim.new()},
        PaddingLeft={kind="UDim",default=UDim.new()},PaddingRight={kind="UDim",default=UDim.new()}},
    UIScale={Scale={kind="number",default=1,min=0}},
    UICorner={CornerRadius={kind="UDim",default=UDim.new()}},
    UIStroke={Color={kind="Color3",default=Color3.new()},Thickness={kind="number",default=1,min=0},
        Transparency={kind="number",default=0,min=0,max=1},Enabled={kind="boolean",default=true},
        ApplyStrokeMode={kind="enum",enum="ApplyStrokeMode",default=Enum.ApplyStrokeMode.Contextual}},
    UIAspectRatioConstraint={AspectRatio={kind="number",default=1,min=0.001},AspectType={kind="enum",enum="AspectType",default=Enum.AspectType.FitWithinMaxSize},
        DominantAxis={kind="enum",enum="DominantAxis",default=Enum.DominantAxis.Width}},
    Decal={Texture={kind="string",default=""},Color3={kind="Color3",default=Color3.new(1,1,1)},
        Transparency={kind="number",default=0,min=0,max=1},Face={kind="enum",enum="NormalId",default=Enum.NormalId.Front}},
    Texture={StudsPerTileU={kind="number",default=2,min=0},StudsPerTileV={kind="number",default=2,min=0},
        OffsetStudsU={kind="number",default=0},OffsetStudsV={kind="number",default=0}},
    ClickDetector={MaxActivationDistance={kind="number",default=32,min=0},CursorIcon={kind="string",default=""}},
    ProximityPrompt={ActionText={kind="string",default=""},ObjectText={kind="string",default=""},
        HoldDuration={kind="number",default=0,min=0},MaxActivationDistance={kind="number",default=10,min=0},
        RequiresLineOfSight={kind="boolean",default=true},Enabled={kind="boolean",default=true},
        KeyboardKeyCode={kind="enum",enum="KeyCode",default=Enum.KeyCode.E},
        GamepadKeyCode={kind="enum",enum="KeyCode",default=Enum.KeyCode.ButtonA},
        Style={kind="enum",enum="ProximityPromptStyle",default=Enum.ProximityPromptStyle.Default}},
    ImageLabel={Image={kind="string",default=""},ImageColor3={kind="Color3",default=Color3.new(1,1,1)},ImageTransparency={kind="number",default=0,min=0,max=1},
        ImageRectOffset={kind="Vector2",default=Vector2.zero},ImageRectSize={kind="Vector2",default=Vector2.zero}},
    ImageButton={Image={kind="string",default=""},ImageColor3={kind="Color3",default=Color3.new(1,1,1)},ImageTransparency={kind="number",default=0,min=0,max=1},
        ImageRectOffset={kind="Vector2",default=Vector2.zero},ImageRectSize={kind="Vector2",default=Vector2.zero}},
    LuaSourceContainer={Source={kind="string",default=""}},
    BaseScript={Disabled={kind="boolean",default=false},Enabled={kind="boolean",default=true},
        RunContext={kind="enum",enum="RunContext",default=Enum.RunContext.Legacy}},
    BindableFunction={OnInvoke={kind="function",default=nil,optional=true}},
    Sound={SoundId={kind="string",default=""},Volume={kind="number",default=0.5,min=0},
        PlaybackSpeed={kind="number",default=1,min=0},Looped={kind="boolean",default=false},Playing={kind="boolean",default=false},
        TimePosition={kind="number",default=0,min=0},PlayOnRemove={kind="boolean",default=false},
        RollOffMinDistance={kind="number",default=10,min=0},RollOffMaxDistance={kind="number",default=10000,min=0}},
    BillboardGui={Adornee={kind="optionalInstance",default=nil},Size={kind="UDim2",default=UDim2.new()},
        StudsOffset={kind="Vector3",default=Vector3.new()},ExtentsOffset={kind="Vector3",default=Vector3.new()},
        AlwaysOnTop={kind="boolean",default=false},MaxDistance={kind="number",default=0,min=0}},
    SurfaceGui={Adornee={kind="optionalInstance",default=nil},Face={kind="enum",enum="NormalId",default=Enum.NormalId.Front},
        CanvasSize={kind="Vector2",default=Vector2.new(800,600)},AlwaysOnTop={kind="boolean",default=false},ZOffset={kind="number",default=0}},
    Tool={Enabled={kind="boolean",default=true},RequiresHandle={kind="boolean",default=true},CanBeDropped={kind="boolean",default=true}},
    Players={MaxPlayers={kind="integer",default=50,min=1}},
    Player={UserId={kind="number",default=0,min=0},DisplayName={kind="string",default=""},
        Character={kind="optionalInstance",instanceClass="Model",default=nil},
        Team={kind="optionalInstance",instanceClass="Team",default=nil},
        Neutral={kind="boolean",default=true},
        RespawnLocation={kind="optionalInstance",instanceClass="SpawnLocation",default=nil}},
    ValueBase={Value={kind="variant",default=nil,optional=true}},
    BoolValue={Value={kind="boolean",default=false}},
    NumberValue={Value={kind="number",default=0}},
    IntValue={Value={kind="integer",default=0}},
    StringValue={Value={kind="string",default=""}},
    ObjectValue={Value={kind="optionalInstance",default=nil,optional=true}},
    Vector2Value={Value={kind="Vector2",default=Vector2.new()}},
    Vector3Value={Value={kind="Vector3",default=Vector3.new()}},
    Color3Value={Value={kind="Color3",default=Color3.new()}},
    CFrameValue={Value={kind="CFrame",default=CFrame.identity}},
}
local function classIsA(className,expected)
    if expected=="Instance" then return true end
    local current=className
    while current do if current==expected then return true end; current=classParents[current] end
    return false
end
local function findDescriptor(className,key)
    local current=className
    while current do
        local descriptor=properties[current] and properties[current][key]
        if descriptor then return descriptor end
        current=classParents[current]
    end
    return nil
end
local function validateProperty(className,key,value)
    local descriptor=findDescriptor(className,key)
    assert(descriptor,"[DARKZ] invalid property '"..key.."' for "..className)
    if value==nil and descriptor.optional then return end
    local kind=descriptor.kind
    local valid=false
    if kind=="string" or kind=="number" or kind=="boolean" or kind=="function" then valid=type(value)==kind
    elseif kind=="variant" then
        local t=type(value)
        valid=t=="string" or t=="boolean" or (t=="number" and value==value and value~=math.huge and value~=-math.huge)
            or isType(value,"Vector2") or isType(value,"Vector2int16") or isType(value,"Vector3") or isType(value,"Color3")
            or isType(value,"CFrame") or isType(value,"Rect") or isType(value,"UDim") or isType(value,"UDim2")
    elseif kind=="integer" then valid=type(value)=="number" and value==value and value~=math.huge and value~=-math.huge and value%1==0
    elseif kind=="optionalInstance" then
        valid=value==nil or (type(value)=="table" and value._properties~=nil)
        if valid and value~=nil and descriptor.instanceClass then valid=value:IsA(descriptor.instanceClass) end
    elseif kind=="enum" then valid=isType(value,"EnumItem") and value._enumType==descriptor.enum
    else valid=isType(value,kind) end
    if not valid then
        local expected=descriptor.enum or kind
        if kind=="CFrame" then expected="CoordinateFrame" end
        error("Unable to assign property "..key..". "..expected.." expected, got "..typeof(value),0)
    end
    if kind=="number" or kind=="integer" then
        assert(value==value and value~=math.huge and value~=-math.huge,"[DARKZ] property "..key.." must be finite")
        if descriptor.min then assert(value>=descriptor.min,"[DARKZ] property "..key.." below minimum") end
        if descriptor.max then assert(value<=descriptor.max,"[DARKZ] property "..key.." above maximum") end
    end
end

local SignalClass = Signal
local objectMethods = {}
local reconcileScriptLifecycle
local stopScript
local services
local collectionService
local playersService,teamsService,debrisService,runService
local notifyTagAdded,notifyTagRemoved,reconcileTagMembership
local getAttachmentWorldCFrame,setAttachmentWorldCFrame
local stepTweens,cancelTweensForInstance
local destroyTween
local tagAddedSignals,tagRemovedSignals={}, {}
local activeTagCounts={}
local function makeObject(className,name)
    assert(className=="Instance" or classParents[className]~=nil,"[DARKZ] unsupported Instance class: "..tostring(className))
    local object={_className=className,_parent=nil,_children={},_attributes={},_tags={},_attributeSignals={},_propertySignals={},_destroyed=false,_destroying=false,_parentLocked=false,_properties={}}
    local chain={}; local current=className
    while current do table.insert(chain,current); current=classParents[current] end
    for i=#chain,1,-1 do
        for key,descriptor in pairs(properties[chain[i]] or {}) do
            if descriptor.default~=nil then object._properties[key]=descriptor.default end
        end
    end
    local defaultNames={BindableEvent="Event",BindableFunction="Function",BoolValue="Value",IntValue="Value",NumberValue="Value",StringValue="Value",ObjectValue="Value",CFrameValue="Value",Vector3Value="Value",Color3Value="Value",BrickColorValue="Value",RayValue="Value",IntConstrainedValue="Value",DoubleConstrainedValue="Value",BinaryStringValue="Value",BlockMesh="Mesh",CylinderMesh="Mesh",FileMesh="Mesh",SpecialMesh="Mesh",WedgePart="Wedge",CornerWedgePart="CornerWedge",TrussPart="Truss",UnionOperation="Union",NegateOperation="NegativePart",IntersectOperation="Intersection",Shirt="Clothing",Pants="Clothing",ShirtGraphic="Shirt Graphic",BodyColors="Body Colors",Hint="Message",NumberPose="Pose",Plane="PlaneConstraint",BloomEffect="Bloom",BlurEffect="Blur",ColorCorrectionEffect="ColorCorrection",ColorGradingEffect="ColorGrading",DepthOfFieldEffect="DepthOfField",SunRaysEffect="SunRays",FloatCurve="Instance",TeleportOptions="Instance",DataStoreOptions="Instance",GetTextBoundsParams="Instance"}
    object._properties.Name=name or defaultNames[className] or className
    if classIsA(className,"Model") then object._modelScale=1 end
    object.ChildAdded=SignalClass.new(); object.ChildRemoved=SignalClass.new()
    object.DescendantAdded=SignalClass.new(); object.DescendantRemoving=SignalClass.new()
    object.AncestryChanged=SignalClass.new(); object.Changed=SignalClass.new(); object.AttributeChanged=SignalClass.new()
    object.Destroying=SignalClass.new()
    if className=="BindableEvent" then object.Event=SignalClass.new(); object.Event._bindable=true end
    if classIsA(className,"BasePart") then
        object.Touched=SignalClass.new()
        object.TouchEnded=SignalClass.new()
        object.LocalSimulationTouched=SignalClass.new()
    end
    if className=="Tween" then object.Completed=SignalClass.new() end
    if className=="Player" then
        object.CharacterAdded=SignalClass.new()
        object.CharacterRemoving=SignalClass.new()
    elseif className=="Team" then
        object.PlayerAdded=SignalClass.new()
        object.PlayerRemoved=SignalClass.new()
    end
    local mt={}
    mt.__tostring=function(self) return tostring(self.Name) end
    mt.__index=function(self,key)
        if key=="ClassName" then return self._className end
        if key=="Parent" then return self._parent end
        if key=="UniqueId" or key=="SourceAssetId" then
            error("The current thread cannot read '"..key.."' (lacking capability RobloxScript)",0)
        end
        if key=="Position" and classIsA(self._className,"BasePart") then return self._properties.CFrame.Position end
        if classIsA(self._className,"Attachment") then
            if key=="Position" then return self._properties.CFrame.Position end
            if key=="Orientation" then
                local x,y,z=self._properties.CFrame:ToOrientation()
                return Vector3.new(math.deg(x),math.deg(y),math.deg(z))
            end
            if key=="Axis" then return self._properties.CFrame.RightVector end
            if key=="SecondaryAxis" then return self._properties.CFrame.UpVector end
            if key=="WorldCFrame" then return getAttachmentWorldCFrame(self) end
            if key=="WorldPosition" then return getAttachmentWorldCFrame(self).Position end
            if key=="WorldOrientation" then
                local x,y,z=getAttachmentWorldCFrame(self):ToOrientation()
                return Vector3.new(math.deg(x),math.deg(y),math.deg(z))
            end
            if key=="WorldAxis" then return getAttachmentWorldCFrame(self).RightVector end
            if key=="WorldSecondaryAxis" then return getAttachmentWorldCFrame(self).UpVector end
        end
        local value=self._properties[key]
        if value~=nil then return value end
        if findDescriptor(self._className,key) then return nil end
        -- Raw host members (service methods and engine-owned signals) override
        -- generic Instance methods when a service defines the same API name.
        local rawValue=rawget(self,key)
        if rawValue~=nil then return rawValue end
        local method=objectMethods[key]
        if method then
            return function(...)
                if select(1,...)~=self then
                    error("Expected ':' not '.' calling member function "..tostring(key),0)
                end
                return method(...)
            end
        end
        -- Exact child names are resolved before Roblox's lowercase-first-letter
        -- compatibility lookup, so a child named "anchored" shadows that alias.
        for _,child in ipairs(self._children) do
            if child.Name==key then return child end
        end
        if type(key)=="string" and #key>0 then
            local canonical=string.upper(string.sub(key,1,1))..string.sub(key,2)
            if canonical~=key then
                local aliasValue=self._properties[canonical]
                if aliasValue~=nil then return aliasValue end
                if findDescriptor(self._className,canonical) then return nil end
                local aliasRaw=rawget(self,canonical)
                if aliasRaw~=nil then return aliasRaw end
                local aliasMethod=objectMethods[canonical]
                if aliasMethod then
                    return function(...)
                        if select(1,...)~=self then
                            error("Expected ':' not '.' calling member function "..canonical,0)
                        end
                        return aliasMethod(...)
                    end
                end
            end
        end
        if type(key)=="string" and string.sub(key,1,1)=="_" then return nil end
        error(tostring(key).." is not a valid member of "..self._className.." \""..tostring(self.Name).."\"",0)
    end
    mt.__newindex=function(self,key,value)
        if key=="ClassName" then error("[DARKZ] ClassName is read-only",2) end
        if key=="UniqueId" or key=="SourceAssetId" then
            error("The current thread cannot write '"..key.."' (lacking capability RobloxScript)",0)
        end
        if classIsA(self._className,"Tween") and
            (key=="Instance" or key=="TweenInfo" or key=="PlaybackState") then
            error("[DARKZ] Tween."..key.." is read-only",2)
        end
        if key=="Parent" then
            local internalDestroyDetach=rawget(self,"_destroyInternal")==true and value==nil
            if self._parentLocked and not internalDestroyDetach then
                local lockedName=self:GetFullName()
                if self.Parent==game then lockedName=self.Name end
                error("The Parent property of "..lockedName.." is locked, current parent: "
                    ..(self.Parent and self.Parent.Name or "NULL")..", new parent "..(value and value.Name or "NULL"),0)
            end
            -- Consume the one-shot bypass before firing any ancestry callbacks;
            -- callbacks during Destroy must still observe the Parent lock.
            if internalDestroyDetach then rawset(self,"_destroyInternal",nil) end
            local old=self._parent
            if old==value then return end
            if value~=nil then
                assert(type(value)=="table" and value._properties,"[DARKZ] Parent must be an Instance")
                if value==self then error("Attempt to set "..self.ClassName.." as its own parent",0) end
                if value:IsDescendantOf(self) then
                    error("Attempt to set parent of "..self.ClassName.." to "..value:GetFullName().." would result in circular reference",0)
                end
                assert(not self._destroyed and not self._destroying and not value._destroyed and not value._destroying,"[DARKZ] destroyed instances cannot be parented")
            end
            assert(not rawget(self,"_parentMutation"),"[DARKZ] reentrant Parent mutation is not allowed during ancestry notifications")
            local descendants={self}
            for _,descendant in ipairs(self:GetDescendants()) do table.insert(descendants,descendant) end
            local oldAncestors,oldAncestorSet={},{}
            local cursor=old
            while cursor do
                table.insert(oldAncestors,cursor); oldAncestorSet[cursor]=true
                cursor=cursor.Parent
            end
            local newAncestors,newAncestorSet={},{}
            cursor=value
            while cursor do
                table.insert(newAncestors,cursor); newAncestorSet[cursor]=true
                cursor=cursor.Parent
            end
            local oldInDataModel=game~=nil and oldAncestorSet[game]==true
            local newInDataModel=game~=nil and newAncestorSet[game]==true
            local removedAncestors,addedAncestors={},{}
            for _,ancestor in ipairs(oldAncestors) do
                if not newAncestorSet[ancestor] then table.insert(removedAncestors,ancestor) end
            end
            for _,ancestor in ipairs(newAncestors) do
                if not oldAncestorSet[ancestor] then table.insert(addedAncestors,ancestor) end
            end
            -- Prevent reparenting the moving root from its own removal callback.
            -- Descendants may independently move out while an ancestor is removed.
            rawset(self,"_parentMutation",true)
            -- DescendantRemoving is sent descendant-first, with each removed
            -- ancestor notified before proceeding to the next descendant.
            for _,descendant in ipairs(descendants) do
                if descendant==self or descendant:IsDescendantOf(self) then
                    for _,ancestor in ipairs(removedAncestors) do ancestor.DescendantRemoving:Fire(descendant) end
                end
            end
            if old then
                for i=#old._children,1,-1 do if old._children[i]==self then table.remove(old._children,i); break end end
            end
            rawset(self,"_parent",value)
            if value then table.insert(value._children,self) end
            if old then old.ChildRemoved:Fire(self) end
            if value then value.ChildAdded:Fire(self) end
            -- AncestryChanged uses post-order depth-first traversal: deepest
            -- descendants first, then each ancestor, with the changed root last.
            local ancestryOrder={}
            local function collectAncestryOrder(node)
                for _,child in ipairs(node._children) do collectAncestryOrder(child) end
                table.insert(ancestryOrder,node)
            end
            collectAncestryOrder(self)
            for _,descendant in ipairs(ancestryOrder) do descendant.AncestryChanged:Fire(self,value) end
            self.Changed:Fire("Parent")
            local signal=self._propertySignals.Parent
            if signal then signal:Fire() end
            if value then
                for _,ancestor in ipairs(addedAncestors) do
                    for _,descendant in ipairs(descendants) do ancestor.DescendantAdded:Fire(descendant) end
                end
            end
            rawset(self,"_parentMutation",false)
            if reconcileTagMembership and oldInDataModel~=newInDataModel then
                reconcileTagMembership(descendants,oldInDataModel,newInDataModel)
            end
            if reconcileScriptLifecycle then
                for _,descendant in ipairs(descendants) do reconcileScriptLifecycle(descendant) end
            end
            return
        end
        -- BrickColor is a legacy API member whose lowercase spelling is
        -- itself accepted for assignment; other lowercase property aliases
        -- remain read-only fallbacks.
        if key=="brickColor" and classIsA(self._className,"BasePart") then key="BrickColor" end
        if classIsA(self._className,"Attachment") then
            if key=="WorldCFrame" then
                assert(isType(value,"CFrame"),"Attachment.WorldCFrame expects CFrame")
                setAttachmentWorldCFrame(self,value)
                return
            elseif key=="WorldPosition" then
                assert(isType(value,"Vector3"),"Attachment.WorldPosition expects Vector3")
                local currentWorld=getAttachmentWorldCFrame(self)
                setAttachmentWorldCFrame(self,CFrame.new(value)*currentWorld.Rotation)
                return
            elseif key=="WorldOrientation" then
                assert(isType(value,"Vector3"),"Attachment.WorldOrientation expects Vector3")
                local currentWorld=getAttachmentWorldCFrame(self)
                setAttachmentWorldCFrame(self,CFrame.new(currentWorld.Position)*CFrame.fromOrientation(
                    math.rad(value.X),math.rad(value.Y),math.rad(value.Z)))
                return
            elseif key=="WorldAxis" or key=="WorldSecondaryAxis" then
                assert(isType(value,"Vector3") and value.Magnitude>0,"Attachment world axes expect a non-zero Vector3")
                local parentWorld=getAttachmentWorldCFrame(self)*self.CFrame:Inverse()
                local localAxis=parentWorld:VectorToObjectSpace(value.Unit)
                local localRight=self.CFrame.RightVector
                local localUp=self.CFrame.UpVector
                if key=="WorldAxis" then localRight=localAxis else localUp=localAxis end
                localRight=localRight.Unit
                localUp=(localUp-localRight*localRight:Dot(localUp)).Unit
                if localUp.Magnitude==0 then localUp=Vector3.yAxis end
                setAttachmentWorldCFrame(self,parentWorld*CFrame.fromMatrix(self.CFrame.Position,localRight,localUp))
                return
            elseif key=="Position" then
                assert(isType(value,"Vector3"),"Attachment.Position expects Vector3")
                local frame=self._properties.CFrame
                self.CFrame=frame+(value-frame.Position)
                return
            elseif key=="Orientation" then
                assert(isType(value,"Vector3"),"Attachment.Orientation expects Vector3")
                self.CFrame=CFrame.new(self._properties.CFrame.Position)*CFrame.fromOrientation(
                    math.rad(value.X),math.rad(value.Y),math.rad(value.Z))
                return
            elseif key=="Axis" or key=="SecondaryAxis" then
                assert(isType(value,"Vector3") and value.Magnitude>0,"Attachment axes expect a non-zero Vector3")
                local frame=self._properties.CFrame
                local right=key=="Axis" and value.Unit or frame.RightVector
                local up=key=="SecondaryAxis" and value.Unit or frame.UpVector
                up=(up-right*right:Dot(up)).Unit
                if up.Magnitude==0 then up=Vector3.yAxis end
                self.CFrame=CFrame.fromMatrix(frame.Position,right,up)
                return
            end
        end
        local descriptor=findDescriptor(self._className,key)
        if descriptor then
            -- Roblox's property bridge performs several permissive conversions
            -- before validation. Keep the conversion local to property writes;
            -- method arguments remain strictly typed.
            if descriptor.kind=="boolean" and (classIsA(self._className,"BasePart") or key=="Sandboxed") then
                value=value~=nil and value~=false
            elseif (descriptor.kind=="number" or descriptor.kind=="integer")
                and classIsA(self._className,"BasePart") then
                if type(value)=="string" then value=tonumber(value) or 0
                elseif type(value)~="number" then value=0 end
            elseif descriptor.kind=="string" and key=="Name" then
                if value==nil then error("Unable to assign property Name. string expected, got nil",0) end
                if type(value)=="number" then value=tostring(value) end
            elseif descriptor.kind=="enum" then
                local originalValue=value
                local enumType=Enum[descriptor.enum]
                if type(value)=="string" and enumType then
                    value=enumType[value]
                elseif type(value)=="number" and enumType then
                    for _,item in ipairs(enumType:GetEnumItems()) do
                        if item.Value==value then value=item; break end
                    end
                    -- Material's legacy numeric IDs are not ordinal enum indices.
                    if descriptor.enum=="Material" and originalValue==288 then value=Enum.Material.Neon end
                end
                if value==nil or (type(originalValue)=="number" and value==originalValue) then
                    local shown=type(originalValue)=="string" and ('"'..originalValue..'"') or tostring(originalValue)
                    error("Unable to assign property "..key..". Invalid value "..shown.." for enum "..descriptor.enum,0)
                end
            end
            validateProperty(self._className,key,value)
            if self._properties[key]==value then return end
            if key=="Size" and classIsA(self._className,"BasePart") then
                assert(value.X>=0 and value.Y>=0 and value.Z>=0,"BasePart.Size components must be non-negative")
            end
            if key=="Position" and classIsA(self._className,"BasePart") then
                local nextFrame=self._properties.CFrame + (value-self._properties.CFrame.Position)
                self._properties.CFrame=nextFrame
                for _,changedKey in ipairs({"Position","CFrame"}) do
                    local signal=self._propertySignals[changedKey]; if signal then signal:Fire() end
                    self.Changed:Fire(changedKey)
                end
                return
            end
            if key=="CFrame" and classIsA(self._className,"Attachment") then
                self._properties.CFrame=value
                for _,changedKey in ipairs({"CFrame","Position","Orientation","Axis","SecondaryAxis",
                    "WorldCFrame","WorldPosition","WorldOrientation","WorldAxis","WorldSecondaryAxis"}) do
                    local signal=self._propertySignals[changedKey]; if signal then signal:Fire() end
                    self.Changed:Fire(changedKey)
                end
                return
            end
            if key=="CFrame" and classIsA(self._className,"BasePart") then
                self._properties.CFrame=value
                for _,changedKey in ipairs({"CFrame","Position"}) do
                    local signal=self._propertySignals[changedKey]; if signal then signal:Fire() end
                    self.Changed:Fire(changedKey)
                end
                return
            end
            if key=="Disabled" and classIsA(self._className,"BaseScript") then
                self._properties.Disabled=value
                self._properties.Enabled=not value
                for _,changedKey in ipairs({"Disabled","Enabled"}) do
                    local signal=self._propertySignals[changedKey]; if signal then signal:Fire() end
                    self.Changed:Fire(changedKey)
                end
                if reconcileScriptLifecycle then reconcileScriptLifecycle(self) end
                return
            end
            if key=="Enabled" and classIsA(self._className,"BaseScript") then
                self._properties.Enabled=value
                self._properties.Disabled=not value
                for _,changedKey in ipairs({"Enabled","Disabled"}) do
                    local signal=self._propertySignals[changedKey]; if signal then signal:Fire() end
                    self.Changed:Fire(changedKey)
                end
                if reconcileScriptLifecycle then reconcileScriptLifecycle(self) end
                return
            end
            if key=="RunContext" and classIsA(self._className,"BaseScript") and stopScript then
                stopScript(self)
            end
            if key=="Character" and self:IsA("Player") then
                local previousCharacter=self._properties.Character
                if previousCharacter==value then return end
                if previousCharacter then self.CharacterRemoving:Fire(previousCharacter) end
                self._properties.Character=value
                local characterSignal=self._propertySignals.Character
                if characterSignal then characterSignal:Fire() end
                self.Changed:Fire("Character")
                if value then self.CharacterAdded:Fire(value) end
                return
            end
            if key=="Team" and self:IsA("Player") then
                local previousTeam=self._properties.Team
                if previousTeam==value then return end
                if previousTeam then previousTeam.PlayerRemoved:Fire(self) end
                self._properties.Team=value
                local teamSignal=self._propertySignals.Team
                if teamSignal then teamSignal:Fire() end
                self.Changed:Fire("Team")
                if value then value.PlayerAdded:Fire(self) end
                return
            end
            self._properties[key]=value
            local signal=self._propertySignals[key]; if signal then signal:Fire() end
            self.Changed:Fire(key)
            if key=="RunContext" and reconcileScriptLifecycle then reconcileScriptLifecycle(self) end
            return
        end
        error(tostring(key).." is not a valid member of "..self._className.." \""..tostring(self.Name).."\"",0)
    end
    return setmetatable(object,mt)
end

function objectMethods:IsA(expected)
    assert(type(expected)=="string","IsA expects a class name")
    return classIsA(self._className,expected)
end
function objectMethods:AddTag(tag)
    assert(type(tag)=="string" and #tag>0,"AddTag expects a non-empty string")
    if self._tags[tag] then return end
    self._tags[tag]=true
    if notifyTagAdded then notifyTagAdded(self,tag) end
end
function objectMethods:RemoveTag(tag)
    assert(type(tag)=="string" and #tag>0,"RemoveTag expects a non-empty string")
    if not self._tags[tag] then return end
    self._tags[tag]=nil
    if notifyTagRemoved then notifyTagRemoved(self,tag) end
end
function objectMethods:HasTag(tag)
    assert(type(tag)=="string" and #tag>0,"HasTag expects a non-empty string")
    return self._tags[tag]==true
end
function objectMethods:GetTags()
    local result={}
    for tag in pairs(self._tags) do table.insert(result,tag) end
    table.sort(result)
    return result
end
function objectMethods:GetClosestPointOnSurface(worldPoint)
    assert(self:IsA("BasePart"),"GetClosestPointOnSurface is only valid on BasePart")
    assert(isType(worldPoint,"Vector3"),"GetClosestPointOnSurface expects a Vector3")
    assert(self.ClassName=="Part" and self.Shape==Enum.PartType.Block,
        "[DARKZ] GetClosestPointOnSurface currently supports only block Part geometry")
    local localPoint=self.CFrame:PointToObjectSpace(worldPoint)
    local half=self.Size*0.5
    local inside=math.abs(localPoint.X)<=half.X and math.abs(localPoint.Y)<=half.Y and math.abs(localPoint.Z)<=half.Z
    if inside then return worldPoint end
    local closest=Vector3.new(
        math.clamp(localPoint.X,-half.X,half.X),
        math.clamp(localPoint.Y,-half.Y,half.Y),
        math.clamp(localPoint.Z,-half.Z,half.Z))
    return self.CFrame:PointToWorldSpace(closest)
end

local function attachmentBasePart(attachment)
    local current=attachment and attachment.Parent
    while current do
        if current:IsA("BasePart") then return current end
        current=current.Parent
    end
    return nil
end
local function getJointParts(joint)
    local part0,part1
    if joint:IsA("JointInstance") or joint:IsA("WeldConstraint") then
        part0,part1=joint.Part0,joint.Part1
    elseif joint:IsA("Constraint") then
        part0=attachmentBasePart(joint.Attachment0)
        part1=attachmentBasePart(joint.Attachment1)
    else
        return nil,nil
    end
    if not part0 or not part1 or not part0:IsA("BasePart") or not part1:IsA("BasePart") then
        return nil,nil
    end
    if not services or not services.Workspace
        or not joint:IsDescendantOf(services.Workspace)
        or not part0:IsDescendantOf(services.Workspace)
        or not part1:IsDescendantOf(services.Workspace) then
        return nil,nil
    end
    if joint.Enabled==false then return nil,nil end
    return part0,part1
end
function objectMethods:GetJoints()
    assert(self:IsA("BasePart"),"GetJoints is only valid on BasePart")
    local result={}
    if not services or not services.Workspace or not self:IsDescendantOf(services.Workspace) then return result end
    for _,candidate in ipairs(services.Workspace:GetDescendants()) do
        if candidate:IsA("JointInstance") or candidate:IsA("WeldConstraint") or candidate:IsA("Constraint") then
            local part0,part1=getJointParts(candidate)
            if part0 and (part0==self or part1==self) then table.insert(result,candidate) end
        end
    end
    return result
end
function objectMethods:GetConnectedParts(recursive)
    assert(self:IsA("BasePart"),"GetConnectedParts is only valid on BasePart")
    assert(recursive==nil or type(recursive)=="boolean","recursive must be a boolean")
    recursive=recursive==true
    local result,visited={}, {[self]=true}
    local queue={self}
    local head=1
    while head<=#queue do
        local current=queue[head]
        head+=1
        for _,joint in ipairs(current:GetJoints()) do
            if joint:IsA("Weld") or joint:IsA("Motor6D") or joint:IsA("WeldConstraint") then
                local part0,part1=getJointParts(joint)
                local other=part0==current and part1 or (part1==current and part0 or nil)
                if other and not visited[other] then
                    visited[other]=true
                    table.insert(result,other)
                    if recursive then table.insert(queue,other) end
                end
            end
        end
        if not recursive then break end
    end
    return result
end
function objectMethods:BreakJoints()
    assert(self:IsA("BasePart"),"BreakJoints is only valid on BasePart")
    local joints=self:GetJoints()
    for _,joint in ipairs(joints) do joint:Destroy() end
end

function objectMethods:GetPivot()
    assert(self:IsA("PVInstance"),"GetPivot is only valid on PVInstance")
    if self:IsA("BasePart") then
        return self.CFrame*self.PivotOffset
    elseif self:IsA("Model") then
        if self.PrimaryPart then return self.PrimaryPart:GetPivot() end
        return self.WorldPivot
    end
    return self.CFrame
end
function objectMethods:PivotTo(targetPivot)
    assert(self:IsA("PVInstance"),"PivotTo is only valid on PVInstance")
    assert(isType(targetPivot,"CFrame"),"PivotTo expects a CFrame")
    local delta=targetPivot*self:GetPivot():Inverse()
    if self:IsA("BasePart") then
        self.CFrame=delta*self.CFrame
    elseif self:IsA("Model") then
        for _,descendant in ipairs(self:GetDescendants()) do
            if descendant:IsA("BasePart") then descendant.CFrame=delta*descendant.CFrame end
        end
        if not self.PrimaryPart then self.WorldPivot=targetPivot end
    else
        self.CFrame=delta*self.CFrame
    end
end
function objectMethods:GetBoundingBox()
    assert(self:IsA("Model"),"GetBoundingBox is only valid on Model")
    local pivot=self:GetPivot()
    local minimum=Vector3.new(math.huge,math.huge,math.huge)
    local maximum=Vector3.new(-math.huge,-math.huge,-math.huge)
    local found=false
    for _,descendant in ipairs(self:GetDescendants()) do
        if descendant:IsA("BasePart") then
            found=true
            local localFrame=pivot:ToObjectSpace(descendant.CFrame)
            local half=descendant.Size*0.5
            for _,xSign in ipairs({-1,1}) do
                for _,ySign in ipairs({-1,1}) do
                    for _,zSign in ipairs({-1,1}) do
                        local corner=localFrame*Vector3.new(half.X*xSign,half.Y*ySign,half.Z*zSign)
                        minimum=Vector3.new(math.min(minimum.X,corner.X),math.min(minimum.Y,corner.Y),math.min(minimum.Z,corner.Z))
                        maximum=Vector3.new(math.max(maximum.X,corner.X),math.max(maximum.Y,corner.Y),math.max(maximum.Z,corner.Z))
                    end
                end
            end
        end
    end
    if not found then return pivot,Vector3.new() end
    local size=maximum-minimum
    local center=(minimum+maximum)*0.5
    return pivot*CFrame.new(center),size
end
function objectMethods:GetExtentsSize()
    local _,size=self:GetBoundingBox()
    return size
end
function objectMethods:GetScale()
    assert(self:IsA("Model"),"GetScale is only valid on Model")
    return self._modelScale or 1
end
function objectMethods:ScaleTo(targetScale)
    assert(self:IsA("Model"),"ScaleTo is only valid on Model")
    assert(type(targetScale)=="number" and targetScale==targetScale and targetScale>0
        and targetScale<math.huge,"ScaleTo expects a finite positive scale factor")
    local currentScale=self._modelScale or 1
    if targetScale==currentScale then return end
    local ratio=targetScale/currentScale
    local pivot=self:GetPivot()
    for _,descendant in ipairs(self:GetDescendants()) do
        if descendant:IsA("BasePart") then
            local relative=pivot:ToObjectSpace(descendant.CFrame)
            descendant.CFrame=pivot*CFrame.new(relative.Position*ratio)*relative.Rotation
            descendant.Size=descendant.Size*ratio
            local offset=descendant.PivotOffset
            descendant.PivotOffset=CFrame.new(offset.Position*ratio)*offset.Rotation
        elseif descendant:IsA("Attachment") then
            local frame=descendant.CFrame
            descendant.CFrame=CFrame.new(frame.Position*ratio)*frame.Rotation
        elseif descendant:IsA("Model") then
            descendant._modelScale=(descendant._modelScale or 1)*ratio
            if not descendant.PrimaryPart then
                local relative=pivot:ToObjectSpace(descendant.WorldPivot)
                descendant.WorldPivot=pivot*CFrame.new(relative.Position*ratio)*relative.Rotation
            end
        end
    end
    self._modelScale=targetScale
end
function objectMethods:GetPrimaryPartCFrame()
    assert(self:IsA("Model"),"GetPrimaryPartCFrame is only valid on Model")
    assert(self.PrimaryPart,"Model.PrimaryPart is not assigned")
    return self.PrimaryPart.CFrame
end
function objectMethods:SetPrimaryPartCFrame(targetCFrame)
    assert(self:IsA("Model"),"SetPrimaryPartCFrame is only valid on Model")
    assert(self.PrimaryPart,"Model.PrimaryPart is not assigned")
    assert(isType(targetCFrame,"CFrame"),"SetPrimaryPartCFrame expects a CFrame")
    self:PivotTo(targetCFrame)
end
function objectMethods:MoveTo(position)
    assert(self:IsA("Model"),"MoveTo is only valid on Model")
    assert(isType(position,"Vector3"),"MoveTo expects a Vector3")
    local pivot=self:GetPivot()
    self:PivotTo(CFrame.new(position)*pivot.Rotation)
end
function objectMethods:GetWorldCFrame()
    assert(self:IsA("Attachment"),"GetWorldCFrame is only valid on Attachment")
    return getAttachmentWorldCFrame(self)
end
getAttachmentWorldCFrame=function(attachment)
    local ancestor=attachment.Parent
    while ancestor do
        if ancestor:IsA("Attachment") then return getAttachmentWorldCFrame(ancestor)*attachment.CFrame end
        if ancestor:IsA("BasePart") then return ancestor.CFrame*attachment.CFrame end
        if ancestor:IsA("PVInstance") then return ancestor:GetPivot()*attachment.CFrame end
        ancestor=ancestor.Parent
    end
    return attachment.CFrame
end
setAttachmentWorldCFrame=function(attachment,worldFrame)
    local ancestor=attachment.Parent
    while ancestor do
        if ancestor:IsA("Attachment") then
            attachment.CFrame=getAttachmentWorldCFrame(ancestor):ToObjectSpace(worldFrame)
            return
        end
        if ancestor:IsA("BasePart") then
            attachment.CFrame=ancestor.CFrame:ToObjectSpace(worldFrame)
            return
        end
        if ancestor:IsA("PVInstance") then
            attachment.CFrame=ancestor:GetPivot():ToObjectSpace(worldFrame)
            return
        end
        ancestor=ancestor.Parent
    end
    attachment.CFrame=worldFrame
end
function objectMethods:GetPlayers()
    assert(self:IsA("Team"),"GetPlayers is only valid on Team")
    local result={}
    local servicePlayers=playersService and playersService:GetPlayers() or {}
    for _,player in ipairs(servicePlayers) do
        if player.Team==self then table.insert(result,player) end
    end
    return result
end
function objectMethods:FindFirstDescendant(name)
    assert(type(name)=="string","FindFirstDescendant expects a name")
    for _,descendant in ipairs(self:GetDescendants()) do
        if descendant.Name==name then return descendant end
    end
    return nil
end
function objectMethods:GetChildren() return table.clone(self._children) end
function objectMethods:GetDescendants()
    local result={}
    local function visit(parent) for _,child in ipairs(parent._children) do table.insert(result,child); visit(child) end end
    visit(self); return result
end
function objectMethods:FindFirstChild(name,recursive)
    if name==nil then error("Argument 1 missing or nil",0) end
    assert(type(name)=="string","FindFirstChild expects a name")
    assert(recursive==nil or type(recursive)=="boolean","recursive must be a boolean")
    for _,child in ipairs(self._children) do if child.Name==name then return child end end
    if recursive then for _,child in ipairs(self._children) do local found=child:FindFirstChild(name,true); if found then return found end end end
    return nil
end
function objectMethods:FindFirstChildOfClass(className)
    assert(type(className)=="string","FindFirstChildOfClass expects a class name")
    for _,child in ipairs(self._children) do if child.ClassName==className then return child end end
    return nil
end
function objectMethods:FindFirstChildWhichIsA(className,recursive)
    assert(type(className)=="string","FindFirstChildWhichIsA expects a class name")
    assert(recursive==nil or type(recursive)=="boolean","recursive must be a boolean")
    for _,child in ipairs(self._children) do if child:IsA(className) then return child end end
    if recursive then for _,child in ipairs(self._children) do local found=child:FindFirstChildWhichIsA(className,true); if found then return found end end end
    return nil
end
function objectMethods:IsDescendantOf(ancestor)
    assert(type(ancestor)=="table" and ancestor._properties~=nil,"IsDescendantOf expects an Instance")
    local current=self.Parent
    while current do if current==ancestor then return true end; current=current.Parent end
    return false
end
function objectMethods:GetFullName()
    local names={self.Name}; local current=self.Parent
    while current do table.insert(names,1,current.Name); current=current.Parent end
    return table.concat(names,".")
end
function objectMethods:GetAttribute(name)
    assert(type(name)=="string","GetAttribute expects a string name")
    return self._attributes[name]
end
function objectMethods:SetAttribute(name,value)
    assert(type(name)=="string" and #name>0,"attribute name must be a non-empty string")
    if value~=nil then
        local t=type(value)
        local supported=t=="string" or t=="boolean" or (t=="number" and value==value and value~=math.huge and value~=-math.huge)
            or isType(value,"Vector2") or isType(value,"Vector3") or isType(value,"Color3")
            or isType(value,"CFrame") or isType(value,"UDim") or isType(value,"UDim2")
        assert(supported,"unsupported attribute value")
    end
    local previous=self._attributes[name]
    if previous==value then return end
    self._attributes[name]=value
    self.AttributeChanged:Fire(name)
    local signal=self._attributeSignals[name]; if signal then signal:Fire() end
end
function objectMethods:GetAttributeChangedSignal(name)
    assert(type(name)=="string" and #name>0,"attribute name must be a non-empty string")
    if not self._attributeSignals[name] then self._attributeSignals[name]=SignalClass.new() end
    return self._attributeSignals[name]
end
function objectMethods:GetAttributes() return table.clone(self._attributes) end
function objectMethods:GetPropertyChangedSignal(property)
    assert(findDescriptor(self._className,property) or property=="Parent","[DARKZ] unknown property signal: "..tostring(property))
    if not self._propertySignals[property] then self._propertySignals[property]=SignalClass.new() end
    return self._propertySignals[property]
end
function objectMethods:ClearAllChildren()
    for _,child in ipairs(self:GetChildren()) do child:Destroy() end
end
function objectMethods:Destroy()
    if self._destroyed or self._destroying then return end
    local originalChildren=table.clone(self._children)
    self._destroying=true
    self._parentLocked=true
    -- Destroying is delivered immediately so its listeners run before the
    -- instance disconnects its signal connections during teardown.
    local previousSignalBehavior=DARKZ_SIGNAL_BEHAVIOR
    DARKZ_SIGNAL_BEHAVIOR="immediate"
    self.Destroying:Fire()
    DARKZ_SIGNAL_BEHAVIOR=previousSignalBehavior
    if destroyTween and self:IsA("Tween") then destroyTween(self) end
    if cancelTweensForInstance then cancelTweensForInstance(self) end
    if stopScript then stopScript(self) end
    -- Detach the root first, then destroy the original child snapshot even if
    -- a DescendantRemoving callback moved one of those children elsewhere.
    rawset(self,"_destroyInternal",true)
    self.Parent=nil
    rawset(self,"_destroyInternal",nil)
    for _,child in ipairs(originalChildren) do
        if not child._destroyed then child:Destroy() end
    end
    self:ClearAllChildren()
    self._destroyed=true
    self._destroying=false
    -- Destroying was explicitly dispatched in immediate mode above, so
    -- all signal connections can now be torn down without queuing scheduler work.
    for key,value in pairs(self) do
        if type(value)=="table" and getmetatable(value)==SignalClass then value:Destroy() end
    end
    for _,signal in pairs(self._propertySignals) do signal:Destroy() end
    for _,signal in pairs(self._attributeSignals) do signal:Destroy() end
end
function objectMethods:Clone()
    assert(not self._destroyed and not self._destroying,"[DARKZ] cannot clone a destroyed Instance")
    if self:IsA("Tween") or not self.Archivable then return nil end
    local clone=makeObject(self._className,self.Name)
    if self._modelScale~=nil then clone._modelScale=self._modelScale end
    for key,value in pairs(self._properties) do clone._properties[key]=value end
    for key,value in pairs(self._attributes) do clone._attributes[key]=value end
    for tag in pairs(self._tags) do clone._tags[tag]=true end
    for _,child in ipairs(self._children) do
        if child.Archivable then child:Clone().Parent=clone end
    end
    return clone
end
function objectMethods:Fire(...)
    assert(self._className=="BindableEvent","Fire is only valid on BindableEvent")
    self.Event:Fire(...)
end
function objectMethods:Invoke(...)
    assert(self._className=="BindableFunction","Invoke is only valid on BindableFunction")
    local callback=self.OnInvoke
    assert(type(callback)=="function","BindableFunction.OnInvoke is not assigned")
    local args=table.pack(...)
    if cloneBindableArgs then args=cloneBindableArgs(args) end
    local result=table.pack(callback(table.unpack(args,1,args.n)))
    if cloneBindableArgs then result=cloneBindableArgs(result) end
    return table.unpack(result,1,result.n)
end

-- Deterministic cooperative scheduler --------------------------------------
local scheduler={now=0,deltaTime=1/60,_queue={},_nextId=0,maxQueue=4096,maxPerStep=256,_stepping=false}
local cancelledThreads=setmetatable({}, {__mode="k"})
local threadCleanups=setmetatable({}, {__mode="k"})
local function registerThreadCleanup(thread,callback)
    local callbacks=threadCleanups[thread]
    if not callbacks then callbacks={}; threadCleanups[thread]=callbacks end
    table.insert(callbacks,callback)
end
local function unregisterThreadCleanup(thread,callback)
    local callbacks=threadCleanups[thread]
    if not callbacks then return end
    for index=#callbacks,1,-1 do
        if callbacks[index]==callback then table.remove(callbacks,index); break end
    end
    if #callbacks==0 then threadCleanups[thread]=nil end
end
local function runThreadCleanups(thread)
    local callbacks=threadCleanups[thread]
    threadCleanups[thread]=nil
    if not callbacks then return end
    for index=#callbacks,1,-1 do
        local ok,err=pcall(callbacks[index])
        if not ok then safeWarn("task cleanup failed: "..tostring(err)) end
    end
end
local function enqueue(thread,wakeAt,args,waitStartedAt)
    assert(#scheduler._queue<scheduler.maxQueue,"[DARKZ] task queue limit exceeded")
    scheduler._nextId+=1
    table.insert(scheduler._queue,{thread=thread,wakeAt=wakeAt,args=args or table.pack(),id=scheduler._nextId,waitStartedAt=waitStartedAt})
end
enqueueSignalWaiter=function(thread,args)
    if coroutine.status(thread)=="suspended" then enqueue(thread,scheduler.now,args) end
end
enqueueSignalCallback=function(dispatch)
    local thread=coroutine.create(function()
        -- Dispatch one signal snapshot in reverse connection order. Each
        -- callback is started immediately as its own task; yielded listeners
        -- are rescheduled independently by the deterministic scheduler.
        for _,entry in ipairs(dispatch) do
            local connection=entry.connection
            if connection.Connected then
                task.spawn(function()
                    if not connection.Connected then return end
                    local ok,err=pcall(connection._callback,table.unpack(entry.args,1,entry.args.n))
                    if not ok then safeWarn("signal callback failed: "..tostring(err)) end
                end)
            end
        end
    end)
    enqueue(thread,scheduler.now,table.pack())
end
task={}
local function resolveTaskThread(functionOrThread,args)
    if type(functionOrThread)=="function" then
        return coroutine.create(functionOrThread),args
    end
    assert(type(functionOrThread)=="thread","task expects a function or coroutine")
    assert(coroutine.status(functionOrThread)=="suspended","task cannot schedule a running or dead coroutine")
    return functionOrThread,args
end
local function resumeImmediate(thread,args)
    local result=table.pack(coroutine.resume(thread,table.unpack(args,1,args.n)))
    if not result[1] then
        runThreadCleanups(thread)
        safeWarn("task failed: "..tostring(result[2]))
    elseif coroutine.status(thread)=="dead" then
        runThreadCleanups(thread)
    else
        local yielded=result[2]
        if type(yielded)=="table" and yielded.__darkz_wait then
            enqueue(thread,scheduler.now+(yielded.seconds or 0),table.pack(),scheduler.now)
        else
            enqueue(thread,scheduler.now,table.pack())
        end
    end
end
function task.spawn(functionOrThread,...)
    local thread,args=resolveTaskThread(functionOrThread,table.pack(...))
    if scheduler._stepping and coroutine.running() then
        resumeImmediate(thread,args)
    else
        enqueue(thread,scheduler.now,args)
    end
    return thread
end
function task.defer(functionOrThread,...)
    local thread,args=resolveTaskThread(functionOrThread,table.pack(...))
    enqueue(thread,scheduler.now,args)
    return thread
end
function task.delay(seconds,functionOrThread,...)
    assert(type(seconds)=="number" and seconds>=0 and seconds==seconds and seconds<math.huge,"invalid task.delay duration")
    local thread,args=resolveTaskThread(functionOrThread,table.pack(...))
    enqueue(thread,scheduler.now+seconds,args)
    return thread
end
function task.wait(seconds)
    assert(coroutine.running(),"task.wait must run in a coroutine")
    seconds=seconds or 0
    assert(type(seconds)=="number" and seconds>=0 and seconds==seconds and seconds<math.huge,"task.wait expects a finite non-negative number")
    return coroutine.yield({__darkz_wait=true,seconds=seconds})
end
local function removeScheduledThread(thread)
    for i=#scheduler._queue,1,-1 do
        if scheduler._queue[i].thread==thread then table.remove(scheduler._queue,i) end
    end
end
local function disconnectThreadWaiter(thread)
    local waitingConnection=signalWaitConnections[thread]
    if waitingConnection then
        waitingConnection:Disconnect()
        signalWaitConnections[thread]=nil
    end
end
function task.cancel(thread)
    assert(type(thread)=="thread","task.cancel expects a coroutine")
    local status=coroutine.status(thread)
    assert(status~="running","cannot cancel a currently running coroutine")
    if status=="dead" then return end
    removeScheduledThread(thread)
    disconnectThreadWaiter(thread)
    runThreadCleanups(thread)
    cancelledThreads[thread]=nil
    coroutine.close(thread)
end
local function stopThreadAfterCurrentResume(thread)
    local status=coroutine.status(thread)
    if status=="dead" then return end
    if status=="running" then
        -- BaseScript.Enabled=false drops the engine's reference. An actively
        -- executing thread finishes its current slice but is not resumed later.
        cancelledThreads[thread]=true
        return
    end
    task.cancel(thread)
end
function DARKZ_STEP(dt,budget)
    assert(type(dt)=="number" and dt>=0 and dt==dt and dt<math.huge,"dt must be finite and non-negative")
    scheduler._stepping=true
    scheduler.deltaTime=dt
    scheduler.now+=dt
    -- Advance only tweens that were already active at the start of this step.
    -- Tasks resumed below may start new tweens; those begin at this timestamp.
    if stepTweens then stepTweens(dt) end
    -- Heartbeat is a deferred signal for this frame; enqueue it before
    -- draining the scheduler so its listeners run in the same step.
    if runService then runService.Heartbeat:Fire(dt) end
    local resumed=0; budget=math.min(budget or scheduler.maxPerStep,scheduler.maxPerStep)
    while resumed<budget and #scheduler._queue>0 do
        table.sort(scheduler._queue,function(a,b) if a.wakeAt==b.wakeAt then return a.id<b.id end; return a.wakeAt<b.wakeAt end)
        local item=scheduler._queue[1]
        if item.wakeAt>scheduler.now then break end
        table.remove(scheduler._queue,1)
        if coroutine.status(item.thread)~="dead" then
            local resumeArgs=item.args
            if item.waitStartedAt~=nil then resumeArgs=table.pack(math.max(0,scheduler.now-item.waitStartedAt)) end
            local result=table.pack(coroutine.resume(item.thread,table.unpack(resumeArgs,1,resumeArgs.n)))
            if cancelledThreads[item.thread] then
                cancelledThreads[item.thread]=nil
                removeScheduledThread(item.thread)
                disconnectThreadWaiter(item.thread)
                runThreadCleanups(item.thread)
                if coroutine.status(item.thread)~="dead" then pcall(coroutine.close,item.thread) end
            elseif not result[1] then
                runThreadCleanups(item.thread)
                safeWarn("task failed: "..tostring(result[2]))
            elseif coroutine.status(item.thread)=="dead" then
                runThreadCleanups(item.thread)
            elseif coroutine.status(item.thread)~="dead" then
                local yielded=result[2]
                if type(yielded)=="table" and yielded.__darkz_wait then
                    local delay=yielded.seconds or 0
                    enqueue(item.thread,scheduler.now+delay,table.pack(),scheduler.now)
                end
            end
            resumed+=1
        end
    end
    scheduler._stepping=false
    return resumed
end
function DARKZ_PENDING_TASKS() return #scheduler._queue end

function objectMethods:WaitForChild(childName,timeOut)
    assert(type(childName)=="string","WaitForChild expects a child name")
    if timeOut~=nil then
        assert(type(timeOut)=="number" and timeOut>=0 and timeOut==timeOut and timeOut<math.huge,
            "WaitForChild timeout must be finite and non-negative")
    end
    local found=self:FindFirstChild(childName)
    if found then return found end
    if timeOut==nil then
        while true do
            local child=self.ChildAdded:Wait()
            if child.Name==childName then return child end
        end
    end
    local thread,isMain=coroutine.running()
    assert(thread and not isMain,"WaitForChild must be called from a coroutine when a child is not already present")
    local wake=Signal.new()
    local matched=nil
    local connection=self.ChildAdded:Connect(function(child)
        if child.Name==childName then matched=child; wake:Fire() end
    end)
    local timer=task.delay(timeOut,function() wake:Fire() end)
    local cleaned=false
    local function cleanup()
        if cleaned then return end
        cleaned=true
        connection:Disconnect()
        if coroutine.status(timer)~="dead" then
            local ok,err=pcall(task.cancel,timer)
            if not ok then safeWarn("WaitForChild timer cleanup failed: "..tostring(err)) end
        end
        wake:Destroy()
    end
    registerThreadCleanup(thread,cleanup)
    wake:Wait()
    unregisterThreadCleanup(thread,cleanup)
    cleanup()
    return matched
end

-- Roblox-like Instance and script module system ----------------------------
Instance={}
function Instance.new(className,parent)
    assert(type(className)=="string","Instance.new expects a class name")
    if className~="Instance" and classParents[className]==nil then
        error("Unable to create an Instance of type \"" .. tostring(className) .. "\"",0)
    end
    assert(className~="Tween" and className~="TweenBase",
        "[DARKZ] Tween and TweenBase are not creatable; use TweenService:Create()")
    local instance=makeObject(className)
    if parent~=nil then instance.Parent=parent end
    return instance
end
local moduleCache=setmetatable({}, {__mode="k"})
local moduleLoading=setmetatable({}, {__mode="k"})
local runtimeEnvironment=getfenv(0)
local function scriptEnvironment(scriptObject)
    -- Every Script/ModuleScript gets its own globals while standard APIs are
    -- inherited from the host environment. Closures keep this environment even
    -- when their coroutine yields or other scripts execute.
    return setmetatable({script=scriptObject}, {__index=runtimeEnvironment})
end
function require(module)
    assert(type(module)=="table" and module.ClassName=="ModuleScript","DARKZ require expects a ModuleScript instance")
    assert(not module._destroyed,"[DARKZ] cannot require a destroyed ModuleScript")
    if moduleCache[module]~=nil then return moduleCache[module] end
    assert(not moduleLoading[module],"[DARKZ] cyclic ModuleScript dependency: "..module:GetFullName())
    moduleLoading[module]=true
    local chunk,compileError=loadstring(module.Source,"@"..module:GetFullName())
    if type(chunk)~="function" then moduleLoading[module]=nil; error(compileError or "ModuleScript compilation failed",2) end
    setfenv(chunk,scriptEnvironment(module))
    local ok,result=pcall(chunk)
    moduleLoading[module]=nil
    if not ok then error(result,2) end
    if result==nil then result=true end
    moduleCache[module]=result
    return result
end
function DARKZ_CLEAR_MODULE_CACHE(module)
    if module~=nil then
        assert(type(module)=="table" and module.ClassName=="ModuleScript","expected ModuleScript")
        moduleCache[module]=nil
    else
        table.clear(moduleCache)
    end
end
local function isScriptObject(value)
    return type(value)=="table" and value._properties~=nil and value:IsA("BaseScript")
end
local function scriptCanAutoRun(scriptObject)
    if scriptObject._destroyed or scriptObject._destroying or not scriptObject.Enabled then return false end
    if scriptObject.ClassName=="LocalScript" then return false end
    if scriptObject.RunContext==Enum.RunContext.Server then return scriptObject:IsDescendantOf(game) end
    if scriptObject.RunContext~=Enum.RunContext.Legacy then return false end
    return scriptObject:IsDescendantOf(workspace) or scriptObject:IsDescendantOf(services.ServerScriptService)
end
stopScript=function(scriptObject)
    local thread=rawget(scriptObject,"_scriptThread")
    rawset(scriptObject,"_scriptThread",nil)
    if thread and coroutine.status(thread)~="dead" then
        local ok,err=pcall(stopThreadAfterCurrentResume,thread)
        if not ok then safeWarn("failed to stop script thread: "..tostring(err)) end
    end
end
local function startScript(scriptObject)
    if not isScriptObject(scriptObject) or not scriptCanAutoRun(scriptObject) then return nil end
    local currentThread=rawget(scriptObject,"_scriptThread")
    if currentThread and coroutine.status(currentThread)~="dead" then return currentThread end
    local generation=(rawget(scriptObject,"_scriptGeneration") or 0)+1
    rawset(scriptObject,"_scriptGeneration",generation)
    local thread
    thread=task.spawn(function()
        local chunk,compileError=loadstring(scriptObject.Source,"@"..scriptObject:GetFullName())
        if not chunk then safeWarn("script compile failed: "..tostring(compileError)); rawset(scriptObject,"_scriptThread",nil); return end
        setfenv(chunk,scriptEnvironment(scriptObject))
        local ok,err=pcall(chunk)
        if not ok then safeWarn("script failed: "..tostring(err)) end
        if rawget(scriptObject,"_scriptGeneration")==generation then rawset(scriptObject,"_scriptThread",nil) end
    end)
    rawset(scriptObject,"_scriptThread",thread)
    return thread
end
reconcileScriptLifecycle=function(instance)
    if not isScriptObject(instance) then return end
    if not instance.Enabled or instance._destroyed or instance._destroying then
        stopScript(instance)
        return
    end
    if instance.Parent==nil then
        -- A running Script continues after it is unparented. A detached Script
        -- that has not started is not auto-started until it enters an eligible container.
        return
    end
    if scriptCanAutoRun(instance) then
        startScript(instance)
    else
        -- Moving a Legacy Script out of Workspace/ServerScriptService, or changing
        -- RunContext to a client/plugin context, terminates its future resumptions.
        stopScript(instance)
    end
end
function DARKZ_RUN_SCRIPT(scriptObject)
    assert(isScriptObject(scriptObject),"expected Script or LocalScript")
    assert(not scriptObject._destroyed,"cannot run a destroyed script")
    if not scriptObject.Enabled then return nil end
    -- Explicit execution is available for deterministic harness tests. Automatic
    -- execution follows Legacy placement rules and remains server-only on this host.
    if scriptObject.ClassName=="LocalScript" then
        safeWarn("LocalScript execution requires a client context")
        return nil
    end
    local currentThread=rawget(scriptObject,"_scriptThread")
    if currentThread and coroutine.status(currentThread)~="dead" then return currentThread end
    local generation=(rawget(scriptObject,"_scriptGeneration") or 0)+1
    rawset(scriptObject,"_scriptGeneration",generation)
    local thread
    thread=task.spawn(function()
        local chunk,compileError=loadstring(scriptObject.Source,"@"..scriptObject:GetFullName())
        if not chunk then safeWarn("script compile failed: "..tostring(compileError)); rawset(scriptObject,"_scriptThread",nil); return end
        setfenv(chunk,scriptEnvironment(scriptObject))
        local ok,err=pcall(chunk)
        if not ok then safeWarn("script failed: "..tostring(err)) end
        if rawget(scriptObject,"_scriptGeneration")==generation then rawset(scriptObject,"_scriptThread",nil) end
    end)
    rawset(scriptObject,"_scriptThread",thread)
    return thread
end


Enum=Enum
local workspaceRoot=makeObject("Workspace","Workspace")
local replicatedStorage=makeObject("ReplicatedStorage","ReplicatedStorage")
local replicatedFirst=makeObject("ReplicatedFirst","ReplicatedFirst")
local serverScriptService=makeObject("ServerScriptService","ServerScriptService")
local serverStorage=makeObject("ServerStorage","ServerStorage")
playersService=makeObject("Players","Players")
local players=playersService
runService=makeObject("RunService","Run Service")
teamsService=makeObject("Teams","Teams")
debrisService=makeObject("Debris","Debris")
local contextActionService=makeObject("ContextActionService","ContextActionService")
local lighting=makeObject("Lighting","Lighting")
local starterGui=makeObject("StarterGui","StarterGui")
local starterPack=makeObject("StarterPack","StarterPack")
local starterPlayer=makeObject("StarterPlayer","StarterPlayer")
local soundService=makeObject("SoundService","SoundService")
local tweenService=makeObject("TweenService","TweenService")
collectionService=makeObject("CollectionService","CollectionService")
local userInputService=makeObject("UserInputService","UserInputService")
local guiService=makeObject("GuiService","GuiService")

-- TweenService: deterministic property interpolation driven by DARKZ_STEP.
-- This is a value/property scheduler, not a renderer or physics update loop.
local activeTweens={}
local activeTweenSet={}
local tweenState=setmetatable({}, {__mode="k"})
local TweenMethods={}

local function tweenSetState(tween,state)
    local data=tweenState[tween]
    if not data or data.playbackState==state then return false end
    data.playbackState=state
    tween._properties.PlaybackState=state
    local propertySignal=tween._propertySignals.PlaybackState
    if propertySignal then propertySignal:Fire() end
    tween.Changed:Fire("PlaybackState")
    return true
end
local function tweenRemoveActive(tween)
    if not activeTweenSet[tween] then return end
    activeTweenSet[tween]=nil
    for index=#activeTweens,1,-1 do
        if activeTweens[index]==tween then table.remove(activeTweens,index); break end
    end
end
local function tweenFinish(tween,state)
    local data=tweenState[tween]
    if not data then return end
    tweenRemoveActive(tween)
    if tweenSetState(tween,state) and (state==Enum.PlaybackState.Completed or state==Enum.PlaybackState.Cancelled) then
        -- Tween.Completed is deferred even while Destroying forces synchronous
        -- delivery for its own teardown listeners.
        local previousSignalBehavior=DARKZ_SIGNAL_BEHAVIOR
        DARKZ_SIGNAL_BEHAVIOR="deferred"
        tween.Completed:Fire(state)
        DARKZ_SIGNAL_BEHAVIOR=previousSignalBehavior
    end
end
local function easingBounceOut(t)
    if t<1/2.75 then return 7.5625*t*t
    elseif t<2/2.75 then t-=1.5/2.75; return 7.5625*t*t+0.75
    elseif t<2.5/2.75 then t-=2.25/2.75; return 7.5625*t*t+0.9375
    else t-=2.625/2.75; return 7.5625*t*t+0.984375 end
end
local function easingIn(style,t)
    if style==Enum.EasingStyle.Linear then return t end
    if style==Enum.EasingStyle.Sine then return 1-math.cos(t*math.pi/2) end
    if style==Enum.EasingStyle.Quad then return t*t end
    if style==Enum.EasingStyle.Cubic then return t*t*t end
    if style==Enum.EasingStyle.Quart then return t*t*t*t end
    if style==Enum.EasingStyle.Quint then return t*t*t*t*t end
    if style==Enum.EasingStyle.Exponential then return t==0 and 0 or 2^(10*t-10) end
    if style==Enum.EasingStyle.Circular then return 1-math.sqrt(math.max(0,1-t*t)) end
    if style==Enum.EasingStyle.Back then
        local c1=1.70158
        return (c1+1)*t*t*t-c1*t*t
    end
    if style==Enum.EasingStyle.Bounce then return 1-easingBounceOut(1-t) end
    if style==Enum.EasingStyle.Elastic then
        if t==0 or t==1 then return t end
        return -(2^(10*t-10))*math.sin((t*10-10.75)*(2*math.pi/3))
    end
    error("[DARKZ] TweenService easing style is not supported by GetValue",3)
end
local function easingValue(alpha,style,direction)
    assert(type(alpha)=="number" and alpha==alpha,"TweenService:GetValue alpha must be a number and not NaN")
    assert(isType(style,"EnumItem") and style._enumType=="EasingStyle","GetValue expects EasingStyle")
    assert(style~=Enum.EasingStyle.Bezier and style~=Enum.EasingStyle.Spring,
        "TweenService:GetValue does not support EasingStyle.Bezier or EasingStyle.Spring")
    assert(isType(direction,"EnumItem") and direction._enumType=="EasingDirection","GetValue expects EasingDirection")
    alpha=math.clamp(alpha,0,1)
    if direction==Enum.EasingDirection.In then
        return easingIn(style,alpha)
    elseif direction==Enum.EasingDirection.Out then
        return 1-easingIn(style,1-alpha)
    elseif direction==Enum.EasingDirection.InOut then
        if alpha<0.5 then return easingIn(style,alpha*2)*0.5 end
        return 1-easingIn(style,(1-alpha)*2)*0.5
    end
    error("[DARKZ] invalid EasingDirection",3)
end

local function tweenValueSupported(value)
    if type(value)=="number" or type(value)=="boolean" then return true end
    local kind=type(value)=="table" and rawget(value,"_darkzType")
    return kind=="Vector2" or kind=="Vector2int16" or kind=="Vector3" or kind=="Color3"
        or kind=="CFrame" or kind=="Rect" or kind=="UDim" or kind=="UDim2" or kind=="EnumItem"
end
local function tweenValuesCompatible(startValue,goalValue)
    if type(startValue)~=type(goalValue) then return false end
    if type(startValue)=="number" or type(startValue)=="boolean" then return true end
    if type(startValue)~="table" then return false end
    local startKind=rawget(startValue,"_darkzType")
    if startKind~=rawget(goalValue,"_darkzType") then return false end
    if startKind=="EnumItem" then return startValue._enumType==goalValue._enumType end
    return tweenValueSupported(startValue)
end
local function tweenInterpolate(startValue,goalValue,alpha)
    if type(startValue)=="number" then return startValue+(goalValue-startValue)*alpha end
    if type(startValue)=="boolean" then return alpha>=1 and goalValue or startValue end
    local kind=rawget(startValue,"_darkzType")
    if kind=="CFrame" then return cframeTweenLerp(startValue,goalValue,alpha) end
    if kind=="Vector2" or kind=="Vector2int16" or kind=="Vector3" or kind=="Color3" or kind=="Rect" then
        return startValue:Lerp(goalValue,alpha)
    end
    if kind=="UDim" then
        return UDim.new(startValue.Scale+(goalValue.Scale-startValue.Scale)*alpha,
            startValue.Offset+(goalValue.Offset-startValue.Offset)*alpha)
    end
    if kind=="UDim2" then
        return UDim2.new(
            startValue.X.Scale+(goalValue.X.Scale-startValue.X.Scale)*alpha,
            startValue.X.Offset+(goalValue.X.Offset-startValue.X.Offset)*alpha,
            startValue.Y.Scale+(goalValue.Y.Scale-startValue.Y.Scale)*alpha,
            startValue.Y.Offset+(goalValue.Y.Offset-startValue.Y.Offset)*alpha)
    end
    if kind=="EnumItem" then return alpha>=1 and goalValue or startValue end
    error("[DARKZ] unsupported TweenService interpolation value type",2)
end
-- Direct, deterministic datatype tests use the same interpolation function as
-- Create(). This is a DARKZ test hook, not a Roblox API member.
DARKZ_TWEEN_TEST_INTERPOLATE=tweenInterpolate

local function tweenHasConflict(firstState,secondState)
    if firstState.instance~=secondState.instance then return false end
    for property in pairs(firstState.goals) do
        if secondState.goals[property]~=nil then return true end
    end
    return false
end
local function tweenStateIsReserved(state)
    return state.playbackState==Enum.PlaybackState.Playing
        or state.playbackState==Enum.PlaybackState.Delayed
        or state.playbackState==Enum.PlaybackState.Paused
end
function TweenMethods:Play()
    local data=tweenState[self]
    assert(data and not data.destroyed,"[DARKZ] cannot play a destroyed Tween")
    assert(not data.instance._destroyed,"[DARKZ] cannot play a Tween whose target was destroyed")
    if data.playbackState==Enum.PlaybackState.Playing or data.playbackState==Enum.PlaybackState.Delayed then return end
    if data.playbackState==Enum.PlaybackState.Paused then
        activeTweenSet[self]=true
        table.insert(activeTweens,self)
        local info=tweenInfoValues[data.tweenInfo]
        tweenSetState(self,data.elapsed<info.DelayTime and Enum.PlaybackState.Delayed or Enum.PlaybackState.Playing)
        return
    end
    local conflicts={}
    for other,otherData in pairs(tweenState) do
        if other~=self and not otherData.destroyed and tweenStateIsReserved(otherData)
            and tweenHasConflict(otherData,data) then
            table.insert(conflicts,other)
        end
    end
    for _,other in ipairs(conflicts) do tweenFinish(other,Enum.PlaybackState.Cancelled) end
    data.startValues={}
    for property in pairs(data.goals) do data.startValues[property]=data.instance[property] end
    data.elapsed=0
    activeTweenSet[self]=true
    table.insert(activeTweens,self)
    local info=tweenInfoValues[data.tweenInfo]
    tweenSetState(self,info.DelayTime>0 and Enum.PlaybackState.Delayed or Enum.PlaybackState.Playing)
end
function TweenMethods:Pause()
    local data=tweenState[self]
    if not data or data.destroyed or
        (data.playbackState~=Enum.PlaybackState.Playing and data.playbackState~=Enum.PlaybackState.Delayed) then return end
    tweenRemoveActive(self)
    tweenSetState(self,Enum.PlaybackState.Paused)
end
function TweenMethods:Cancel()
    local data=tweenState[self]
    if not data or data.destroyed then return end
    if data.playbackState==Enum.PlaybackState.Completed or data.playbackState==Enum.PlaybackState.Cancelled then return end
    tweenFinish(self,Enum.PlaybackState.Cancelled)
    data.elapsed=0
    data.startValues=nil
end
destroyTween=function(tween)
    local data=tweenState[tween]
    if not data or data.destroyed then return end
    if data.playbackState~=Enum.PlaybackState.Completed and data.playbackState~=Enum.PlaybackState.Cancelled then
        tweenFinish(tween,Enum.PlaybackState.Cancelled)
    end
    data.destroyed=true
    tweenRemoveActive(tween)
end
objectMethods.Play=function(self,...)
    assert(self:IsA("Tween"),"[DARKZ] Play is only valid on Tween")
    return TweenMethods.Play(self,...)
end
objectMethods.Pause=function(self,...)
    assert(self:IsA("Tween"),"[DARKZ] Pause is only valid on Tween")
    return TweenMethods.Pause(self,...)
end
objectMethods.Cancel=function(self,...)
    assert(self:IsA("Tween"),"[DARKZ] Cancel is only valid on Tween")
    return TweenMethods.Cancel(self,...)
end

rawset(tweenService,"GetValue",function(_,alpha,style,direction)
    return easingValue(alpha,style,direction)
end)

local function finiteNumber(value)
    return type(value)=="number" and value==value and value~=math.huge and value~=-math.huge
end
local function smoothDampScalar(current,target,velocity,smoothTime,maxSpeed,dt)
    local smooth=math.max(0.0001,smoothTime)
    local omega=2/smooth
    local x=omega*dt
    local exp=1/(1+x+0.48*x*x+0.235*x*x*x)
    local change=current-target
    local originalTarget=target
    local maxChange=maxSpeed*smooth
    if maxChange<math.huge then change=math.clamp(change,-maxChange,maxChange) end
    target=current-change
    local temp=(velocity+change*omega)*dt
    local nextVelocity=(velocity-temp*omega)*exp
    local output=target+(change+temp)*exp
    local overshot=(originalTarget-current>0 and output>originalTarget)
        or (originalTarget-current<0 and output<originalTarget)
    if overshot then output=originalTarget; nextVelocity=0 end
    return output,nextVelocity
end
local function smoothDampVector2(current,target,velocity,smoothTime,maxSpeed,dt)
    local smooth=math.max(0.0001,smoothTime)
    local omega=2/smooth
    local x=omega*dt
    local exp=1/(1+x+0.48*x*x+0.235*x*x*x)
    local change=current-target
    local originalTarget=target
    local maxChange=maxSpeed*smooth
    local magnitude=change.Magnitude
    if magnitude>maxChange and magnitude>0 then change=change.Unit*maxChange end
    target=current-change
    local temp=(velocity+change*omega)*dt
    local nextVelocity=(velocity-temp*omega)*exp
    local output=target+(change+temp)*exp
    if (originalTarget-current):Dot(output-originalTarget)>0 then
        return originalTarget,Vector2.zero
    end
    return output,nextVelocity
end
local function smoothDampVector3(current,target,velocity,smoothTime,maxSpeed,dt)
    local smooth=math.max(0.0001,smoothTime)
    local omega=2/smooth
    local x=omega*dt
    local exp=1/(1+x+0.48*x*x+0.235*x*x*x)
    local change=current-target
    local originalTarget=target
    local maxChange=maxSpeed*smooth
    local magnitude=change.Magnitude
    if magnitude>maxChange and magnitude>0 then change=change.Unit*maxChange end
    target=current-change
    local temp=(velocity+change*omega)*dt
    local nextVelocity=(velocity-temp*omega)*exp
    local output=target+(change+temp)*exp
    if (originalTarget-current):Dot(output-originalTarget)>0 then
        return originalTarget,Vector3.zero
    end
    return output,nextVelocity
end
local cframeAngularVelocityCache=setmetatable({}, {__mode="k"})
local function encodeAngularVelocity(linearVelocity,angularVelocity)
    -- Keep the public velocity as a valid CFrame. Its Position stores linear
    -- velocity and its rotation encodes angular velocity as axis-angle. The
    -- weak cache retains the exact vector between calls without matrix drift.
    local magnitude=angularVelocity.Magnitude
    local rotation=magnitude>1e-12 and CFrame.fromAxisAngle(angularVelocity.Unit,magnitude) or CFrame.identity
    local encoded=newCFrame(linearVelocity,rotation._r)
    cframeAngularVelocityCache[encoded]=angularVelocity
    return encoded
end
local function decodeAngularVelocity(velocityFrame)
    local cached=cframeAngularVelocityCache[velocityFrame]
    if cached then return cached end
    local axis,angle=velocityFrame.Rotation:ToAxisAngle()
    return axis*angle
end
rawset(tweenService,"SmoothDamp",function(_,current,target,velocity,smoothTime,maxSpeed,dt)
    assert(finiteNumber(smoothTime) and smoothTime>=0,
        "TweenService:SmoothDamp smoothTime must be finite and non-negative")
    maxSpeed=maxSpeed==nil and math.huge or maxSpeed
    assert(type(maxSpeed)=="number" and maxSpeed==maxSpeed and maxSpeed>=0,
        "TweenService:SmoothDamp maxSpeed must be non-negative")
    dt=dt==nil and scheduler.deltaTime or dt
    assert(finiteNumber(dt) and dt>=0,"TweenService:SmoothDamp dt must be finite and non-negative")
    local function finiteVector2(value)
        return isType(value,"Vector2") and finiteNumber(value.X) and finiteNumber(value.Y)
    end
    local function finiteVector3(value)
        return isType(value,"Vector3") and finiteNumber(value.X) and finiteNumber(value.Y) and finiteNumber(value.Z)
    end
    if type(current)=="number" then
        assert(finiteNumber(current) and finiteNumber(target) and finiteNumber(velocity),
            "SmoothDamp number current, target and velocity must be finite numbers")
        if dt==0 then return current,velocity end
        return smoothDampScalar(current,target,velocity,smoothTime,maxSpeed,dt)
    elseif isType(current,"Vector2") then
        assert(finiteVector2(current) and finiteVector2(target) and finiteVector2(velocity),
            "SmoothDamp Vector2 current, target and velocity must be finite Vector2 values")
        if dt==0 then return current,velocity end
        return smoothDampVector2(current,target,velocity,smoothTime,maxSpeed,dt)
    elseif isType(current,"Vector3") then
        assert(finiteVector3(current) and finiteVector3(target) and finiteVector3(velocity),
            "SmoothDamp Vector3 current, target and velocity must be finite Vector3 values")
        if dt==0 then return current,velocity end
        return smoothDampVector3(current,target,velocity,smoothTime,maxSpeed,dt)
    elseif isType(current,"CFrame") then
        local function finiteCFrame(value)
            if not isType(value,"CFrame") or not finiteVector3(value.Position) then return false end
            for index=1,9 do if not finiteNumber(value._r[index]) then return false end end
            return true
        end
        assert(finiteCFrame(current) and finiteCFrame(target) and finiteCFrame(velocity),
            "SmoothDamp CFrame current, target and velocity must be finite CFrames")
        if dt==0 then return current,velocity end
        local position,nextLinearVelocity=smoothDampVector3(
            current.Position,target.Position,velocity.Position,smoothTime,maxSpeed,dt)
        local relativeRotation=current.Rotation:ToObjectSpace(target.Rotation)
        local errorAxis,errorAngle=relativeRotation:ToAxisAngle()
        local rotationError=errorAxis*errorAngle
        local angularVelocity=decodeAngularVelocity(velocity)
        local remainingError,nextAngularVelocity=smoothDampVector3(
            rotationError,Vector3.zero,angularVelocity,smoothTime,maxSpeed,dt)
        local remainingAngle=remainingError.Magnitude
        local rotation=target.Rotation
        if remainingAngle>1e-8 then
            rotation=target.Rotation*CFrame.fromAxisAngle(remainingError.Unit,-remainingAngle)
        end
        return CFrame.new(position)*rotation,encodeAngularVelocity(nextLinearVelocity,nextAngularVelocity)
    end
    error("[DARKZ] TweenService:SmoothDamp supports number, Vector2, Vector3 and CFrame",2)
end)

rawset(tweenService,"Create",function(_,instance,tweenInfo,propertyTable)
    assert(type(instance)=="table" and instance._properties~=nil and not instance._destroyed,
        "TweenService:Create expects a live Instance")
    assert(isType(tweenInfo,"TweenInfo") and tweenInfoValues[tweenInfo]~=nil,
        "TweenService:Create expects a TweenInfo created by TweenInfo.new")
    assert(type(propertyTable)=="table","TweenService:Create expects a property dictionary")
    local goals={}
    for property,goal in pairs(propertyTable) do
        assert(type(property)=="string","Tween goal property keys must be strings")
        assert(findDescriptor(instance.ClassName,property),"[DARKZ] cannot tween unknown property "..property)
        validateProperty(instance.ClassName,property,goal)
        if instance:IsA("BasePart") and property=="Size" then
            assert(goal.X>=0 and goal.Y>=0 and goal.Z>=0,"TweenService:Create BasePart.Size goals must be non-negative")
        end
        local startValue=instance[property]
        assert(startValue~=nil and tweenValuesCompatible(startValue,goal),
            "[DARKZ] unsupported or incompatible tween value for "..property)
        goals[property]=goal
    end
    local tween=makeObject("Tween","Tween")
    tween._properties.Instance=instance
    tween._properties.TweenInfo=tweenInfo
    tween.Archivable=false
    tweenState[tween]={
        instance=instance,tweenInfo=tweenInfo,goals=goals,
        playbackState=Enum.PlaybackState.Begin,elapsed=0,startValues=nil,destroyed=false
    }
    return tween
end)

stepTweens=function(dt)
    local snapshot=table.clone(activeTweens)
    for _,tween in ipairs(snapshot) do
        local data=tweenState[tween]
        if activeTweenSet[tween] and data and not data.destroyed then
            if data.instance._destroyed then
                tweenFinish(tween,Enum.PlaybackState.Cancelled)
            else
                local info=tweenInfoValues[data.tweenInfo]
                data.elapsed+=dt
                if data.elapsed<info.DelayTime then
                    tweenSetState(tween,Enum.PlaybackState.Delayed)
                else
                    tweenSetState(tween,Enum.PlaybackState.Playing)
                    local runElapsed=data.elapsed-info.DelayTime
                    local duration=info.Time
                    local repeatCount=info.RepeatCount
                    local cycleCount=repeatCount<0 and math.huge or repeatCount+1
                    local completed=false
                    local cycleIndex=0
                    local phase=1
                    if duration==0 then
                        completed=true
                        cycleIndex=cycleCount==math.huge and 0 or cycleCount-1
                    elseif cycleCount~=math.huge and runElapsed>=duration*cycleCount then
                        completed=true
                        cycleIndex=cycleCount-1
                    else
                        cycleIndex=math.floor(runElapsed/duration)
                        phase=(runElapsed-cycleIndex*duration)/duration
                    end
                    local eased=easingValue(phase,info.EasingStyle,info.EasingDirection)
                    local reverseCycle=info.Reverses and cycleIndex%2==1
                    if reverseCycle then eased=1-eased end
                    local discreteAlpha=reverseCycle and (1-phase) or phase
                    local ok,err=pcall(function()
                        for property,goal in pairs(data.goals) do
                            local startValue=data.startValues[property]
                            local interpolationAlpha=(type(startValue)=="boolean"
                                or (type(startValue)=="table" and rawget(startValue,"_darkzType")=="EnumItem"))
                                and discreteAlpha or eased
                            local interpolated=tweenInterpolate(startValue,goal,interpolationAlpha)
                            local descriptor=findDescriptor(data.instance.ClassName,property)
                            if type(interpolated)=="number" and descriptor then
                                if descriptor.min then interpolated=math.max(descriptor.min,interpolated) end
                                if descriptor.max then interpolated=math.min(descriptor.max,interpolated) end
                            elseif property=="Size" and data.instance:IsA("BasePart") and isType(interpolated,"Vector3") then
                                interpolated=Vector3.new(math.max(0,interpolated.X),
                                    math.max(0,interpolated.Y),math.max(0,interpolated.Z))
                            end
                            data.instance[property]=interpolated
                        end
                    end)
                    if not ok then
                        safeWarn("Tween update failed: "..tostring(err))
                        tweenFinish(tween,Enum.PlaybackState.Cancelled)
                    elseif completed then
                        tweenFinish(tween,Enum.PlaybackState.Completed)
                    end
                end
            end
        end
    end
end
cancelTweensForInstance=function(instance)
    local pending={}
    for tween,data in pairs(tweenState) do
        if data.instance==instance and not data.destroyed and tweenStateIsReserved(data) then
            table.insert(pending,tween)
        end
    end
    for _,tween in ipairs(pending) do tweenFinish(tween,Enum.PlaybackState.Cancelled) end
end

rawset(runService,"IsClient",function() return false end)
rawset(runService,"IsServer",function() return true end)
rawset(runService,"IsStudio",function() return false end)
rawset(runService,"Heartbeat",Signal.new())
local boundActions={}
local nextActionOrder=0
rawset(contextActionService,"BoundActionAdded",Signal.new())
rawset(contextActionService,"BoundActionChanged",Signal.new())
rawset(contextActionService,"BoundActionRemoved",Signal.new())
local function copyActionInfo(action)
    return {
        createTouchButton=action.createTouchButton,
        title=action.title,
        image=action.image,
        description=action.description,
        position=action.position,
        priorityLevel=action.priorityLevel,
        stackOrder=action.stackOrder,
        inputTypes=table.clone(action.inputTypes),
    }
end
local function bindAction(name,callback,createTouchButton,priority,...)
    assert(type(name)=="string" and #name>0,"BindAction expects a non-empty action name")
    assert(type(callback)=="function","BindAction expects a callback")
    assert(createTouchButton==nil or type(createTouchButton)=="boolean","createTouchButton must be a boolean")
    local inputs=table.pack(...)
    local inputTypes={}
    for index=1,inputs.n do
        local input=inputs[index]
        assert(isType(input,"EnumItem") and (input._enumType=="KeyCode" or input._enumType=="UserInputType"),
            "BindAction input arguments must be KeyCode or UserInputType EnumItems")
        table.insert(inputTypes,input)
    end
    local existing=boundActions[name]
    if existing then
        existing.callback=callback
        existing.createTouchButton=createTouchButton==true
        existing.priorityLevel=priority or 2000
        existing.inputTypes=inputTypes
        existing.stackOrder=nextActionOrder+1
        nextActionOrder+=1
        contextActionService.BoundActionChanged:Fire(name)
    else
        nextActionOrder+=1
        boundActions[name]={callback=callback,createTouchButton=createTouchButton==true,
            priorityLevel=priority or 2000,inputTypes=inputTypes,order=nextActionOrder,stackOrder=nextActionOrder}
        contextActionService.BoundActionAdded:Fire(name)
    end
end
rawset(contextActionService,"BindAction",function(_,name,callback,createTouchButton,...)
    bindAction(name,callback,createTouchButton,nil,...)
end)
rawset(contextActionService,"BindActionAtPriority",function(_,name,callback,createTouchButton,priority,...)
    assert(type(priority)=="number" and priority%1==0,"BindActionAtPriority expects an integer priority")
    bindAction(name,callback,createTouchButton,priority,...)
end)
rawset(contextActionService,"UnbindAction",function(_,name)
    assert(type(name)=="string","UnbindAction expects an action name")
    if boundActions[name] then boundActions[name]=nil; contextActionService.BoundActionRemoved:Fire(name) end
end)
rawset(contextActionService,"UnbindAllActions",function()
    local names={}
    for name in pairs(boundActions) do table.insert(names,name) end
    table.sort(names)
    for _,name in ipairs(names) do
        boundActions[name]=nil
        contextActionService.BoundActionRemoved:Fire(name)
    end
end)
rawset(contextActionService,"GetBoundActionInfo",function(_,name)
    assert(type(name)=="string","GetBoundActionInfo expects an action name")
    local action=boundActions[name]
    return action and copyActionInfo(action) or nil
end)
rawset(contextActionService,"GetAllBoundActionInfo",function()
    local result={}
    for name,action in pairs(boundActions) do result[name]=copyActionInfo(action) end
    return result
end)
rawset(contextActionService,"SetTitle",function(_,name,title)
    assert(type(name)=="string" and type(title)=="string","SetTitle expects action name and title")
    local action=boundActions[name]; if action then action.title=title end
end)
rawset(contextActionService,"SetDescription",function(_,name,description)
    assert(type(name)=="string" and type(description)=="string","SetDescription expects action name and description")
    local action=boundActions[name]; if action then action.description=description end
end)
rawset(contextActionService,"SetImage",function(_,name,image)
    assert(type(name)=="string" and type(image)=="string","SetImage expects action name and image")
    local action=boundActions[name]; if action then action.image=image end
end)
rawset(contextActionService,"SetPosition",function(_,name,position)
    assert(type(name)=="string" and isType(position,"UDim2"),"SetPosition expects action name and UDim2")
    local action=boundActions[name]; if action then action.position=position end
end)
function DARKZ_FIRE_CONTEXT_ACTION(name,inputState,inputObject)
    assert(type(name)=="string","action name must be a string")
    assert(isType(inputState,"EnumItem") and inputState._enumType=="UserInputState","inputState must be UserInputState")
    local action=boundActions[name]
    if not action then return nil end
    return action.callback(name,inputState,inputObject)
end
rawset(runService,"RenderStepped",Signal.new())
rawset(collectionService,"TagAdded",Signal.new())
rawset(collectionService,"TagRemoved",Signal.new())
local function getTagSignal(registry,tag,suffix)
    if tag==nil then error("Argument 1 missing or nil",0) end
    tag=tostring(tag)
    if #tag==0 then error("Empty tag string provided to Get"..suffix.."Signal",0) end
    if not registry[tag] then registry[tag]=Signal.new(tag..suffix) end
    return registry[tag]
end
rawset(collectionService,"AddTag",function(_,instance,tag)
    assert(type(instance)=="table" and instance._properties~=nil,"CollectionService:AddTag expects an Instance")
    objectMethods.AddTag(instance,tag)
end)
rawset(collectionService,"RemoveTag",function(_,instance,tag)
    assert(type(instance)=="table" and instance._properties~=nil,"CollectionService:RemoveTag expects an Instance")
    objectMethods.RemoveTag(instance,tag)
end)
rawset(collectionService,"HasTag",function(_,instance,tag)
    assert(type(instance)=="table" and instance._properties~=nil,"CollectionService:HasTag expects an Instance")
    return objectMethods.HasTag(instance,tag)
end)
rawset(collectionService,"GetTagged",function(_,tag)
    assert(type(tag)=="string" and #tag>0,"GetTagged expects a non-empty tag")
    local results={}
    if objectMethods.HasTag(game,tag) then table.insert(results,game) end
    for _,descendant in ipairs(game:GetDescendants()) do
        if objectMethods.HasTag(descendant,tag) then table.insert(results,descendant) end
    end
    return results
end)
rawset(collectionService,"GetInstanceAddedSignal",function(_,tag) return getTagSignal(tagAddedSignals,tag,"InstanceAdded") end)
rawset(collectionService,"GetInstanceRemovedSignal",function(_,tag) return getTagSignal(tagRemovedSignals,tag,"InstanceRemoved") end)
rawset(collectionService,"GetTags",function(_,instance)
    assert(type(instance)=="table" and instance._properties~=nil,"CollectionService:GetTags expects an Instance")
    return objectMethods.GetTags(instance)
end)
rawset(collectionService,"GetAllTags",function()
    local result={}
    for tag,count in pairs(activeTagCounts) do if count>0 then table.insert(result,tag) end end
    table.sort(result)
    return result
end)
local function jsonNumber(value)
    if value~=value then return '{"m":null,"t":"numeric","v":"nan"}' end
    if value==math.huge then return '{"m":null,"t":"numeric","v":"inf"}' end
    if value==-math.huge then return '{"m":null,"t":"numeric","v":"-inf"}' end
    if value==0 then return 1/value<0 and "-0" or "0" end
    local text=tostring(value)
    local mantissa,exponent=text:match("^([^eE]+)[eE]([+-]?%d+)$")
    if not mantissa then return text end
    exponent=tonumber(exponent)
    if exponent>=-6 and exponent<21 then
        local sign=""
        if string.sub(mantissa,1,1)=="-" then sign="-"; mantissa=string.sub(mantissa,2) end
        local dot=string.find(mantissa,".",1,true)
        local decimalPosition=(dot and dot-1 or #mantissa)+exponent
        local digits=string.gsub(mantissa,"%.","")
        if decimalPosition<=0 then
            return sign.."0."..string.rep("0",-decimalPosition)..digits
        elseif decimalPosition>=#digits then
            return sign..digits..string.rep("0",decimalPosition-#digits)
        else
            return sign..string.sub(digits,1,decimalPosition).."."..string.sub(digits,decimalPosition+1)
        end
    end
    mantissa=string.gsub(mantissa,"%.0$","")
    return mantissa.."e"..tostring(exponent)
end
local function jsonString(value)
    if utf8 and utf8.len then
        local ok,length=pcall(utf8.len,value)
        if not ok or length==nil then error("Can't convert to JSON",0) end
    end
    local out={'"'}
    for index=1,#value do
        local byte=string.byte(value,index)
        if byte==34 then out[#out+1]='\\"'
        elseif byte==92 then out[#out+1]='\\\\'
        elseif byte==8 then out[#out+1]='\\b'
        elseif byte==9 then out[#out+1]='\\t'
        elseif byte==10 then out[#out+1]='\\n'
        elseif byte==12 then out[#out+1]='\\f'
        elseif byte==13 then out[#out+1]='\\r'
        elseif byte<32 then out[#out+1]=string.format("\\u%04X",byte)
        else out[#out+1]=string.char(byte) end
    end
    out[#out+1]='"'
    return table.concat(out)
end
local function jsonKey(key)
    local keyType=type(key)
    if keyType=="string" then return key end
    if keyType=="boolean" then error("Invalid table key type used",0) end
    if keyType=="number" then
        if key==math.huge or key==-math.huge or key~=key
            or key>=9223372036854775808 or key< -9223372036854775808 then
            return "-9223372036854775808"
        end
        return tostring(math.modf(key))
    end
    local kind=typeof(key)
    if kind=="table" then kind="Table" elseif kind=="function" then kind="Function"
    elseif kind=="thread" then kind="Thread" elseif kind=="buffer" then kind="Buffer" end
    return "<"..kind.."> ("..tostring(key)..")"
end
local base64Alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local function encodeBase64(value)
    local length=buffer.len(value)
    local out={}
    for index=0,length-1,3 do
        local a=buffer.readu8(value,index)
        local b=index+1<length and buffer.readu8(value,index+1) or 0
        local c=index+2<length and buffer.readu8(value,index+2) or 0
        local triple=a*65536+b*256+c
        local i1=math.floor(triple/262144)%64+1
        local i2=math.floor(triple/4096)%64+1
        local i3=math.floor(triple/64)%64+1
        local i4=triple%64+1
        out[#out+1]=string.sub(base64Alphabet,i1,i1)
        out[#out+1]=string.sub(base64Alphabet,i2,i2)
        out[#out+1]=index+1<length and string.sub(base64Alphabet,i3,i3) or "="
        out[#out+1]=index+2<length and string.sub(base64Alphabet,i4,i4) or "="
    end
    return table.concat(out)
end
local function encodeJsonValue(value,stack,depth)
    local valueType=type(value)
    if value==nil then return "null" end
    if valueType=="boolean" then return value and "true" or "false" end
    if valueType=="number" then return jsonNumber(value) end
    if valueType=="string" then return jsonString(value) end
    if valueType=="buffer" or typeof(value)=="buffer" then
        return '{"m":null,"t":"buffer","base64":'..jsonString(encodeBase64(value))..'}'
    end
    if valueType~="table" then return "null" end
    if rawget(value,"_properties")~=nil or rawget(value,"_darkzType")~=nil then return "null" end
    if depth>100 or stack[value] then error("Can't convert to JSON",0) end
    stack[value]=true
    local length=#value
    local result
    if length>0 then
        local parts={}
        for index=1,length do
            parts[index]=encodeJsonValue(rawget(value,index),stack,depth+1)
        end
        result="["..table.concat(parts,",").."]"
    else
        local keys={}
        for key in pairs(value) do keys[#keys+1]=jsonKey(key) end
        if #keys==0 then
            result="[]"
        else
            table.sort(keys)
            local parts={}
            for _,key in ipairs(keys) do
                local original
                for k in pairs(value) do
                    if jsonKey(k)==key then original=k; break end
                end
                parts[#parts+1]=jsonString(key)..":"..encodeJsonValue(value[original],stack,depth+1)
            end
            result="{"..table.concat(parts,",").."}"
        end
    end
    stack[value]=nil
    return result
end
local function jsonEncode(value)
    return encodeJsonValue(value,{},0)
end
local function jsonDecode(source)
    local inputLength=#source
    local cursor=1
    local function fail() error("Can't parse JSON",0) end
    local function skipSpace()
        while cursor<=inputLength do
            local byte=string.byte(source,cursor)
            if byte==32 or byte==9 or byte==10 or byte==13 then cursor+=1 else break end
        end
    end
    local parseValue
    local function parseString()
        cursor+=1
        local out={}
        while cursor<=inputLength do
            local byte=string.byte(source,cursor)
            if byte==34 then cursor+=1; return table.concat(out) end
            if byte<32 then fail() end
            if byte==92 then
                cursor+=1
                local escape=string.sub(source,cursor,cursor)
                local simple={['"']='"',['\\']='\\',['/']='/',['b']='\b',['f']='\f',['n']='\n',['r']='\r',['t']='\t'}
                if simple[escape]~=nil then
                    out[#out+1]=simple[escape]; cursor+=1
                elseif escape=="u" then
                    local hex=string.sub(source,cursor+1,cursor+4)
                    if #hex~=4 or not string.match(hex,"^%x%x%x%x$") then fail() end
                    local codepoint=tonumber(hex,16)
                    cursor+=5
                    if codepoint>=55296 and codepoint<=56319 then
                        if string.sub(source,cursor,cursor+1)~="\\u" then fail() end
                        local lowHex=string.sub(source,cursor+2,cursor+5)
                        if #lowHex~=4 or not string.match(lowHex,"^%x%x%x%x$") then fail() end
                        local low=tonumber(lowHex,16)
                        if low<56320 or low>57343 then fail() end
                        codepoint=65536+(codepoint-55296)*1024+(low-56320)
                        cursor+=6
                    elseif codepoint>=56320 and codepoint<=57343 then fail() end
                    out[#out+1]=utf8.char(codepoint)
                else fail() end
            else
                out[#out+1]=string.char(byte); cursor+=1
            end
        end
        fail()
    end
    local function parseNumber()
        local start=cursor
        if string.sub(source,cursor,cursor)=="-" then cursor+=1 end
        local first=string.sub(source,cursor,cursor)
        if first=="0" then
            cursor+=1
            local nextChar=string.sub(source,cursor,cursor)
            if nextChar:match("%d") then fail() end
        elseif first:match("[1-9]") then
            repeat cursor+=1 until not string.sub(source,cursor,cursor):match("%d")
        else fail() end
        if string.sub(source,cursor,cursor)=="." then
            cursor+=1
            if not string.sub(source,cursor,cursor):match("%d") then fail() end
            repeat cursor+=1 until not string.sub(source,cursor,cursor):match("%d")
        end
        local exponentChar=string.sub(source,cursor,cursor)
        if exponentChar=="e" or exponentChar=="E" then
            cursor+=1
            local sign=string.sub(source,cursor,cursor)
            if sign=="+" or sign=="-" then cursor+=1 end
            if not string.sub(source,cursor,cursor):match("%d") then fail() end
            repeat cursor+=1 until not string.sub(source,cursor,cursor):match("%d")
        end
        local number=tonumber(string.sub(source,start,cursor-1))
        if number==nil or number==math.huge or number==-math.huge then fail() end
        if number==0 then return 0 end
        return number
    end
    parseValue=function(depth)
        if depth>128 then fail() end
        skipSpace()
        local character=string.sub(source,cursor,cursor)
        if character=='"' then return parseString() end
        if character=="{" then
            cursor+=1; skipSpace()
            local object={}
            if string.sub(source,cursor,cursor)=="}" then cursor+=1; return object end
            while true do
                skipSpace()
                if string.sub(source,cursor,cursor)~='"' then fail() end
                local key=parseString()
                skipSpace()
                if string.sub(source,cursor,cursor)~=":" then fail() end
                cursor+=1
                local value=parseValue(depth+1)
                if value~=nil then object[key]=value else object[key]=nil end
                skipSpace()
                local delimiter=string.sub(source,cursor,cursor)
                if delimiter=="}" then cursor+=1; return object end
                if delimiter~="," then fail() end
                cursor+=1
            end
        end
        if character=="[" then
            cursor+=1; skipSpace()
            local array={}
            if string.sub(source,cursor,cursor)=="]" then cursor+=1; return array end
            local index=1
            while true do
                array[index]=parseValue(depth+1)
                index+=1
                skipSpace()
                local delimiter=string.sub(source,cursor,cursor)
                if delimiter=="]" then cursor+=1; return array end
                if delimiter~="," then fail() end
                cursor+=1
            end
        end
        if string.sub(source,cursor,cursor+3)=="true" then cursor+=4; return true end
        if string.sub(source,cursor,cursor+4)=="false" then cursor+=5; return false end
        if string.sub(source,cursor,cursor+3)=="null" then cursor+=4; return nil end
        if character=="-" or character:match("%d") then return parseNumber() end
        fail()
    end
    local result=parseValue(0)
    skipSpace()
    if cursor<=inputLength then fail() end
    return result
end
local httpService=makeObject("HttpService","HttpService")
rawset(httpService,"JSONEncode",function(_, ...)
    if select("#",...)==0 then error("Argument 1 missing or nil",0) end
    return jsonEncode(select(1,...))
end)
rawset(httpService,"JSONDecode",function(_, ...)
    if select("#",...)==0 or select(1,...)==nil then error("Argument 1 missing or nil",0) end
    local value=select(1,...)
    if type(value)=="table" then return {} end
    if type(value)=="number" then value=tostring(value) end
    if type(value)~="string" then error("JSONDecode expects a string",0) end
    return jsonDecode(value)
end)
rawset(httpService,"UrlEncode",function(_, ...)
    if select("#",...)==0 or select(1,...)==nil then error("Argument 1 missing or nil",0) end
    local value=select(1,...)
    if type(value)=="number" then value=tostring(value) end
    if type(value)~="string" then error("UrlEncode expects a string",0) end
    return (value:gsub(".",function(character)
        local byte=string.byte(character)
        if (byte>=65 and byte<=90) or (byte>=97 and byte<=122) or (byte>=48 and byte<=57) then
            return character
        end
        return string.format("%%%02X",byte)
    end))
end)
rawset(httpService,"GenerateGUID",function(_, ...)
    local count=select("#",...)
    local withBraces=true
    if count>0 then
        local value=select(1,...)
        if value~=nil and type(value)~="boolean" then error("Unable to cast "..type(value).." to bool",0) end
        withBraces=value~=false
    end
    local rng=Random.new()
    local bytes={}
    for index=1,16 do bytes[index]=rng:NextInteger(0,255) end
    bytes[7]=(bytes[7]%16)+64
    bytes[9]=(bytes[9]%64)+128
    local hex={}
    for index=1,16 do hex[index]=string.format("%02x",bytes[index]) end
    local guid=table.concat(hex)
    guid=string.sub(guid,1,8).."-"..string.sub(guid,9,12).."-"..string.sub(guid,13,16).."-"..string.sub(guid,17,20).."-"..string.sub(guid,21,32)
    return withBraces and ("{"..guid.."}") or guid
end)
services={Workspace=workspaceRoot,ReplicatedStorage=replicatedStorage,ReplicatedFirst=replicatedFirst,
    ServerScriptService=serverScriptService,ServerStorage=serverStorage,Players=players,RunService=runService,
    Lighting=lighting,StarterGui=starterGui,StarterPack=starterPack,StarterPlayer=starterPlayer,
    SoundService=soundService,TweenService=tweenService,CollectionService=collectionService,
    UserInputService=userInputService,GuiService=guiService,Teams=teamsService,Debris=debrisService,
    ContextActionService=contextActionService,HttpService=httpService}
game=makeObject("DataModel","Game")
rawset(game,"Loaded",Signal.new())
local closeCallbacks={}
local function isInDataModel(instance)
    return instance==game or instance:IsDescendantOf(game)
end
local function removeActiveTag(instance,tag)
    local signal=tagRemovedSignals[tag]
    if signal then signal:Fire(instance) end
    local count=activeTagCounts[tag] or 0
    if count<=1 then
        activeTagCounts[tag]=nil
        if collectionService then
            task.defer(function() collectionService.TagRemoved:Fire(tag) end)
        end
    else
        activeTagCounts[tag]=count-1
    end
end
local function addActiveTag(instance,tag)
    local count=activeTagCounts[tag] or 0
    activeTagCounts[tag]=count+1
    if count==0 and collectionService then
        task.defer(function() collectionService.TagAdded:Fire(tag) end)
    end
    local signal=tagAddedSignals[tag]
    if signal then signal:Fire(instance) end
end
notifyTagAdded=function(instance,tag)
    if isInDataModel(instance) then addActiveTag(instance,tag) end
end
notifyTagRemoved=function(instance,tag)
    if isInDataModel(instance) then removeActiveTag(instance,tag) end
end
reconcileTagMembership=function(subtree,wasInDataModel,isNowInDataModel)
    if wasInDataModel==isNowInDataModel then return end
    for _,instance in ipairs(subtree) do
        local tags=objectMethods.GetTags(instance)
        if isNowInDataModel then
            for _,tag in ipairs(tags) do addActiveTag(instance,tag) end
        else
            for _,tag in ipairs(tags) do removeActiveTag(instance,tag) end
        end
    end
end
rawset(game,"GetService",function(_,name)
    assert(type(name)=="string" and #name>0,"GetService expects a class name")
    local service=services[name]
    if service then return service end
    if classParents[name]~=nil then return nil end
    error("'"..name.."' is not a valid Service name",0)
end)
rawset(game,"FindService",function(_,name)
    assert(type(name)=="string" and #name>0,"FindService expects a class name")
    return services[name]
end)
rawset(game,"IsLoaded",function() return true end)
rawset(game,"BindToClose",function(_,callback)
    assert(type(callback)=="function","BindToClose expects a function")
    table.insert(closeCallbacks,callback)
end)
function DARKZ_SHUTDOWN()
    for index=#closeCallbacks,1,-1 do
        local ok,err=pcall(closeCallbacks[index])
        if not ok then safeWarn("BindToClose callback failed: "..tostring(err)) end
    end
    table.clear(closeCallbacks)
end
-- Players and Teams service contracts are local tree-backed registries.
rawset(playersService,"PlayerAdded",Signal.new())
rawset(playersService,"PlayerRemoving",Signal.new())
rawset(playersService,"GetPlayers",function()
    local result={}
    for _,child in ipairs(playersService:GetChildren()) do
        if child:IsA("Player") then table.insert(result,child) end
    end
    return result
end)
rawset(playersService,"GetPlayerFromCharacter",function(_,character)
    assert(type(character)=="table" and character._properties~=nil and character:IsA("Model"),
        "GetPlayerFromCharacter expects a Model")
    for _,player in ipairs(playersService:GetPlayers()) do
        if player.Character==character then return player end
    end
    return nil
end)
rawset(playersService,"GetPlayerByUserId",function(_,userId)
    assert(type(userId)=="number" and userId%1==0,"GetPlayerByUserId expects an integer userId")
    for _,player in ipairs(playersService:GetPlayers()) do
        if player.UserId==userId then return player end
    end
    return nil
end)
playersService.ChildAdded:Connect(function(child)
    if child:IsA("Player") then playersService.PlayerAdded:Fire(child) end
end)
playersService.ChildRemoved:Connect(function(child)
    if child:IsA("Player") then playersService.PlayerRemoving:Fire(child) end
end)
rawset(teamsService,"TeamAdded",Signal.new())
rawset(teamsService,"TeamRemoved",Signal.new())
rawset(teamsService,"GetTeams",function()
    local result={}
    for _,child in ipairs(teamsService:GetChildren()) do
        if child:IsA("Team") then table.insert(result,child) end
    end
    return result
end)
teamsService.ChildAdded:Connect(function(child)
    if child:IsA("Team") then teamsService.TeamAdded:Fire(child) end
end)
teamsService.ChildRemoved:Connect(function(child)
    if child:IsA("Team") then teamsService.TeamRemoved:Fire(child) end
end)
rawset(debrisService,"AddItem",function(_,item,lifetime)
    assert(type(item)=="table" and item._properties~=nil,"Debris:AddItem expects an Instance")
    lifetime=lifetime==nil and 10 or lifetime
    assert(type(lifetime)=="number" and lifetime>=0 and lifetime==lifetime and lifetime<math.huge,
        "Debris:AddItem lifetime must be finite and non-negative")
    if item._destroyed then return end
    local entries=rawget(debrisService,"_entries")
    if not entries then entries={}; rawset(debrisService,"_entries",entries) end
    local maxItems=debrisService.MaxItems
    while #entries>=maxItems do
        local oldest=table.remove(entries,1)
        oldest.done=true
        if oldest.connection then oldest.connection:Disconnect() end
        if oldest.thread and coroutine.status(oldest.thread)~="dead" then task.cancel(oldest.thread) end
        if not oldest.item._destroyed then oldest.item:Destroy() end
    end
    local entry={item=item,done=false}
    table.insert(entries,entry)
    entry.thread=task.delay(lifetime,function()
        if entry.done then return end
        entry.done=true
        for index=#entries,1,-1 do if entries[index]==entry then table.remove(entries,index); break end end
        if entry.connection then entry.connection:Disconnect() end
        if not item._destroyed then item:Destroy() end
    end)
    entry.connection=item.Destroying:Once(function()
        if entry.done then return end
        entry.done=true
        for index=#entries,1,-1 do if entries[index]==entry then table.remove(entries,index); break end end
        if entry.thread and coroutine.status(entry.thread)~="dead" then task.cancel(entry.thread) end
    end)
end)
for _,service in pairs(services) do service.Parent=game; service._parentLocked=true end
workspace=workspaceRoot
if DARKZ_BIND_WORKSPACE ~= nil then
    DARKZ_BIND_WORKSPACE(workspaceRoot)
else
    print("[DARKZ] native Workspace binder not found in bootstrap environment")
end
local globalEnvironment=getfenv(0)
local nativeType=type
local nativeError=error
globalEnvironment.type=function(value)
    if nativeType(value)=="table" and rawget(value,"_darkzType")=="ErrorValue" then return "userdata" end
    return nativeType(value)
end
globalEnvironment.error=function(value,level)
    if nativeType(value)=="string" or value==nil then return nativeError(value,level) end
    local wrapped=setmetatable({_darkzType="ErrorValue",_errorValue=value},{
        __tostring=function(self) return tostring(self._errorValue) end
    })
    return nativeError(wrapped,level)
end
globalEnvironment.ypcall=globalEnvironment.pcall
globalEnvironment.Instance=Instance
local nativeTypeof=typeof
globalEnvironment.typeof=function(value)
    if type(value)=="table" then
        local darkzType=rawget(value,"_darkzType")
        if darkzType then return darkzType end
        if rawget(value,"_properties")~=nil then return "Instance" end
        if getmetatable(value)==SignalClass then return "RBXScriptSignal" end
        if rawget(value,"_enumType")~=nil then return "EnumItem" end
    end
    return nativeTypeof(value)
end
globalEnvironment.Enum=Enum
globalEnvironment.BrickColor=BrickColor
globalEnvironment.Random=Random
globalEnvironment.Ray=Ray
globalEnvironment.spawn=function(callback,...) return task.defer(callback,...) end
globalEnvironment.delay=function(seconds,callback,...) return task.delay(seconds,callback,...) end
globalEnvironment.wait=function(seconds) return task.wait(seconds) end
globalEnvironment.Vector2=Vector2
globalEnvironment.Vector2int16=Vector2int16
globalEnvironment.Vector3=Vector3
globalEnvironment.Color3=Color3
globalEnvironment.UDim=UDim
globalEnvironment.UDim2=UDim2
globalEnvironment.Rect=Rect
globalEnvironment.CFrame=CFrame

DARKZ_CAPABILITIES={
    LuauVM=true,InstanceTree=true,ClassPropertyValidation=true,Signals=true,
    BindableEvent=true,BindableFunction=true,Enum=true,CFrameMath=true,
    ModuleScripts=true,ScriptLoading=true,MemoryLimit=true,ExecutionTimeLimit=true,
    -- Build 004: behavior covered by tests/roblox_core_build004.luau.
    AncestryChangedPropagation=true,DescendantEvents=true,ParentEventOrdering=true,
    SharedAncestorFiltering=true,DirectChildLookup=true,
    SignalConnect=true,SignalDisconnect=true,SignalOnce=true,SignalWait=true,SignalWaitCancellation=true,
    ScriptLifecycle=true,RunContextServer=true,ModuleScriptCache=true,ClassConstrainedInstanceProperties=true,
    ScriptEnvironmentIsolation=true,DataModelServices=true,TypedValueObjects=true,
    ExpandedClassHierarchy=true,ExpandedPropertyDescriptors=true,
    InstanceTags=true,CollectionServiceTagSubset=true,FindFirstDescendant=true,
    WaitForChild=true,WaitForChildCancellationCleanup=true,CloneArchivableSemantics=true,ParentLockAfterDestroy=true,
    InstanceNewParent=true,ConstraintPropertyModel=true,ProximityPromptPropertyModel=true,
    ClickDetectorPropertyModel=true,GuiLayoutPropertyModel=true,ScrollingFramePropertyModel=true,
    LightingPropertyModel=true,
    CollectionServiceDataModelMembership=true,CollectionServiceGetAllTags=true,CollectionServiceGlobalTagSignals=true,
    PlayersServiceSubset=true,TeamsServiceSubset=true,DebrisService=true,RunServiceServerContext=true,
    RunServiceHeartbeatDispatch=true,ContextActionServiceBindingRegistry=true,
    TweenServiceCreate=true,TweenServiceGetValue=true,TweenServiceSmoothDampSubset=true,TweenInfoValidation=true,
    TweenPlaybackLifecycle=true,TweenConflictCancellation=true,TweenTaskStartTiming=true,
    TweenServiceCFrameSmoothDamp=true,TweenServiceFullCreateTypes=true,
    TweenServiceFullGetValueContract=true,TweenReadonlyConfiguration=true,TweenInstanceInheritance=true,
    TweenDelayedPauseResume=true,TweenPlaybackMethodClassGuards=true,
    TweenPropertyBoundEnforcement=true,TweenCFrameEasingExtrapolation=true,
    PVInstancePivotAPI=true,ModelBoundingBoxAPI=true,BasePartPivotOffset=true,AttachmentWorldSpaceAPI=true,
    BasePartClosestPointBlockGeometry=true,BasePartJointTopology=true,BasePartBreakJoints=true,
    ModelCanonicalScaling=true,ModelScaleSupportedDescendants=true,
    -- Explicit platform/runtime boundaries; these are not faked by the host.
    Rendering=false,Physics=false,Networking=false,Replication=false,
    RobloxAuthentication=false,RobloxEngine=false,LocalScriptClientExecution=false,
}
print("[DARKZ] Runtime ready: Instances, validated properties, Bindables, Enum, CFrame, Modules")


-- Build 004: expanded Instance query and lifecycle contract -----------------
function objectMethods:IsAncestorOf(descendant)
    assert(type(descendant)=="table" and descendant._properties,"IsAncestorOf expects an Instance")
    return descendant:IsDescendantOf(self)
end
function objectMethods:FindFirstAncestor(name)
    local current=self.Parent
    while current do
        if current.Name==name then return current end
        current=current.Parent
    end
    return nil
end
function objectMethods:FindFirstAncestorOfClass(className)
    local current=self.Parent
    while current do
        if current.ClassName==className then return current end
        current=current.Parent
    end
    return nil
end
function objectMethods:FindFirstAncestorWhichIsA(className)
    local current=self.Parent
    while current do
        if current:IsA(className) then return current end
        current=current.Parent
    end
    return nil
end
function objectMethods:GetRoot()
    local current=self
    while current.Parent do current=current.Parent end
    return current
end
function objectMethods:GetPropertyChangedSignal(property)
    assert(type(property)=="string","property name must be a string")
    assert(findDescriptor(self._className,property) or property=="Parent","[DARKZ] unknown property signal: "..property)
    if not self._propertySignals[property] then self._propertySignals[property]=SignalClass.new() end
    return self._propertySignals[property]
end
function objectMethods:ClearAllChildren()
    for _,child in ipairs(self:GetChildren()) do child:Destroy() end
end
function objectMethods:GetAttributes()
    return table.clone(self._attributes)
end


-- Native R36S host drives a deterministic local frame. RenderStepped fires
-- before scene submission; DARKZ_STEP advances tweens, Heartbeat and task.
function DARKZ_FRAME(dt)
    assert(type(dt) == "number" and dt >= 0 and dt == dt and dt < math.huge,
        "[DARKZ] frame delta must be finite and non-negative")
    if runService and runService.RenderStepped then
        runService.RenderStepped:Fire(dt)
    end
    return DARKZ_STEP(dt)
end
