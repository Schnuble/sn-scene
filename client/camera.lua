-- One local scripted camera for the editor and the timeline. Scene camera angles
-- and FoV are degrees. VI:MP uses radians for camera rotations and entity headings.
SceneCamera = {}
local C = SceneCamera
local rad, deg, sin, cos = math.rad, math.deg, math.sin, math.cos
local function clamp(n, lo, hi) return math.min(hi, math.max(lo, n)) end
local function angle(n) return (n + 180) % 360 - 180 end
local function mix(a, b, t) return a + (b-a)*t end

local function capture()
    local p = (GetFinalRenderedCamCoord or GetGameplayCamCoord)()
    local r = (GetFinalRenderedCamRot or GetGameplayCamRot)(2)
    local fov = (GetFinalRenderedCamFov or GetGameplayCamFov)()
    if fov > .2 and fov < 3.2 then fov = deg(fov) end
    return {x=p.x,y=p.y,z=p.z,pitch=clamp(deg(r.x),-89,89),roll=angle(deg(r.y)),
        yaw=angle(deg(r.z)),fov=clamp(fov,10,110)}
end

function C.current(c)
    if not c then return capture() end
    local v = c.view
    return {x=v.x,y=v.y,z=v.z,pitch=v.pitch,yaw=v.yaw,roll=v.roll or 0,fov=v.fov}
end

function C.close(c)
    if not c or not c.handle then return end
    local h = c.handle
    c.handle = nil
    local exists = DoesCamExist(h)
    local ours = exists and IsCamRendering(h)
    if ours then pcall(RenderScriptCams,false,false,0,true,false,0) end
    if exists then
        pcall(SetCamActive,h,false)
        pcall(DestroyCam,h,false)
    end
    if c.focus and (ours or IsGameplayCamRendering()) then pcall(ClearFocus) end
end

local function render(c)
    -- VI:MP's topCamStep expects a heartbeat even for a still shot.
    RenderScriptCams(true,false,0,true,false,0)
    local v, last, now = c.view, c.focus, GetGameTimer()
    if last then
        local d2 = (v.x-last.x)^2 + (v.y-last.y)^2 + (v.z-last.z)^2
        if d2 < 9 or (d2 < 400 and now >= last.time and now-last.time < 100) then return end
    end
    SetFocusPosAndVel(v.x,v.y,v.z,0.0,0.0,0.0)
    c.focus = {x=v.x,y=v.y,z=v.z,time=now}
end

function C.open()
    if not IsGameplayCamRendering() then return nil,'camera_unavailable' end
    local c = {}
    local ok = pcall(function()
        local v = capture()
        c.view = v
        c.handle = CreateCameraWithParams(0x019286A9,v.x,v.y,v.z,
            rad(v.pitch),rad(v.roll),rad(v.yaw),v.fov,false,2)
        assert(c.handle and c.handle > 0 and DoesCamExist(c.handle))
        SetCamActive(c.handle,true)
        render(c)
    end)
    if ok then return c end
    C.close(c)
    return nil,'camera_unavailable'
end

local function present(c, v)
    local h, old = c.handle, c.view
    if not h or not DoesCamExist(h) then error('camera_lost',0) end
    if old.x~=v.x or old.y~=v.y or old.z~=v.z then SetCamCoord(h,v.x,v.y,v.z,false) end
    if old.pitch~=v.pitch or old.yaw~=v.yaw or old.roll~=v.roll then
        SetCamRot(h,rad(v.pitch),rad(v.roll or 0),rad(v.yaw),2,false)
    end
    if old.fov ~= v.fov then SetCamFov(h,v.fov) end
    c.view = v
    render(c)
end

function C.set(c, view)
    c.flight, c.filters, c.timeline = nil, nil, nil
    present(c,view)
end

