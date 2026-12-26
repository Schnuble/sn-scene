-- Overrides belong to the editor/playback session, not a particular camera
-- or cast. Seeking and reloading actors must not overwrite the original values.
SceneEnvironment = {}
local E = SceneEnvironment

local function validTime(t)
    local function part(n,max)
        return type(n)=='number' and math.tointeger(n) and n>=0 and n<=max
    end
    return type(t)=='table' and part(t.hour,23) and part(t.minute,59) and part(t.second,59)
end

local function readClock()
    return {hour=GetClockHours(),minute=GetClockMinutes(),second=GetClockSeconds()}
end

local function weatherKey(name)
    if type(name)~='string' or name=='' or not GetHashKey then return end
    local ok,key=pcall(GetHashKey,name)
    if ok and type(key)=='number' and key~=0 then return key end
end

local function seconds(time)
    return (time.hour*60+time.minute)*60
end

local function weatherValue(point)
    return weatherKey(point.weather)
end

-- Compile the two independent tracks once per edit, including the original
-- fixed look at t=0. Never put derived values in the stored scene.
local function track(initial,keys,read)
    local points={{t=0,value=initial}}
    for _,key in ipairs(keys or {}) do
        local value=read(key)
        if value then
            points[#points+1]={t=key.t,value=value,ease=key.ease,direction=key.direction}
        end
    end
    return points
end

-- Easing applies to the movement *to* the next key. Sampling the stage clock
-- rather than accumulating frame times also handles backwards seeks.
local function sample(points,t)
    local i=#points
    while i>1 and points[i].t>t do i=i-1 end
    local a,b=points[i],points[i+1]
    if not b or b.ease=='hold' or a.value==b.value or t<=a.t then return a.value end
    local f=(t-a.t)/(b.t-a.t)
    if b.ease=='smooth' then f=f*f*(3-2*f) end
    return a.value,b.value,f,b.direction
end

local function applyTime(points,t)
    local from,to,f,direction=sample(points,t)
    local value=from
    if to then
        local delta=(to-from)%86400
        if direction=='backward' or (direction=='shortest' and delta>43200) then delta=delta-86400 end
        value=math.floor(from+delta*f+.5)%86400
    end
    local h,m,sec=value//3600,(value//60)%60,value%60
    if GetClockHours()~=h or GetClockMinutes()~=m or GetClockSeconds()~=sec then
        SetClockTime(h,m,sec,false)
    end
end

local function applyWeather(env,t)
    local from,to,f=sample(env.weather,t)
    if to and SetCurrWeatherState and not env.blendFailed then
        if not env.blending and ClearWeatherTypePersist then ClearWeatherTypePersist() end
        -- Like VI:MP worldsync, set the exact share each frame. This does
        -- not start a timed transition, so a paused editor stays at that mix.
        local ok,result=pcall(SetCurrWeatherState,from,to,f,true)
        if ok and result~=false then
            env.appliedWeather,env.blending=true,true
            return
        end
        -- On clients without blending, cut at each key instead.
        env.blendFailed,env.blending=true,true
    end
    if env.blending or GetPrevWeatherTypeHashName()~=from
        or (GetNextWeatherTypeHashName and GetNextWeatherTypeHashName()~=from) then
        env.appliedWeather,env.blending=true,nil
        SetWeatherType(from,true,ClearWeatherTypePersist~=nil,false,0.0,false,false)
    end
end

-- Only consult the optional provider on release. It may have advanced,
-- changed region or stopped since the first shot.
local function world(method)
    local ok,result=pcall(function()
        if not GetResourceState or GetResourceState('sn-world')~='started' then return end
        local api=exports['sn-world']
        return api[method](api)
    end)
    if ok and type(result)=='table' then return result end
end

local function releaseTime(env)
    if not env.clock then return end
    local t=world('GetTime')
    if not validTime(t) then t=env.clock end
    env.clock,env.time=nil,nil
    pcall(SetClockTime,t.hour,t.minute,t.second,false)
end

local function releaseWeather(env)
    if not env.previous then return end
    local previous=env.previous
    env.previous,env.weather,env.blending=nil,nil,nil
    if not env.appliedWeather then return end
    env.appliedWeather=nil
    local sample=world('GetWeather')
    local key=sample and weatherKey(sample.type)
    if ClearWeatherTypePersist then pcall(ClearWeatherTypePersist) end
    pcall(SetWeatherType,key or previous,true,key~=nil,false,0.0,false,false)
end

-- The world resource is allowed to keep running. Correct drift in the same
-- frame without pausing the game clock or changing its rate.
function E.update(s,now,t)
    local env=s.environment
    if not env then return end
    t=t or env.at or 0
    if now and env.checked==now and env.at==t then return end
    env.checked,env.at=now,t
    if env.time then applyTime(env.time,t) end
    if env.weather then applyWeather(env,t) end
    if env.timecycle then
        SceneTimecycle.update(env.timecycle,t,now,s.mode=='play' or s.mode=='preview')
    end
end

function E.apply(s,scene,t)
    local env=s.environment or {}
    if scene.time then
        if not env.clock and SetClockTime then
            local ok,t=pcall(readClock)
            if ok and validTime(t) then env.clock=t end
        end
        if env.clock then env.time=track(seconds(scene.time),scene.timeKeys,seconds) end
    else
        releaseTime(env)
    end
    local w=weatherKey(scene.weather)
    if w then
        if not env.previous and SetWeatherType and GetPrevWeatherTypeHashName then
            local ok,previous=pcall(GetPrevWeatherTypeHashName)
            if ok and type(previous)=='number' and previous~=0 then env.previous=previous end
        end
        if env.previous then env.weather=track(w,scene.weatherKeys,weatherValue) end
    else
        releaseWeather(env)
    end
    if scene.timecycle or env.timecycle then SceneTimecycle.configure(env,scene) end
    if env.time or env.weather or env.timecycle then
        s.environment=env
        E.update(s,nil,t or 0)
    else
        s.environment=nil
    end
end

function E.clear(s)
    local env=s.environment
    s.environment=nil
    if not env then return end
    if env.timecycle then SceneTimecycle.clear(env) end
    releaseTime(env)
    releaseWeather(env)
end
