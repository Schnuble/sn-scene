-- One local driver per moving scene vehicle. The actor group owns the seat
-- and verifies the vehicle and its occupant before calling update.
SceneDriving = {}
local D = SceneDriving

local function distance(p,q)
    return math.sqrt((q.x-p.x)^2+(q.y-p.y)^2)
end

function D.stop(car)
    car.pace = nil
    if not car.moving then return end
    local e = car.entity
    SetVehicleHandbrake(e,true)
    SetVehicleForwardSpeed(e,0.0,false)
    SetEntityVelocity(e,0.0,0.0,0.0)
    FreezeEntityPosition(e,true)
    SetEntityCollision(e,false,false,false)
    car.moving = false
end

-- Speed is a request to the driver, in metres per second. Keep the 45 m/s
-- limit on automatic timing only. Never change the vehicle's handling or power.
local aggression = {normal=.2,sport=.6,aggressive=1.0}

local function cruise(p,q,pos,ms)
    if q.speedMode=='full' then return 500/3.6 end
    if q.speedMode=='manual' then return q.speedKmh/3.6 end
    -- A preview can begin after the last drive-through point.
    if ms>=q.t then pos,ms = p,p.t or 0 end
    local seconds = math.max(.001,(q.t-ms)/1000)
    local travel = seconds-math.min(1,seconds*.35)
    return math.max(1.0,math.min(45.0,distance(pos,q)/travel))
end

local function rolling(p,q)
    return q and q.ease~='hold' and distance(p,q)>.05
end

local function begin(car)
    if car.moving then return end
    local e = car.entity
    SetEntityNoCollisionEntity(e,PlayerPedId(),true)
    FreezeEntityPosition(e,false)
    SetEntityCollision(e,true,true,false)
    ActivatePhysics(e)
    SetVehicleOnGroundProperly(e,false,0,false)
    SetVehicleHandbrake(e,false)
    SetVehicleEngineOn(e,true,true,false)
    SetDriverAbility(car.driver.entity,1.0)
    car.moving = true
end

local function setSpeed(ped,speed)
    if SetDriveTaskMaxCruiseSpeed then SetDriveTaskMaxCruiseSpeed(ped,speed) end
    if SetDriveTaskCruiseSpeed then SetDriveTaskCruiseSpeed(ped,speed) end
end

-- A cruise request alone doesn't guarantee acceleration. Keep feedback local
-- to the current driving order. Auto timing and stationary actors opt out.
local function paceFor(mode,speed,goal)
    if mode=='manual' or mode=='full' then
        return {speed=speed,goal=goal,full=mode=='full'}
    end
end

-- Collect an asynchronous result on the next frame, even when the next
-- speed sample is still a few frames away. Never wait for a probe.
local function readAhead(p,ms)
    local status,hit = GetShapeTestResult(p.ray,Citizen.PointerValueInt(),
        Citizen.PointerValueVector(),Citizen.PointerValueVector(),Citizen.PointerValueEntity(),false)
    if status==1 and ms-p.sent<300 then return end
    p.ray=nil
    p.clear=status==2 and (hit==false or hit==0)
end

local function clearAhead(p,e,pos,f,range,ms)
    if p.ray or not (StartShapeTestCapsule or StartShapeTestLosProbe) or not GetShapeTestResult or not Citizen
        or not Citizen.PointerValueEntity or not Citizen.PointerValueVector or not Citizen.PointerValueInt then return false end
    local clear = p.clear and ms-p.sent<=180
    local z = pos.z+.55
    local x1,y1,z1 = pos.x+1.5*f.x,pos.y+1.5*f.y,z+1.5*f.z
    local x2,y2,z2 = pos.x+range*f.x,pos.y+range*f.y,z+range*f.z
    if StartShapeTestCapsule then
        p.ray = StartShapeTestCapsule(x1,y1,z1,x2,y2,z2,.65,-1,e,7)
    else
        p.ray = StartShapeTestLosProbe(x1,y1,z1,x2,y2,z2,-1,e,7)
    end
    if p.ray==0 then p.ray=nil end
    p.sent,p.clear=ms,false
    return clear