local function relative(resolve, id, offset)
    local entity = resolve(id)
    if entity and entity ~= 0 and DoesEntityExist(entity) then
        return GetOffsetFromEntityInWorldCoords(entity,offset.x,offset.y,offset.z), entity
    end
end

local function aimPoint(key,resolve)
    if key.look=='point' then return key.point end
    if key.look=='actor' then return relative(resolve,key.target,key.point) end
end

-- Phase is measured from the key, not from the last rendered frame. Seeking
-- or starting a preview partway through a shot gives the same orbit.
local function phase(key,time)
    return key.orbit.angle+key.orbit.speed*math.max(0,time-key.t)*.001
end

local function orbitPosition(key,time,resolve,nextKey,blend)
    local pivot=aimPoint(key,resolve)
    if not pivot then return key end
    local yaw,r,h=phase(key,time),key.orbit.radius,key.orbit.height
    if nextKey then
        -- Blend consecutive orbits of the same subject in polar coordinates.
        -- A straight chord between opposite angles would cross the subject.
        local other=aimPoint(nextKey,resolve)
        if other then
            pivot={x=mix(pivot.x,other.x,blend),y=mix(pivot.y,other.y,blend),z=mix(pivot.z,other.z,blend)}
            r=mix(r,nextKey.orbit.radius,blend)
            h=mix(h,nextKey.orbit.height,blend)
            yaw=yaw+angle(nextKey.orbit.angle-phase(key,nextKey.t))*blend
        end
    end
    local a=rad(yaw)
    return {x=pivot.x+sin(a)*r,y=pivot.y-cos(a)*r,z=pivot.z+h},pivot
end

local function position(c, key, time, resolve)
    if key.mode == 'fixed' or not key.mode then return key end
    if key.mode == 'orbit' then return orbitPosition(key,time,resolve) end
    local p, entity = relative(resolve,key.actor,key.offset)
    if not p then c.filters[key] = nil return key end
    if key.mode == 'attach' then return p end

    -- Per-key damping makes following frame-rate independent. Seeking, cuts
    -- and re-streamed entities must never inherit motion from an old shot.
    local f = c.filters[key]
    if not f or f.entity ~= entity or time < f.t or time-f.t > 500 then
        f = {x=p.x,y=p.y,z=p.z,entity=entity,t=time}
        c.filters[key] = f
    else
        local a = 1 - math.exp(-(time-f.t)/160)
        f.x,f.y,f.z,f.t = mix(f.x,p.x,a),mix(f.y,p.y,a),mix(f.z,p.z,a),time
    end
    return f
end

local function orientation(view, key, resolve, pivot)
    local p=pivot or aimPoint(key,resolve)
    if p then
        local x,y,z = p.x-view.x,p.y-view.y,p.z-view.z
        local flat = math.sqrt(x*x+y*y)
        if flat > .0001 or math.abs(z) > .0001 then
            return deg(math.atan(z,flat)),flat > .0001 and deg(math.atan(-x,y)) or key.yaw
        end
    end
    return key.pitch,key.yaw
end

