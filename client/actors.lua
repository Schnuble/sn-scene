-- This table owns only local entities created for one editor/preview/playback.
-- Keep it per run: any of the VI:MP Create* calls can resume after cancellation.
SceneActors = {}
local A = SceneActors
local rad = math.rad

function A.new()
    return {entities={}, byId={}, cars={}, riders={}, walkers={}, tasks={}, dicts={}}
end

local function alive(e)
    return e and e~=0 and DoesEntityExist(e)
end

local function owned(entry)
    return entry and alive(entry.entity) and entry.entity~=PlayerPedId()
        and GetEntityModel(entry.entity)==entry.model
end

function A.get(s,id)
    local entry = s and not s.closed and s.byId[id]
    if owned(entry) then return entry.entity end
end

local function localCar(e)
    return (not NetworkGetEntityIsNetworked or not NetworkGetEntityIsNetworked(e))
        and (not NetworkHasControlOfEntity or NetworkHasControlOfEntity(e))
end

local function remove(entry)
    if not owned(entry) then return end
    local e = entry.entity
    if entry.kind=='vehicle' then
        if not localCar(e) then return end
        local count = GetVehicleMaxNumberOfPassengers and GetVehicleMaxNumberOfPassengers(e) or 0
        -- Scene riders are deleted first. Never remove a car under someone else.
        for seat=-1,math.max(0,count)-1 do
            if alive(GetPedInVehicleSeat(e,seat)) then
                FreezeEntityPosition(e,false)
                SetEntityCollision(e,true,true,false)
                ResetEntityAlpha(e)
                return
            end
        end
    end
    DeleteEntity(e)
end

function A.clear(s)
    if not s or s.closed then return end
    s.closed = true
    -- Reverse order: attachments, peds, then their vehicles.
    for i=#s.entities,1,-1 do pcall(remove,s.entities[i]) end
    if RemoveAnimDict then
        for dict in pairs(s.dicts) do pcall(RemoveAnimDict,dict) end
    end
    s.entities,s.byId,s.cars,s.riders,s.walkers,s.tasks,s.dicts = {},{},{},{},{},{},{}
end