end

local function regulate(car,p,ms)
    if p.ray then readAhead(p,ms) end
    if p.time and ms-p.time<80 then return end
    local dt = (ms-(p.time or ms))/1000
    p.time = ms
    local e,leg = car.entity,car.roadLeg
    local request = leg and leg.request or p.speed
    local actual = GetEntitySpeed(e)
    -- Some vehicles don't report their limit until the engine is running.
    -- Without a usable estimate only refresh the native request.
    if not p.limit and GetVehicleEstimatedMaxSpeed and ms>=(p.readAt or 0) then
        p.readAt = ms+1000
        local ok,top = pcall(GetVehicleEstimatedMaxSpeed,e)
        if ok and type(top)=='number' and top>0 and top<=500/3.6 then p.limit=top end
    end
    local target = math.min(request,p.limit or request)
    -- Reassert the active task's request, including any corner limit, without
    -- replacing its destination or resetting the driver's route.
    if not p.retry then p.retry=ms+750 end
    if actual+1<target and ms>=p.retry then
        setSpeed(car.driver.entity,request)
        p.retry=ms+750
    end
    local last = p.last
    p.last = nil
    if not p.limit or actual<2 or actual>=target or (leg and leg.exit)
        or not GetEntityForwardVector or not GetEntityVelocity or not IsVehicleOnAllWheels
        or not GetIsVehicleEngineRunning then return end
    local running,wheels = GetIsVehicleEngineRunning(e),IsVehicleOnAllWheels(e)
    if (running~=true and running~=1) or (wheels~=true and wheels~=1) then return end
    local f,v = GetEntityForwardVector(e),GetEntityVelocity(e,0)
    local length = math.sqrt(f.x*f.x+f.y*f.y)
    if length<.95 then return end
    local x,y = f.x/length,f.y/length
    local speed = v.x*x+v.y*y
    if speed<2 or math.abs(v.x*y-v.y*x)>.08*speed then return end
    local prevX,prevY = p.x,p.y
    p.last,p.x,p.y = speed,x,y
    if not last or dt<=0 or dt>.18 or speed<last-1.5*dt then return end
    -- Yield to steering, braking, obstacles and the run-out for a planned
    -- stop or turn. The native driver still has to pull away on its own.
    if x*prevX+y*prevY<0 or math.abs(prevX*y-prevY*x)*speed>2.5*dt then return end
    local pos = GetEntityCoords(e,true,false)
    local range = 6+speed*.6+speed*speed/12
    if p.goal and distance(pos,p.goal)<=range then return end
    if not clearAhead(p,e,pos,f,range,ms) then return end
    -- Top up only the missing longitudinal acceleration. Keep lateral and
    -- vertical momentum, engine output and handling untouched.
    local rate = (p.full and 5.5 or 3.5)*(1-.55*speed/p.limit)
    local delta = math.min(target-actual,rate*math.min(dt,.1)-math.max(0,speed-last))
    if delta>.001 then
        SetEntityVelocity(e,v.x+x*delta,v.y+y*delta,v.z)
        p.last = speed+delta
    end
end

-- Original direct mode. Keep the timing and straight extensions of saved scenes.
local function sendOrder(car,q,x,y)
    local ped,speed = car.driver.entity,car.speed
    if SetDriverAggressiveness then SetDriverAggressiveness(ped,aggression[q.drivingStyle or 'normal']) end
    TaskVehicleDriveStraightToPoint(ped,car.entity,x,y,q.z,speed,0.75,16777216,false)
    setSpeed(ped,speed)
end

-- Keep the braking point beyond a pass-through. Extend the last straight
-- periodically if there is still scene time after the last waypoint.
local function extend(car,q)
    local exit = car.exit
    exit.x = exit.x+exit.dx
    exit.y = exit.y+exit.dy
    sendOrder(car,q,exit.x,exit.y)
end