function C.update(c, scene, time, resolve)
    if c.timeline ~= scene then c.timeline,c.filters = scene,{} end
    c.flight = nil
    local list = scene.cameras
    local i = 1
    while list[i+1] and list[i+1].t <= time do i=i+1 end
    local a,b = list[i],list[i+1]
    local t = 0
    if b and a.ease ~= 'hold' then
        t = clamp((time-a.t)/(b.t-a.t),0,1)
        if a.ease ~= 'linear' then t=t*t*(3-2*t) end
    else b=a end
    local start,finish,pivot
    if a.mode=='orbit' and b.mode=='orbit' and a.look==b.look and a.target==b.target then
        start,pivot=orbitPosition(a,time,resolve,a~=b and b or nil,t)
        finish=start
    else
        start=position(c,a,time,resolve)
        finish=b==a and start or position(c,b,time,resolve)
    end
    local v = {x=mix(start.x,finish.x,t),y=mix(start.y,finish.y,t),z=mix(start.z,finish.z,t),
        roll=angle((a.roll or 0)+angle((b.roll or 0)-(a.roll or 0))*t),fov=mix(a.fov,b.fov,t)}
    -- Compute bearings from the *moving* camera, never interpolate two stale
    -- end-point bearings when the same subject should remain in the crosshair.
    local pitch,yaw = orientation(v,a,resolve,pivot)
    if a ~= b and not pivot then
        local pitch2,yaw2 = orientation(v,b,resolve)
        pitch,yaw = mix(pitch,pitch2,t),yaw+angle(yaw2-yaw)*t
    end
    -- A deterministic angular shake works on held shots and when scrubbing.
    local strength = mix(a.shake or 0,b.shake or 0,t)
    if strength > 0 then
        local s = time*.001
        pitch = pitch + strength*(.45*sin(35*s)+.21*sin(67*s))
        yaw = yaw + strength*(.35*cos(28*s)+.18*sin(56*s))
        v.roll = v.roll + strength*.23*sin(23*s)
    end
    v.pitch,v.yaw = clamp(pitch,-89,89),angle(yaw)
    present(c,v)
end

local input = SceneInput
local function held(key) return input.down(key) and 1 or 0 end
local duration = input.duration

local function move(v,dt)
    local f = duration(0x57,dt) - duration(0x53,dt)
    local r = duration(0x44,dt) - duration(0x41,dt)
    local u = duration(0x20,dt) - duration(0x11,dt)
    local span = math.max(math.abs(f),math.abs(r),math.abs(u))
    if span == 0 then return end
    local slow = math.min(span,duration(0x12,span))
    local fast = math.min(span-slow,duration(0x10,span))
    local yaw,pitch = rad(v.yaw),rad(v.pitch)
    local x = r*cos(yaw)-f*cos(pitch)*sin(yaw)
    local y = r*sin(yaw)+f*cos(pitch)*cos(yaw)
    local z = u+f*sin(pitch)
    local speed = (12*(span-slow-fast)+2*slow+48*fast)/math.max(span,math.sqrt(x*x+y*y+z*z))
    v.x,v.y,v.z = v.x+x*speed,v.y+y*speed,v.z+z*speed
end

local function delta(a,b)
    if not a or not b then return 0 end
    local d = angle(deg(a-b))
    return math.abs(d)<=60 and d or 0
end

local function aim(f,v,dt)
    local r = GetGameplayCamRot(2)
    local h,p = GetGameplayCamRelativeHeading(),GetGameplayCamRelativePitch()
    local x,y = delta(r.z,f.yaw),delta(r.x,f.pitch)
    if x==0 then x=delta(h,f.heading) end
    if y==0 then y=delta(p,f.tilt) end
    f.yaw,f.pitch,f.heading,f.tilt = r.z,r.x,h,p
    v.yaw = angle(v.yaw+x+(held(0x4A)-held(0x4C))*75*dt)
    v.pitch = clamp(v.pitch+y+(held(0x49)-held(0x4B))*60*dt,-89,89)
    local zoom = math.max(held(0xBD),held(0x6D))-math.max(held(0xBB),held(0x6B))
    v.fov = clamp(v.fov+zoom*dt*35,10,110)
end

local suppressed = {
    'INPUT_MOVE_LR','INPUT_MOVE_UD','INPUT_JUMP','INPUT_SPRINT','INPUT_DUCK',
    'INPUT_ENTER','INPUT_AIM','INPUT_ATTACK','INPUT_ATTACK2','INPUT_MELEE_ATTACK',
    'INPUT_COVER','INPUT_RELOAD','INPUT_SELECT_WEAPON','INPUT_PREV_WEAPON','INPUT_NEXT_WEAPON',
    'INPUT_FRONTEND_PAUSE','INPUT_FRONTEND_PAUSE_ALTERNATE'
}
local function block()
    DisablePlayerFiring(PlayerId(),true)
    for _,action in ipairs(suppressed) do Citizen.InvokeNative(0xF863094301664992,0,action,true) end
