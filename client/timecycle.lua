-- One local modifier slot. Only a running shot starts a timed GTA blend.
-- Manual seeks, fades and intensity changes are sampled from the stage clock.
SceneTimecycle = {}
local TC=SceneTimecycle

local function resolve(name)
    if name=='' then return end
    if name:match('^0[xX]') or name:match('^%-?%d+$') then return tonumber(name) & 0xFFFFFFFF end
    local ok,hash=pcall(GetHashKey,name)
    if ok and math.tointeger(hash) and hash~=0 then return hash & 0xFFFFFFFF end
end

local function warn(state,reason,hash,code)
    local key=hash or reason
    if state.warned[key] then return end
    state.warned[key]=true
    state.notice=code or 'timecycle_unavailable'
    SN.Debug.Warn('Timecycle: '..reason,hash and {hash=hash} or nil)
end

local function release(state)
    if not state.index then return end
    local ok,current=pcall(GetTimecycleModifierIndex)
    if ok and (current==state.index or state.mix and current==state.mix.index) then
        pcall(ClearTimecycleModifier)
    end
    state.hash,state.index,state.strength,state.mix=nil,nil,nil,nil
end

function TC.clear(env)
    if env.timecycle then release(env.timecycle) end
    env.timecycle=nil
end

function TC.configure(env,scene)
    local track=scene.timecycle
    if not track or not track.enabled then return TC.clear(env) end
    local state=env.timecycle or {warned={}}
    env.timecycle=state
    if state.mix then release(state) end
    if not (SetTimecycleModifier and SetTimecycleModifierStrength and ClearTimecycleModifier
        and GetTimecycleModifierIndex) then
        warn(state,'client lacks modifier support')
        state.keys=nil
        return
    end
    local keys={}
    for i,k in ipairs(track.keys) do
        local hash=resolve(k.modifier)
        if not hash and k.modifier~='' then warn(state,'cannot resolve modifier name',nil,'timecycle_unknown') end
        local nextKey=track.keys[i+1]
        local span=(nextKey and nextKey.t or scene.duration)-k.t
        local fade=not nextKey and hash and track.fadeOutMs or 0
        -- Adjacent keys never overlap. Shorten both ends proportionally if
        -- the final interval cannot fit the requested pair of fades.
        local scale=span/math.max(span,k.blendMs+fade)
        keys[i]={t=k.t,hash=hash,strength=hash and k.strength or 0,blend=k.blendMs*scale,fade=fade*scale}
    end
    state.keys,state.duration,state.at=keys,scene.duration,nil
end

local function smooth(x)
    return x*x*(3-2*x)
end

local function sample(state,t)
    local keys=state.keys
    local i=#keys
    while i>0 and t<keys[i].t do i=i-1 end
    if i==0 or t>=state.duration then return end
    local a,b=keys[i-1],keys[i]
    local elapsed=t-b.t
    if elapsed<b.blend then
        local f=elapsed/b.blend
        if not a or a.strength==0 then return b.hash,b.strength*smooth(f) end
        if b.strength==0 then return a.hash,a.strength*(1-smooth(f)) end
        if a.hash==b.hash then return b.hash,a.strength+(b.strength-a.strength)*smooth(f) end
        -- GTA cannot seek inside its timed mix. Use the neutral midpoint for
        -- still frames, late entry and clients without the transition native.
        if f<.5 then return a.hash,a.strength*(1-smooth(2*f)),a,b end
        return b.hash,b.strength*smooth(2*f-1),a,b
    end
    local remaining=state.duration-t
    if remaining<b.fade then return b.hash,b.strength*smooth(remaining/b.fade) end
    return b.hash,b.strength
end