local function continueLeg(car,path,i,ms)
    if not car.moving then return false end
    local q,nextPoint = path[i],path[i+1]
    if not nextPoint then
        if car.exit and distance(GetEntityCoords(car.entity,true,false),car.exit)<car.exit.refresh then
            extend(car,q)
        end
        return false
    end
    if q.stop or not rolling(q,nextPoint) then return false end
    -- Time-driven scenes retain their existing hand-off window. A freely
    -- selected speed can reach the corner well before the nominal time.
    if not car.exit and q.t-ms>1500 then return false end
    local radius = car.exit and math.min(12,math.max(4,GetEntitySpeed(car.entity)*.35)) or 4
    return distance(GetEntityCoords(car.entity,true,false),q)<=radius
end

-- Submit one order per leg. Never reset a moving car's transform every frame.
local function direct(car,pose,i,ms,place)
    local row,e = car.row,car.entity
    local path = row.route
    local last = path[#path]
    if i>#path and last.stop==false and rolling(path[#path-1] or row,last) then i=#path end
    local first = not car.playing or ms<car.ms
    if first then
        D.stop(car)
        place(car,pose)
    else
        if i<=car.leg then
            -- A previous frame may have advanced early into the next corner.
            if not continueLeg(car,path,car.leg,ms) then return true end
            i = car.leg+1
        else
            local prev = path[i-1]
            if prev.ease=='hold' then
                D.stop(car)
                place(car,pose)
            elseif prev.stop and rolling(prev,path[i]) and ms-prev.t<math.min(400,(path[i].t-prev.t)*.4) then
                -- Ensure an explicit stop between two driving legs is visible.
                D.stop(car)
                return true
            end
        end
    end
    car.leg,car.exit = i,nil
    local p,q = path[i-1] or row,path[i]
    if not rolling(p,q) then
        D.stop(car)
        return true
    end
    begin(car)
    car.speed = cruise(p,q,GetEntityCoords(e,true,false),ms)
    local nextPoint = path[i+1]
    local pass = q.stop==false or (q.stop==nil and (q.speedMode=='manual' or q.speedMode=='full'))
    car.pace = paceFor(q.speedMode,car.speed,q)
    if pass and (rolling(q,nextPoint) or (not nextPoint and q.stop==false)) then
        if car.pace and not nextPoint then car.pace.goal=nil end
        local ahead = nextPoint and math.max(10,car.speed*1.25) or math.max(100,car.speed*5)
        local k = ahead/distance(p,q)
        car.exit = {x=q.x,y=q.y,dx=(q.x-p.x)*k,dy=(q.y-p.y)*k,refresh=ahead*.5}
        extend(car,q)
    else
        sendOrder(car,q,q.x,q.y)
    end
    return true
end

-- GTA VI 1.0.2.1 traffic preset used in ViceHook's driving tests.
-- These flags request obstacle handling. They do not disable collisions.
local function flags(row,ignoreSignals,pace)
    local style = 0x104087
    -- ViceHook measured lower speeds with 0x4000 in ordinary traffic.
    if pace then style = style & ~0x4000 end
    -- GTA VI has no confirmed per-driver signal override. Keep the route
    -- and the independent vehicle / pedestrian flags when omitting bit 7.
    if ignoreSignals then style = style & ~0x80 end
    if row.avoidTraffic==false then style = style & ~0x5 end
    if row.avoidPeds==false then style = style & ~0x2 end
    return style
end

-- A confirmed red-light stop can still occur. Temporarily request the
-- fast traffic preset on the same task, retaining the avoidance switches.
-- Never change a world traffic light, force vehicle speed or replace the goal.
local function checkSignal(car,leg,pos,left,ms)
    if not SetDriveTaskDrivingStyle or not IsVehicleStoppedAtTrafficLights then return end
    if leg.crossing then
        if distance(pos,leg.crossing)>=12 or left<=6 then
            SetDriveTaskDrivingStyle(car.driver.entity,flags(car.row,true,car.pace))
            leg.crossing=nil
        end
        return
    end
    local stopped = left>6 and GetEntitySpeed(car.entity)<=.7 and IsVehicleStoppedAtTrafficLights(car.entity)
    if stopped~=true and stopped~=1 then
        leg.redSince=nil
        return
    end
    leg.redSince=leg.redSince or ms
    if ms-leg.redSince>=320 then
        local avoidance=flags(car.row,true) & 0x7
        SetDriveTaskDrivingStyle(car.driver.entity,0xC0020 | avoidance)
        leg.crossing,leg.redSince={x=pos.x,y=pos.y},nil
    end
end

-- Preserve a point already on the desired lane. Never jump to a remote
-- node, a bridge overhead or a roadway on the other side of a tunnel.
local function target(row,q)
    if row.snapToRoad==false or not GetClosestVehicleNodeWithHeading or not Citizen
        or not Citizen.PointerValueVector or not Citizen.PointerValueFloat then return q end
    if IsPointOnRoad then
        local ok,on = pcall(IsPointOnRoad,q.x,q.y,q.z,0)
        if ok and (on==true or on==1) then return q end
    end
    local ok,found,node,heading = pcall(GetClosestVehicleNodeWithHeading,q.x,q.y,q.z,
        Citizen.PointerValueVector(),Citizen.PointerValueFloat(),1,3.0,false)
    if ok and (found==true or found==1) and (type(node)=='table' or type(node)=='vector3' or type(node)=='userdata')
        and type(node.x)=='number'
        and type(node.y)=='number' and type(node.z)=='number'
        and math.abs(q.z-node.z)<=3.0 and distance(q,node)<=12.0 then
        return {x=node.x,y=node.y,z=node.z,heading=type(heading)=='number' and heading or q.heading,pitch=q.pitch,roll=q.roll}
    end
    return q
end

local function order(car,style,speed,goal)
    local ped = car.driver.entity
    if SetDriverAggressiveness then SetDriverAggressiveness(ped,aggression[style or 'normal']) end
    local ok,result
    if goal then
        -- Native road navigation. Do not extrapolate into the junction:
        -- the next order takes over before a through point.
        ok,result = pcall(TaskVehicleDriveToCoord,ped,car.entity,goal.x,goal.y,goal.z,
            speed,0,0,flags(car.row,car.row.ignoreSignals,car.pace),1.5,-1.0)
    else
        ok,result = pcall(TaskVehicleDriveWander,ped,car.entity,speed,flags(car.row,false,car.pace),false)
    end
    if not ok or result==false then return false,'drive_failed' end
    setSpeed(ped,speed)
    return true
end

-- Estimate the bend at the authored waypoint. The native still handles
-- corners within a leg. Only lower cruise speed on approach to a bend.
local function bendSpeed(a,b,c)
    local len = distance(a,b)*distance(b,c)
    if len<.01 then return end
    local cosine = ((b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y))/len
    if cosine<.94 then return math.max(5,8.5+cosine*8) end
end

local function approach(leg,left,pos)
    local speed = leg.speed
    -- Allow 4 m/s² of braking before handing over to the next road.
    if leg.bend then speed = math.min(speed,math.sqrt(leg.bend^2+8*math.max(0,left-leg.radius))) end
    -- A new navigation task can start before the turn. Keep the corner cap
    -- until the car has entered the outgoing street, then let GTA accelerate.
    if leg.exit then
        local corner = leg.exit
        local progress = (pos.x-corner.x)*corner.dx+(pos.y-corner.y)*corner.dy
        if progress<4 then speed = math.min(speed,corner.limit) else leg.exit=nil end
    end
    return speed
end

local function startLeg(car,i,ms,previous)
    local row = car.row
    local path = row.route
    local p,q,nextPoint = path[i-1] or row,path[i],path[i+1]
    local pos = GetEntityCoords(car.entity,true,false)
    local goal = target(row,q)
    local left = distance(pos,goal)
    -- Do not try to recover lost time by speeding after a traffic delay.
    local speed = cruise(p,q,pos,car.seeking and ms or (p.t or 0))
    local through = not q.stop and (rolling(q,nextPoint) or (not nextPoint and q.stop==false))
    local leg = {goal=goal,speed=speed,through=through,started=ms}
    if through and nextPoint and row.slowCorners~=false then leg.bend = bendSpeed(pos,goal,nextPoint) end
    local handoff = math.min(speed,leg.bend or speed)*.85+2
    leg.radius = through and math.min(math.max(5,handoff),18,math.max(2,left*.45)) or 2.0
    if previous and previous.bend then
        local from = previous.goal
        local length = distance(from,goal)
        if length>4 then
            leg.exit={x=from.x,y=from.y,dx=(goal.x-from.x)/length,dy=(goal.y-from.y)/length,limit=previous.bend}
        end
    end
    car.roadLeg,car.seeking = leg,false
    begin(car)
    car.pace = paceFor(q.speedMode,speed,(not through or leg.bend) and goal or nil)
    leg.request = approach(leg,left,pos)
    return order(car,q.drivingStyle,leg.request,goal)
end

local function wander(car,speed,style,mode)
    begin(car)
    car.pace = paceFor(mode,speed)
    car.wandering = true
    return order(car,style,speed)
end

-- Road progress follows physical arrival, not a deadline. An explicit cut
-- still happens at its timestamp, even if traffic held the driver up.
local function road(car,ms,sample,place)
    local row = car.row
    local path = row.route
    local free = row.driveMode=='wander'
    if not car.playing or ms<car.ms or (car.cut and ms>=car.cut) then
        D.stop(car)
        car.roadLeg,car.waitUntil = nil,nil
        car.cut,car.wandering,car.seeking = nil,false,true
        if free then
            place(car,row)
            return wander(car,(row.wanderSpeedKmh or 40)/3.6,row.wanderStyle,'manual')
        end
        -- Only a seek or a hard cut needs a timeline pose. No interpolation
        -- of the authored path while GTA steers the vehicle.
        local pose,i = sample(row,ms)
        car.leg = i
        place(car,target(row,pose))
        for j=i,#path do
            if path[j].ease=='hold' then car.cut=path[j].t break end
        end
        local last = path[#path]
        if i>#path and last.stop==false and rolling(path[#path-1] or row,last) then
            local prev = path[#path-1] or row
            return wander(car,cruise(prev,last,prev,prev.t or 0),last.drivingStyle,last.speedMode)
        end
    end
    if car.wandering or (car.waitUntil and ms<car.waitUntil) then return true end
    local n,leg = car.leg,car.roadLeg
    local q = path[n]
    while not leg and not rolling(path[n-1] or row,q) do
        if not q or ms<q.t then return true end
        n = n+1
        q,car.leg = path[n],n
    end
    if not leg then return startLeg(car,n,ms) end
    if leg.nextCheck and ms<leg.nextCheck then return true end
    leg.nextCheck = ms+80
    local pos = GetEntityCoords(car.entity,true,false)
    local left = distance(pos,leg.goal)
    local arrived = left<=leg.radius or (ms-leg.started>750 and left<=4 and GetEntitySpeed(car.entity)<.6)
    if not arrived or math.abs(pos.z-leg.goal.z)>4 then
        if car.row.ignoreSignals then checkSignal(car,leg,pos,left,ms) end
        local speed = approach(leg,left,pos)
        if math.abs(leg.request-speed)>.5 then
            leg.request = speed
            setSpeed(car.driver.entity,speed)
        end
        return true
    end
    car.roadLeg,car.leg = nil,n+1
    if leg.through then
        if not path[n+1] then return wander(car,leg.speed,q.drivingStyle,q.speedMode) end
        return startLeg(car,n+1,ms,leg)
    end
    D.stop(car)
    car.waitUntil = math.max(q.t,ms+400)
    return true
end

function D.update(car,ms,sample,place)
    if car.moving then SetEntityNoCollisionEntity(car.entity,PlayerPedId(),true) end
    local ok,err
    if car.row.driveMode=='road' or car.row.driveMode=='wander' then
        ok,err = road(car,ms,sample,place)
    else
        local pose,i = sample(car.row,ms)
        ok,err = direct(car,pose,i,ms,place)
    end
    if ok and car.moving and car.pace then regulate(car,car.pace,ms) end
    return ok,err
end