local function track(s,e,kind,id)
    if not alive(e) or e==PlayerPedId() then return end
    local entry = {entity=e,kind=kind,model=GetEntityModel(e)}
    if s.closed then
        remove(entry)
        return
    end
    s.entities[#s.entities+1] = entry
    if id then s.byId[id] = entry end
    return entry
end

local function place(entry,p)
    local e = entry.entity
    SetEntityCoordsNoOffset(e,p.x,p.y,p.z,false,false,false,0.0)
    if entry.kind=='vehicle' or entry.kind=='prop' then
        SetEntityRotation(e,rad(p.pitch or 0),rad(p.roll or 0),p.heading or 0,2,true)
    else
        SetEntityHeading(e,p.heading or 0)
    end
end

local function show(e,hidden)
    if hidden then
        SetEntityVisible(e,false)
        SetEntityAlpha(e,0,false)
        return
    end
    SetEntityVisible(e,true)
    ResetEntityAlpha(e)
end

local function loadActor(s,row,hidden)
    local car = row.vehicle and row.vehicle~='' and s.byId[row.vehicle]
    if car and not owned(car) then return false,'actor_lost' end
    local pos = car and car.row or row
    local x,y,z = pos.x,pos.y,pos.z
    RequestCollisionAtCoord(x,y,z)
    local e,shape
    if row.kind=='vehicle' then
        -- The VI:MP wrapper takes a 64-bit model key. It ignores FiveM's
        -- network flag, a car stays local until a real player drives it.
        local key = tonumber(row.model) or GetModelKey(row.model)
        if not key or key==0 or not math.tointeger(key) then return false,'model_failed' end
        -- CreateVehicle takes degrees. The transform setters below take radians.
        e = CreateVehicle(key,x,y,z,math.deg(row.heading or 0),false)
    elseif row.kind=='prop' then
        e = CreateObjectNoOffset(row.model,x,y,z,false,false,false)
    else
        local model = row.model
        if row.kind=='player' then
            -- Only copy data the SDK can apply to a local ped. Its outfit
            -- setters target the live player, who must never receive a task.
            local me = PlayerPedId()
            if not alive(me) then return false,'model_failed' end
            model = GetEntityModel(me)
            if not model or model==0 then return false,'model_failed' end
            if not hidden and GetPedBodyShape then
                local ok,v = pcall(GetPedBodyShape,me)
                if ok and type(v)=='table' and next(v) then shape=v end
            end
        end
        e = CreatePed(4,model,x,y,z,pos.heading or 0,false,false)
    end
    local entry = track(s,e,row.kind,row.id)
    if not entry then return false,'model_failed' end
    entry.row,entry.hidden = row,hidden
    if row.kind=='vehicle' then
        if not localCar(e) then return false,'actor_lost' end
        s.cars[#s.cars+1] = entry
    elseif row.kind~='prop' then
        if shape and SetPedBodyShape then pcall(SetPedBodyShape,e,shape) end
        if SetBlockingOfNonTemporaryEvents then SetBlockingOfNonTemporaryEvents(e,true) end
        if car then
            entry.car = car
            if (row.seat or -1)==-1 then car.driver = entry end
            s.riders[#s.riders+1] = entry
        elseif row.route and #row.route>0 then
            s.walkers[#s.walkers+1] = entry
        end
    end
    FreezeEntityPosition(e,true)
    SetEntityCollision(e,false,false,false)
    place(entry,pos)
    show(e,hidden)
    return true
end

-- Cosmetic asset, never a weapon/inventory grant. Keep even this attachment
-- non-networked so detaching or removing the parent cannot publish it.
local function equip(s,entry)
    local row = entry.row
    local e = CreateObjectNoOffset(row.weapon,row.x,row.y,row.z,false,false,false)
    local prop = track(s,e,'attachment')
    if not prop or not owned(entry) then return false end
    local bone = GetPedBoneIndex(entry.entity,22798)
    if not bone or bone<0 then bone = GetPedBoneIndex(entry.entity,57005) end
    if not bone or bone<0 then return false end
    SetEntityCollision(e,false,false,false)
    FreezeEntityPosition(e,false)
    AttachEntityToEntity(e,entry.entity,bone,0.02,0.01,0.0,0.0,0.0,0.0,false,false,false,false,2)
    entry.weapon = prop
    return true
end

-- Seating is asynchronous, especially in aircraft. Verify every seat together
-- so adding passengers does not multiply the wait. Never evict an occupant.
local function seatRiders(s)
    if #s.riders==0 then return true end
    for tick=0,20 do
        if s.closed then return false,'cancelled' end
        local ready = true
        for _,entry in ipairs(s.riders) do
            local car,ped,seat = entry.car.entity,entry.entity,entry.row.seat or -1
            if not owned(entry) or not owned(entry.car) or not localCar(car) then return false,'actor_lost' end
            local seats = GetVehicleMaxNumberOfPassengers and GetVehicleMaxNumberOfPassengers(car)
            if seat>=0 and seats and seats>=0 and seat>=seats then
                ready = false
            else
                local rider = GetPedInVehicleSeat(car,seat)
                if rider~=ped then
                    if alive(rider) then return false,'seat_failed' end
                    ready = false
                    if (tick==0 or tick==3 or tick==9 or tick==16) and GetVehiclePedIsIn(ped,false)==0
                        and (not IsVehicleSeatFree or IsVehicleSeatFree(car,seat)) then
                        FreezeEntityPosition(ped,false)
                        if tick==9 and TaskWarpPedIntoVehicle then
                            TaskWarpPedIntoVehicle(ped,car,seat)
                        else
                            SetPedIntoVehicle(ped,car,seat)
                        end
                    end
                end
            end
        end
        if ready and tick>=3 then
            for _,entry in ipairs(s.riders) do show(entry.entity,entry.hidden) end
            return true
        end
        Wait(50)
    end
    return false,'seat_failed'
end

local function engine(car)
    local e,on = car.entity,car.row.engine==true
    SetVehicleEngineOn(e,on,true,false)
    if on and SetHeliBladesFullSpeed and IsThisModelAHeli and IsThisModelAHeli(car.model) then
        SetHeliBladesFullSpeed(e)
    end
end

local function hash(value)
    local h = tonumber(value) or GetHashKey(value)
    if h and h~=0 and math.tointeger(h) and h>=-2147483648 and h<=4294967295 then return h end
end

local function prepare(s,entry)
    local a = entry.row.animation
    local task = {actor=entry,animation=a}
    if a.scenario and a.scenario~='' then
        task.scenario = hash(a.scenario)
        if not task.scenario or not TaskStartScenarioInPlaceHash then return false end
    else
        task.dict,task.clip = hash(a.dict),hash(a.clip)
        if not task.dict or not task.clip then return false end
        if not s.dicts[task.dict] then
            if DoesAnimDictExist and not DoesAnimDictExist(task.dict) then return false end
            if RequestAnimDict(task.dict)==false then return false end
            s.dicts[task.dict] = true
        end
    end
    s.tasks[#s.tasks+1] = task
    return true
end

local function start(task)
    local a,ped = task.animation,task.actor.entity
    if task.scenario then
        return TaskStartScenarioInPlaceHash(ped,task.scenario,-1,false,0,-1.0,false)~=false
    end
    return TaskPlayAnim(ped,task.dict,task.clip,a.blendIn or 8.0,a.blendOut or -8.0,
        task.duration or a.duration or -1,a.flags or 1,0.0,false,false,false)
end

local function awaitDictionaries(s)
    local began = GetGameTimer()
    repeat
        if s.closed then return false,'cancelled' end
        local pending = false
        for dict in pairs(s.dicts) do
            if not HasAnimDictLoaded(dict) then pending = true end
        end
        if not pending then return true end
        Wait(50)
    until GetGameTimer()-began>=5000
    return false,'animation_failed'
end

-- Wheel bones identify cars even when VI:MP's model predicates reject a
-- 64-bit model key. Keep aircraft and vehicles without road wheels on rails.
local function roadVehicle(car)
    if not TaskVehicleDriveStraightToPoint then return false end
    local e = car.entity
    if GetVehicleWheelCount(e)<2 then return false end
    if IsThisModelAHeli(car.model) or IsThisModelAPlane(car.model) then return false end
    local left = GetEntityBoneIndexByName(e,GetHashKey('wheel_lf'))
    local right = GetEntityBoneIndexByName(e,GetHashKey('wheel_rf'))
    return (left>=0 and right>=0 and left~=right) or IsThisModelACar(car.model)
        or IsThisModelABike(car.model) or IsThisModelAQuadbike(car.model)
end

local function distance(p,q)
    return math.sqrt((q.x-p.x)^2+(q.y-p.y)^2)
end

local function needsDriver(car)
    local row = car.row
    if row.drive==false or not row.engine or not row.route then return false end
    local p = row
    for _,q in ipairs(row.route) do
        if q.ease~='hold' and distance(p,q)>.05 then return roadVehicle(car) end
        p = q
    end
    return false
end

local function prepareDrivers(s)
    for _,car in ipairs(s.cars) do
        if not owned(car) or not localCar(car.entity) then return false,'actor_lost' end
        if needsDriver(car) then
            car.ai = true
            if not car.driver then
                -- An unnamed local actor goes through the same seat checks and
                -- reverse-order cleanup as an explicitly assigned driver.
                local ok,err = loadActor(s,{kind='player',vehicle=car.row.id,seat=-1},true)
                if not ok then return false,err end
            end
        end
    end
    return true
end

local function load(s,scene,playing)
    -- Vehicle references may point forward in the saved list.
    for _,kind in ipairs({'vehicle','prop','player','ped'}) do
        for _,row in ipairs(scene.actors) do
            if row.kind==kind then
                local ok,err = loadActor(s,row)
                if not ok then return false,err end
            end
        end
    end
    for _,row in ipairs(scene.actors) do
        local entry = s.byId[row.id]
        if not owned(entry) then return false,'actor_lost' end
        if not entry.car then
            if row.weapon and row.weapon~='' and not equip(s,entry) then return false,'weapon_failed' end
            if playing and row.animation and not prepare(s,entry) then return false,'animation_failed' end
        end
    end
    if playing then
        local ready,reason = prepareDrivers(s)
        if not ready then return false,reason end
    end
    local ok,err = seatRiders(s)
    if not ok then return false,err end
    for _,car in ipairs(s.cars) do
        if not owned(car) or not localCar(car.entity) then return false,'actor_lost' end
        engine(car)
    end
    return awaitDictionaries(s)
end

function A.load(s,scene,playing)
    if s.closed then return false,'cancelled' end
    if s.used then return false,'actor_failed' end
    s.used = true
    local success,ok,err = pcall(load,s,scene,playing)
    if s.closed then return false,'cancelled' end
    if not success or not ok then
        A.clear(s)
        return false,err or 'actor_failed'
    end
    s.began = GetGameTimer()
    return true
end

local function arc(a,b,t,period)
    a,b = a or 0,b or 0
    return a + ((b-a+period/2)%period-period/2)*t
end

local function stopDriving(car)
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

local function sendOrder(car,q,x,y)
    local ped,speed = car.driver.entity,car.speed
    if SetDriverAggressiveness then SetDriverAggressiveness(ped,aggression[q.drivingStyle or 'normal']) end
    TaskVehicleDriveStraightToPoint(ped,car.entity,x,y,q.z,speed,0.75,16777216,false)
    if SetDriveTaskMaxCruiseSpeed then SetDriveTaskMaxCruiseSpeed(ped,speed) end
    if SetDriveTaskCruiseSpeed then SetDriveTaskCruiseSpeed(ped,speed) end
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
local function drive(car,pose,i,ms)
    local row,e,driver = car.row,car.entity,car.driver
    if not owned(driver) or GetPedInVehicleSeat(e,-1)~=driver.entity then
        return false,'seat_failed'
    end
    local path = row.route
    local last = path[#path]
    if i>#path and last.stop==false and rolling(path[#path-1] or row,last) then i=#path end
    local first = not car.playing or ms<car.ms
    if first then
        stopDriving(car)
        place(car,pose)
    else
        if car.moving then SetEntityNoCollisionEntity(e,PlayerPedId(),true) end
        if i<=car.leg then
            -- A previous frame may have advanced early into the next corner.
            if not continueLeg(car,path,car.leg,ms) then return true end
            i = car.leg+1
        else
            local prev = path[i-1]
            if prev.ease=='hold' then
                stopDriving(car)
                place(car,pose)
            elseif prev.stop and rolling(prev,path[i]) and ms-prev.t<math.min(400,(path[i].t-prev.t)*.4) then
                -- Ensure an explicit stop between two driving legs is visible.
                stopDriving(car)
                return true
            end
        end
    end
    car.leg,car.exit = i,nil
    local p,q = path[i-1] or row,path[i]
    if not rolling(p,q) then
        stopDriving(car)
        return true
    end
    if not car.moving then
        SetEntityNoCollisionEntity(e,PlayerPedId(),true)
        FreezeEntityPosition(e,false)
        SetEntityCollision(e,true,true,false)
        ActivatePhysics(e)
        SetVehicleOnGroundProperly(e,false,0,false)
        SetVehicleHandbrake(e,false)
        SetVehicleEngineOn(e,true,true,false)
        SetDriverAbility(driver.entity,1.0)
        car.moving = true
    end
    car.speed = cruise(p,q,GetEntityCoords(e,true,false),ms)
    local nextPoint = path[i+1]
    local pass = q.stop==false or (q.stop==nil and (q.speedMode=='manual' or q.speedMode=='full'))
    if pass and (rolling(q,nextPoint) or (not nextPoint and q.stop==false)) then
        local ahead = nextPoint and math.max(10,car.speed*1.25) or math.max(100,car.speed*5)
        local k = ahead/distance(p,q)
        car.exit = {x=q.x,y=q.y,dx=(q.x-p.x)*k,dy=(q.y-p.y)*k,refresh=ahead*.5}
        extend(car,q)
    else
        sendOrder(car,q,q.x,q.y)
    end
    return true
end

-- Absolute transforms for the editor, cuts, aircraft and precise playback.
local function sample(row,ms)
    local p,at = row,0
    for i,q in ipairs(row.route) do
        if ms<q.t then
            if q.ease=='hold' then return p,i end
            local t = math.max(0,(ms-at)/(q.t-at))
            if q.ease=='smooth' then t=t*t*(3-2*t) end
            return {
                x=p.x+(q.x-p.x)*t,y=p.y+(q.y-p.y)*t,z=p.z+(q.z-p.z)*t,
                heading=arc(p.heading,q.heading,t,2*math.pi),
                pitch=arc(p.pitch,q.pitch,t,360),roll=arc(p.roll,q.roll,t,360)
            },i
        end
        p,at = q,q.t
    end
    return p,#row.route+1
end

-- Use the same move blend values as VI:MP's on-foot go-to. A NavMesh path
-- can differ from the editor's straight-line estimate. Place a stand-in once
-- when seeking, then let the game own its stride and braking all the way.
local gait = {walk=1.0,run=2.0,sprint=3.0}

local function stopWalk(entry)
    if not entry.walking then return end
    ClearPedTasks(entry.entity,false,false)
    entry.walking = false
end

local function walk(entry,ms,playing)
    if not owned(entry) then return false,'actor_lost' end
    local row,e = entry.row,entry.entity
    local path,i = row.route,entry.leg
    if not playing then
        stopWalk(entry)
        if entry.mobile then
            FreezeEntityPosition(e,true)
            SetEntityCollision(e,false,false,false)
            entry.mobile = false
        end
        place(entry,sample(row,ms))
        return true
    end
    if entry.mobile then SetEntityNoCollisionEntity(e,PlayerPedId(),true) end
    if not entry.playing or ms<entry.ms then
        stopWalk(entry)
        local pose,index = sample(row,ms)
        if ms>0 or entry.ms then place(entry,pose) end
        i = index
    elseif not path[i] or ms<path[i].t then
        if not entry.retry or ms<entry.retry then return true end
        -- VI:MP skips orders on distant, simplified peds. Retry a stalled
        -- start sparingly, never interrupting navigation or an arrival.
        if entry.walking then
            entry.retry = nil
            if GetEntitySpeed(e)>.1 or distance(GetEntityCoords(e,true,false),path[i])<.75 then return true end
        end
    else
        repeat i=i+1 until not path[i] or ms<path[i].t
    end
    entry.leg,entry.retry = i,nil
    local p,q = path[i-1] or row,path[i]
    if not q or q.ease=='hold' or (distance(p,q)<.05 and math.abs(q.z-p.z)<.05) then
        stopWalk(entry)
        if entry.mobile and SetPedDesiredHeading then SetPedDesiredHeading(e,p.heading or 0) end
        return true
    end
    if not TaskGoToCoordAnyMeans or not ClearPedTasks then return false,'walk_failed' end
    if not entry.mobile then
        local pos = GetEntityCoords(e,true,false)
        RequestCollisionAtCoord(pos.x,pos.y,pos.z)
        if HasCollisionLoadedAroundEntity and not HasCollisionLoadedAroundEntity(e) then
            entry.retry = ms+100
            return true
        end
        SetEntityNoCollisionEntity(e,PlayerPedId(),true)
        SetEntityCollision(e,true,true,false)
        FreezeEntityPosition(e,false)
        entry.mobile = true
    end
    RequestCollisionAtCoord(q.x,q.y,q.z)
    if TaskGoToCoordAnyMeans(e,q.x,q.y,q.z,gait[q.gait] or gait.walk,0,false,0,0.0)==false then
        return false,'walk_failed'
    end
    entry.walking,entry.retry = true,ms+1800
    return true
end

-- Use the same timestamp as camera and vehicle tracks. A retry must not
-- suspend the render loop or delay another actor scheduled for this frame.
local function startDue(task,ms,now)
    local a = task.animation
    local elapsed = ms-(a.startMs or 0)
    if elapsed<0 or (task.retryAt and now<task.retryAt) then return true end
    if a.duration and a.duration>0 then
        -- A preview may begin partway through the scene. The native cannot
        -- seek into a clip, but its scheduled end must still be respected.
        if elapsed>=a.duration then
            task.finished=true
            return true
        end
        task.duration=a.duration-elapsed
    end
    if not owned(task.actor) then return false,'actor_lost' end
    local ok,reason = start(task)
    if ok then
        task.started = now
        return true
    end
    if reason=='the ped is too far away' then
        task.deadline = task.deadline or now+5000
        if now<task.deadline then
            task.retryAt = now+50
            return true
        end
    end
    return false,'animation_failed'
end

local function checkTask(task,now)
    if task.finished then return true end
    local ped,a,dt = task.actor.entity,task.animation,now-task.started
    if task.scenario then
        if IsPedUsingScenarioHash and not IsPedUsingScenarioHash(ped,task.scenario) then return dt<1500 end
        task.finished = true
    elseif IsEntityPlayingAnim then
        local duration = task.duration or a.duration or -1
        if duration>0 and dt>=duration then
            task.finished = true
            return duration<250 or task.playing~=nil
        end
        if IsEntityPlayingAnim(ped,task.dict,task.clip,1) then
            task.playing = now
            task.finished = duration>0 or ((a.flags or 1)&1)==0
        elseif task.playing then
            -- VI:MP currently ignores FiveM flags. Restart a requested loop
            -- only after we have observed a real end, never over a running clip.
            if now-task.playing>=300 then
                if not start(task) then return false end
                task.started,task.playing = now,nil
            end
        elseif dt>=1500 then return false end
    end
    return true
end

function A.update(s,ms,playing)
    if s.closed then return false,'cancelled' end
    if not s.began then return false,'actor_failed' end
    local now = GetGameTimer()
    local inspect = not s.checked or now-s.checked>=100
    if inspect then
        s.checked=now
        for _,entry in ipairs(s.entities) do
            if not owned(entry) then return false,'actor_lost' end
        end
        for _,car in ipairs(s.cars) do
            if not localCar(car.entity) then return false,'actor_lost' end
            -- Inserting the driver sometimes changes the ignition a few frames later.
            if now-s.began<1800 and GetIsVehicleEngineRunning then
                local running = GetIsVehicleEngineRunning(car.entity)
                if (running==true or running==1)~=(car.row.engine==true) then engine(car) end
            end
        end
    end
    -- Release the last walking task before a clip/scenario at the same time.
    for _,entry in ipairs(s.walkers) do
        if entry.ms~=ms or entry.playing~=playing then
            local ok,why = walk(entry,ms,playing)
            if not ok then return false,why end
            entry.ms,entry.playing = ms,playing
        end
    end
    if playing then
        for _,task in ipairs(s.tasks) do
            if not task.finished and not task.started then
                local ok,why = startDue(task,ms,now)
                if not ok then return false,why end
            end
            if inspect and task.started and not checkTask(task,now) then return false,'animation_failed' end
        end
    end
    for _,car in ipairs(s.cars) do
        if car.row.route and #car.row.route>0 and (car.ms~=ms or car.moving or car.playing~=playing) then
            if not owned(car) or not localCar(car.entity) then return false,'actor_lost' end
            local pose,index = sample(car.row,ms)
            if playing and car.ai then
                local ok,why = drive(car,pose,index,ms)
                if not ok then return false,why end
            else
                stopDriving(car)
                place(car,pose)
            end
            car.ms,car.playing = ms,playing
        end
    end
    return true
end

function A.ghost(s,id,pose)
    if s.closed then return false,'cancelled' end
    local entry = s.byId[id]
    if not owned(entry) or entry.car then return false,'actor_lost' end
    if entry.kind=='vehicle' and not localCar(entry.entity) then return false,'actor_lost' end
    if not entry.ghost then
        SetEntityAlpha(entry.entity,140,false)
        if owned(entry.weapon) then SetEntityAlpha(entry.weapon.entity,140,false) end
        entry.ghost = true
    end
    place(entry,pose)
    return true
end