local function apply(state,hash,strength)
    if not hash or strength<=0 then return release(state) end
    if state.warned[hash] then return release(state) end
    local index=GetTimecycleModifierIndex()
    if index~=state.index and index>=0 then
        -- The index identifies the current slot, not a hash we could restore.
        -- Leave another resource's effect intact, including during cleanup.
        state.hash,state.index,state.strength=nil,nil,nil
        return warn(state,'modifier slot already in use',nil,'timecycle_busy')
    end
    if state.hash~=hash or index~=state.index then
        release(state)
        SetTimecycleModifier(hash)
        index=GetTimecycleModifierIndex()
        if index<0 then return warn(state,'modifier unavailable',hash,'timecycle_unknown') end
        state.hash,state.index=hash,index
    elseif strength==state.strength then
        return
    end
    SetTimecycleModifierStrength(strength)
    state.strength=strength
end

-- The native reports the source index right up to the final frame. Resolve
-- both slots in the same script tick, before rendering, so aborting on that
-- boundary cannot clear an unrelated resource's modifier.
local function beginMix(state,a,b,t)
    if not SetTransitionTimecycleModifier or state.warned[b.hash] or state.hash~=a.hash
        or GetTimecycleModifierIndex()~=state.index then return end
    SetTimecycleModifier(b.hash)
    local target=GetTimecycleModifierIndex()
    SetTimecycleModifier(a.hash)
    SetTimecycleModifierStrength(a.strength)
    if target<0 or target==state.index then return end
    -- GTA advances the target weight at the *initial* strength per second
    -- divided by the native duration, and finishes at the current strength.
    -- Compensate for a moving strength (e.g. 100% -> 40% would finish early).
    local seconds=(b.t+b.blend-t)/1000*a.strength/b.strength
    if seconds<.001 or seconds>18000 then return end
    local ok,result=pcall(SetTransitionTimecycleModifier,b.hash,seconds)
    if ok and result~=false then
        state.mix={index=target,from=a,to=b,start=t}
    end
end

local function advanceMix(state,t,playing)
    local mix=state.mix
    local b=mix.to
    if not playing or t<state.at then
        release(state)
    else
        local index=GetTimecycleModifierIndex()
        if index==mix.index then
            -- GTA can finish slightly early. The target now owns the slot.
            state.index,state.hash,state.mix=mix.index,b.hash,nil
            SetTimecycleModifierStrength(b.strength)
            state.strength=b.strength
            if t<b.t+b.blend then state.settled=b end
        elseif index==state.index and t<b.t+b.blend then
            local f=(t-mix.start)/(b.t+b.blend-mix.start)
            -- When rising, keep the total above the advancing target weight
            -- until the end, even if game frames outpace the script tick.
            if b.strength>mix.from.strength then f=f*(2-f) end
            local level=mix.from.strength+(b.strength-mix.from.strength)*f
            if level~=state.strength then SetTimecycleModifierStrength(level) end
            state.strength,state.at=level,t
            return true
        else
            -- The game dropped the effect, another resource took the slot,
            -- or playback has already reached the next key.
            release(state)
        end
    end
    state.at=nil
end

local function update(state,t,now,playing)
    if not state.keys then return end
    local previous=state.at
    if state.mix and advanceMix(state,t,playing) then return end
    -- A streaming reset can release the slot while a key is held. Check it
    -- occasionally from the existing stage tick, including in paused freecam.
    local check=state.wanted and now and (not state.nextCheck or now>=state.nextCheck)
    if state.at==t and not check then return end
    local hash,strength,a,b=sample(state,t)
    if b and playing and previous and previous<=b.t and t>previous then
        beginMix(state,a,b,t)
        if state.mix then state.at=t return end
    end
    if b and b==state.settled and playing then hash,strength=b.hash,b.strength
    else state.settled=nil end
    if not strength or strength<=0 then hash,strength=nil,nil end
    local changed=state.at==nil or state.wanted~=hash or state.level~=strength
    state.at=t
    if not changed and not check then return end
    state.wanted,state.level=hash,strength
    state.nextCheck=now and now+750
    apply(state,hash,strength)
end

function TC.update(state,t,now,playing)
    if not pcall(update,state,t,now,playing) then
        release(state)
        state.keys=nil
        warn(state,'native call failed')
    end
end