end

local function wheel()
    if IsControlJustPressed(0,'INPUT_CURSOR_SCROLL_UP') or IsControlJustPressed(0,'INPUT_PREV_WEAPON') then return 1 end
    if IsControlJustPressed(0,'INPUT_CURSOR_SCROLL_DOWN') or IsControlJustPressed(0,'INPUT_NEXT_WEAPON') then return -1 end
    return 0
end

local function steer(c,dt)
    if input.blocked() then
        c.flight=nil
        render(c)
        return false
    end
    local f = c.flight or {armed=false,offset=0}
    c.flight = f
    local frame = GetFrameCount()
    if f.frame == frame then render(c) return false end
    f.frame = frame
    dt = clamp(dt,0,.1)
    local down,pressed = input.confirm()
    if f.armed and (down or pressed or IsControlJustPressed(0,'INPUT_ATTACK')) then f.confirm=true end
    if not down then f.armed=true end
    local v = C.current(c)
    if not f.confirm then
        aim(f,v,dt)
        move(v,dt)
    end
    local turn = (held(0x52)-held(0x46))*75*dt + wheel()*5
    f.offset = clamp(f.offset+(held(0x21)-held(0x22))*dt,-20,20)
    block()
    present(c,v)
    local done = f.confirm and not down
    if done then f.confirm=false end
    return done or false,turn
end

function C.fly(c,dt)
    local done = steer(c,dt)
    return done
end

-- Use a vector-sized entity pointer for the final output, as required by
-- VI:MP. Ignore the ghost to keep the surface under it reachable.
function C.place(c,pose,ignore,dt)
    local done,turn = steer(c,dt)
    if not turn then return nil,false end
    if not StartExpensiveSynchronousShapeTestLosProbe or not Citizen.PointerValueEntity then
        error('raycast_unavailable',0)
    end
    local f = c.flight
    f.placementYaw = ((f.placementYaw or pose.heading or 0) + rad(turn)) % (2*math.pi)
    local p,r = GetFinalRenderedCamCoord(),GetFinalRenderedCamRot(2)
    local flat = 120*cos(r.x)
    local ped = PlayerPedId()
    local ghost = ignore and ignore~=0 and DoesEntityExist(ignore) and ignore or nil
    local ray = StartExpensiveSynchronousShapeTestLosProbe(p.x,p.y,p.z,
        p.x-sin(r.z)*flat,p.y+cos(r.z)*flat,p.z+120*sin(r.x),-1,ghost or ped,7)
    if not ray or ray==0 then return nil,false end
    local status,hit,point,normal,e = GetShapeTestResult(ray,Citizen.PointerValueInt(),
        Citizen.PointerValueVector(),Citizen.PointerValueVector(),Citizen.PointerValueEntity(),false)
    if status~=2 or not hit or hit==0 or not point or e==ped or (ghost and e==ghost) then return nil,false end
    local d2 = (point.x-p.x)^2+(point.y-p.y)^2+(point.z-p.z)^2
    if not (d2 <= 120.1^2) then return nil,false end
    if ghost and f.modelEntity~=ghost then
        f.height,f.modelEntity = 0,ghost
        if GetModelDimensions then
            local ok,low = pcall(GetModelDimensions,GetEntityModel(ghost),Citizen.PointerValueVector(),Citizen.PointerValueVector())
            if ok and low and low.z and low.z<0 and low.z > -100 then f.height = -low.z end
        end
    end
    local base = ghost and normal and normal.z>.7 and f.height or 0
    return {x=point.x,y=point.y,z=point.z+f.offset+base,heading=f.placementYaw,pitch=pose.pitch or 0,roll=pose.roll or 0},done
end
