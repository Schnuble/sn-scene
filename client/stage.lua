-- Actor loading can yield. A newer draft, a cancelled preview or a closing
-- session retires the whole group, including any in-flight loading coroutine.
SceneStage = {}
local S,A,C=SceneStage,SceneActors,SceneCamera

local function same(a,b)
    if a==b then return true end
    if type(a)~='table' or type(b)~='table' then return false end
    for k,v in pairs(a) do if not same(v,b[k]) then return false end end
    for k in pairs(b) do if a[k]==nil then return false end end
    return true
end

function S.clear(s)
    local g=s.group
    s.group=nil
    if g then A.clear(g.actors) end
end

function S.stage(s,scene,t,view)
    local g=s.group
    if g and s.mode=='edit' and same(scene.actors,g.scene.actors) then
        -- A camera edit or scrub must not respawn the entire cast.
        g.scene,g.offset,g.view=scene,t,view
        return
    end
    S.clear(s)
    g={scene=scene,actors=A.new(),offset=t,view=view,deadline=GetGameTimer()+SceneConfig.LoadTimeout}
    -- The actor loader waits for these dictionaries and releases them on
    -- teardown, including when a seat, model or animation fails to load.
    if s.preload then g.actors.dicts,s.preload.dicts=s.preload.dicts,{} end
    g.playing=s.mode=='preview' or s.mode=='play'
    s.group=g
    g.resolve=function(id) return A.get(g.actors,id) end
    if view and s.mode~='edit' then C.set(s.cam,SceneSchema.view(scene.cameras[1])) end
    CreateThread(function()
        if s.group~=g then return end
        local called,ok,err=pcall(A.load,g.actors,scene,g.playing)
        if s.group~=g then return end
        if not called or not ok then g.error=err or 'actor_failed'
        else g.ready=true end
    end)
end

function S.place(s,scene,id,t)
    local row
    for _,actor in ipairs(scene.actors) do
        if actor.id==id then row=actor break end
    end
    if not row then error('invalid_actor',0) end
    local pose=row
    if row.kind=='player' or row.kind=='ped' then
        if row.vehicle and row.vehicle~='' then error('invalid_actor',0) end
        row.animation=nil
    end
    if row.route then
        for _,p in ipairs(row.route) do if p.t==t then pose=p break end end
        row.route={}
    end
    S.stage(s,scene,t,false)
    s.group.ghost={id=id,pose=pose}
end

-- Returns the current group, or nil while preparing actors. The playback
-- clock starts after seating and preloading. Actions follow that same clock.
function S.draw(s,now)
    local g=s.group
    if not g or not g.ready then
        if g and g.error then error(g.error,0) end
        if g and now>=g.deadline then error('timeout',0) end
        if s.mode~='fly' then C.set(s.cam,C.current(s.cam)) end
        return
    end
    g.start=g.start or now
    local playing=g.playing
    g.t=math.min(g.scene.duration,g.offset+(playing and now-g.start or 0))
    local ok,err=A.update(g.actors,g.t,playing)
    if not ok then error(err,0) end
    if g.view and (playing or s.mode=='edit') then
        C.update(s.cam,g.scene,g.t,g.resolve)
        if not playing then g.view=false end
    elseif s.mode~='place' and s.mode~='fly' then
        C.set(s.cam,C.current(s.cam))
    end
    return g
end

function S.moveGhost(s,g,dt)
    local ghost=g.ghost
    local pose,done=C.place(s.cam,ghost.pose,g.resolve(ghost.id),dt)
    if pose then
        local ok,err=A.ghost(g.actors,ghost.id,pose)
        if not ok then error(err,0) end
        ghost.pose=pose
        if done then return pose end
    end
end
