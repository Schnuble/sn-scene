local cfg,C,S,E,P=SceneConfig,SceneCamera,SceneStage,SceneEnvironment,ScenePreload
local resource=GetCurrentResourceName()
local active,uiReady
local serial,hintId=0,0

local function message(action,data)
    SendNUIMessage({action=action,data=data or {}})
end

-- Only files from this resource's music directory can be selected. A scene
-- contains a stable ID, never a URL, upload or relative file path.
local formats={ogg=true,mp3=true,wav=true}
local function track(id)
    if not SceneSchema.validId(id) or type(cfg.Music)~='table' then return end
    local row=cfg.Music[id]
    if type(row)~='table' then return end
    local file,label=row.file,row.label
    if type(file)~='string' or #file>128 or file:find('..',1,true)
        or not formats[file:match('^[A-Za-z0-9_][A-Za-z0-9 _.-]*%.([a-z0-9]+)$')] then return end
    if type(label)~='string' or #label>100 or not utf8.len(label)
        or label:find('%c') or not label:find('%S') then label=id end
    return {id=id,label=label,file=file}
end
local function tracks()
    local out={}
    if type(cfg.Music)=='table' then
        for id in pairs(cfg.Music) do
            local item=track(id)
            if item then out[#out+1]=item end
        end
        table.sort(out,function(a,b)
            if a.label==b.label then return a.id<b.id end
            return a.label<b.label
        end)
    end
    return out
end

-- VI:MP exposes individual resource files, not a directory listing. The list
-- is only a convenience. Saved cues reference their own local filenames.
local function logoFiles()
    local files,seen={},{}
    if type(cfg.Logos)=='table' then
        for _,file in ipairs(cfg.Logos) do
            if SceneSchema.validLogoFile(file) and not seen[file] then
                files[#files+1],seen[file]=file,true
            end
        end
    end
    return files
end

local function stopAudio(s)
    local id=s.audio
    s.audio=nil
    if id then pcall(function() exports['sn-audio']:Stop(id) end) end
end

-- The first drawn frame starts all cues, even when previewing from a cut.
-- Send the whole track once and only a clock correction every second.
local function media(s,g,ready)
    if not g or not g.playing or not g.t or g.t>=g.scene.duration then return end
    if not s.mediaNext or ready then
        local scene=g.scene
        if not scene.titles and not scene.logos and not scene.music then return end
        local item=scene.music and track(scene.music.track)
        if not s.mediaNext and item and scene.music.volume>0 and g.t<scene.music.endMs
            and GetResourceState('sn-audio')=='started' then
            local ok,id=pcall(function()
                return exports['sn-audio']:PlayTimed('music/'..item.file,scene.music,g.t)
            end)
            if ok and type(id)=='string' then s.audio=id end
        end
        -- Without the optional mixer the same player runs inside the editor.
        local payload={t=g.t,titles=scene.titles,logos=scene.logos}
        if not s.audio then
            payload.music=scene.music
            payload.file=item and item.file
        end
        message('media',payload)
    elseif g.t>=s.mediaNext then
        if s.audio then
            local ok,synced=pcall(function() return exports['sn-audio']:Sync(s.audio,g.t) end)
            if not ok or not synced then
                stopAudio(s)
                return media(s,g,true)
            end
        end
        message('mediaSync',{t=g.t})
    else return end
    s.mediaNext=g.t+1000
end
local function stopMedia(s)
    stopAudio(s)
    if not s.mediaNext then return end
    s.mediaNext=nil
    message('mediaStop')
end

AddEventHandler('sn-audio:ended',function(id,reason,owner,detail)
    local s=active
    if owner~=resource or not s or not s.audio or s.audio~=id then return end
    s.audio=nil
    if reason=='error' then
        message('mediaError',{code=detail or 'music_error'})
    elseif reason=='resource_stopped' then
        media(s,s.group,true)
    end
end)

local function hint(key)
    hintId=hintId+1
    message('hint',{text=key and SceneText[key] or ''})
end
local function notice(why)
    SN.Debug.Error(('%s'):format(SceneText[why] or why))
    if active then
        if active.mode=='edit' then message('error',{error=why}) end
        return
    end
    hint(SceneText[why] and why or 'failed')
    local id=hintId
    SetTimeout(4000,function() if hintId==id then hint() end end)
end
local function capture(s)
    local p=GetEntityCoords(s.ped,true,false)
    return {ok=true,point={x=p.x,y=p.y,z=p.z,heading=GetEntityHeading(s.ped)},camera=C.current(s.cam)}
end
local function focus(s,on)
    if s.focus==on then return end
    SetNuiFocus(on,on)
    s.focus=on
    if on and SetNuiFocusKeepInput then SetNuiFocusKeepInput(false) end
end
local function loading(s,visible)
    if not cfg.LoadingMask or s.editor or s.mask==visible then return end
    s.mask=visible
    message('loading',{visible=visible,locale=cfg.Locale})
end
local function hud(show)
    exports[cfg.HudResource]:ToggleHud(show)
end

local function applyLook(s,scene,t)
    E.apply(s,scene,t)
    -- Only touch the scripted camera owned by this session.
    local blur=scene.effects and scene.effects.motionBlur
    if blur~=s.blur then
        if SetCamMotionBlurStrength then
            pcall(SetCamMotionBlurStrength,s.cam.handle,(blur or 0)*.01)
        end
        s.blur=blur
    end
end

local function lastCamera(s)
    if s.started and s.cam then
        local ok,pose=pcall(C.current,s.cam)
        if ok then return pose end
    end
end

-- Detach first. Late RPC replies, model requests and timeouts cannot affect a new session.
local function close(s,reason,fromServer)
    if active~=s then return end
    active=nil
    local pose=lastCamera(s)
    P.release(s.preload)
    stopMedia(s)
    SceneInput.enable(false)
    if s.focus then pcall(focus,s,false) end
    pcall(E.clear,s)
    if not s.editor and s.scene.effects then message('effects') end
    if s.editor then
        message('close')
        for _,cb in pairs(s.pending) do pcall(cb,{ok=false,error='closed'}) end
        s.pending={}
    end
    hint()
    pcall(S.clear,s)
    pcall(C.close,s.cam)
    if s.ped and DoesEntityExist(s.ped) and GetEntityModel(s.ped)==s.model then
        if s.hidden then pcall(SetEntityVisible,s.ped,true) end
        if s.froze then pcall(FreezeEntityPosition,s.ped,false) end
    end
    if s.hud then pcall(hud,true) end
    loading(s,false)
    if s.editor then
        if not fromServer then TriggerServerEvent('sn-scene:exit',s.key) end
    else
        if not fromServer then TriggerServerEvent('sn-scene:finishAck',s.key,reason) end
        TriggerEvent('sn-scene:finished',s.id,reason,s.key,pose)
    end
end

-- Give the caller a short window to cover the outgoing camera. The timeline
-- continues to the last frame on completion. A skip holds the current shot.
local function ending(s,reason)
    if s.ending or not s.started or s.fadeMs==0 then return end
    s.ending,s.fadeEnd=reason,GetGameTimer()+s.fadeMs
    TriggerEvent('sn-scene:ending',s.id,reason,s.key,lastCamera(s))
end
local function skipRun(s)
    if s.ending then return end
    ending(s,'skipped')
    if not s.ending then return close(s,'skipped') end
    s.hold=true
    stopMedia(s)
end

local function resume(s,cancelled,pose,err)
    stopMedia(s)
    SceneInput.enable(false)
    local mode=s.mode
    if mode~='fly' or err then S.clear(s) end
    C.set(s.cam,(cancelled or mode=='preview') and s.back or C.current(s.cam))
    s.mode,s.back='edit',nil
    focus(s,true)
    hint()
    local data=capture(s)
    data.cancelled,data.pose,data.error=cancelled,pose,err
    message('resume',data)
end

local function usable(ped)
    return ped and ped~=0 and DoesEntityExist(ped) and not IsEntityDead(ped) and GetVehiclePedIsIn(ped,false)==0
end
local function acquire(s)
    local ped=PlayerPedId()
    if not usable(ped) or IsNuiFocused() or not IsGameplayCamRendering() or (s.editor and not uiReady) then
        if GetGameTimer()>=s.waitUntil then
            close(s,'busy')
            notice('busy')
        end
        return
    end
    loading(s,true)
    s.cam=assert(C.open())
    s.ped,s.model=ped,GetEntityModel(ped)
    s.froze,s.hidden=not IsEntityFrozen(ped),IsEntityVisible(ped)
    if s.froze then FreezeEntityPosition(ped,true) end
    if s.hidden then SetEntityVisible(ped,false) end
    local hasHud=cfg.HudResource and GetResourceState and GetResourceState(cfg.HudResource)=='started'
    if cfg.HideHud and hasHud then s.hud=pcall(hud,false) end
    hint()
    if s.editor then
        local data=capture(s)
        data.scenes,data.canDelete,data.locale=s.list,s.canDelete,cfg.Locale
        data.tracks=tracks()
        data.logoFiles=logoFiles()
        if hasHud then pcall(function() data.accent=exports[cfg.HudResource]:GetTheme() end) end
        s.mode='edit'
        focus(s,true)
        message('open',data)
    else
        s.mode='play'
        SceneInput.enable(true)
        applyLook(s,s.scene)
        if s.scene.effects then message('effects',s.scene.effects) end
        S.stage(s,s.scene,0,true)
    end
end

local blocked={'INPUT_FRONTEND_PAUSE','INPUT_FRONTEND_PAUSE_ALTERNATE',
    'INPUT_ATTACK','INPUT_AIM','INPUT_JUMP','INPUT_MELEE_ATTACK','INPUT_SELECT_WEAPON'}
local function suppress(mode)
    DisablePlayerFiring(PlayerId(),true)
    Citizen.InvokeNative(0xF863094301664992,0,'INPUT_ENTER',true)
    if mode=='edit' or mode=='fly' or mode=='place' then return end
    for _,control in ipairs(blocked) do
        Citizen.InvokeNative(0xF863094301664992,0,control,true)
    end
end
local function tick(s)
    if not s.cam then return acquire(s) end
    if s.ped~=PlayerPedId() or not usable(s.ped) or GetEntityModel(s.ped)~=s.model then
        return close(s,'interrupted')
    end
    local now=GetGameTimer()
    local dt=(now-s.last)*.001
    s.last=now
    suppress(s.mode)
    if s.hold then
        if now>=s.fadeEnd then return close(s,s.ending) end
        return C.set(s.cam,C.current(s.cam))
    end
    if s.mode~='edit' then
        local esc=SceneInput.escape()
        if not esc then s.armed=true end
        if esc and s.armed then
            if s.editor then return resume(s,true) end
            if s.scene.skippable and not s.ending then return skipRun(s) end
        end
    end
    local g=S.draw(s,now)
    -- Editing, placement and free flight keep the timestamp sent by the UI.
    -- Only a ready, running cast advances time, weather and media together.
    E.update(s,now,g and g.playing and g.t or nil)
    local tc=s.environment and s.environment.timecycle
    if s.mode=='edit' and tc and tc.notice then
        message('error',{error=tc.notice})
        tc.notice=nil
    end
    if g and g.playing then media(s,g) end
    if s.mode=='fly' then
        if C.fly(s.cam,dt) then resume(s,false) end
    elseif s.mode=='place' and g then
        local pose=S.moveGhost(s,g,dt)
        if pose then resume(s,false,pose) end
    elseif g and s.mode=='preview' then
        if g.t>=g.scene.duration then resume(s,false) end
    elseif g and s.mode=='play' then
        if not s.started then
            s.started=true
            P.release(s.preload)
            s.preload=nil
            loading(s,false)
            if s.scene.skippable then
                hint('skip')
                SetTimeout(2500,function() if active==s then hint() end end)
            end
            TriggerServerEvent('sn-scene:startedAck',s.key)
            TriggerEvent('sn-scene:started',s.id,s.key)
        end
        if g.t>=g.scene.duration-s.fadeMs then ending(s,'completed') end
        if g.t>=g.scene.duration then
            if s.fadeEnd and now<s.fadeEnd then s.hold=true
            else close(s,'completed') end
        end
    end
end

local function launch(s)
    active=s
    s.mask=false
    s.mode,s.pending='wait',{}
    s.last=GetGameTimer()
    s.waitUntil=s.last+3000
    CreateThread(function()
        while active==s do
            local ok,err=pcall(tick,s)
            if not ok and active==s then
                SN.Debug.Error(tostring(err))
                if s.editor and s.mode~='wait' and err~='camera_lost' and (s.group or s.mode=='fly') then
                    if s.mode=='edit' then
                        S.clear(s)
                        message('error',{error=tostring(err)})
                    elseif not pcall(resume,s,true,nil,tostring(err)) then close(s,'failed') end
                else
                    close(s,err=='timeout' and 'timeout' or 'failed')
                    notice('failed')
                end
            end
            Wait(0)
        end
    end)
end

-- Only the server can initiate a saved scene or open an editing session.
local function fromServer(name,fn)
    RegisterNetEvent('sn-scene:'..name,function(...)
        if tonumber(source)==65535 then return fn(...) end
    end)
end
fromServer('notice',notice)
fromServer('preload',function(key,models,dicts)
    if not active then P.start(key,models,dicts) end
end)
fromServer('cancelPreload',P.cancel)
fromServer('open',function(key,list,canDelete)
    if active then return TriggerServerEvent('sn-scene:exit',key) end
    P.cancel()
    launch({key=key,list=list,canDelete=canDelete,editor=true})
end)
fromServer('close',function(key,why)
    if not active or not active.editor or active.key~=key then return end
    close(active,'closed',true)
    if why~='closed' then notice(why) end
end)
fromServer('result',function(key,seq,result)
    local s=active
    if not s or not s.editor or s.key~=key then return end
    local cb=s.pending[seq]
    if cb then s.pending[seq]=nil cb(result) end
end)
fromServer('begin',function(key,raw,options)
    if active and active.key==key then return end
    local scene=SceneSchema.validate(raw)
    if active or not scene then
        P.cancel()
        local why=active and 'busy' or 'failed'
        TriggerServerEvent('sn-scene:finishAck',key,why)
        TriggerEvent('sn-scene:finished',raw and raw.id,why,key)
        return
    end
    options=options or {}
    launch({key=key,id=scene.id,scene=scene,preload=P.take(options.preload),fadeMs=options.fadeMs or 0})
end)
fromServer('abort',function(key,reason)
    if active and not active.editor and active.key==key then close(active,reason,true) end
end)

local function request(id)
    if active then return false,'busy' end
    if not SceneSchema.validId(id) then return false,'invalid' end
    TriggerServerEvent('sn-scene:requestPlay',id)
    return true
end
local function skip(key)
    local s=active
    if not s or s.editor or s.ending or key and s.key~=key or not s.scene.skippable then return false end
    skipRun(s)
    return true
end
exports('PlayScene',request)
exports('StopScene',skip)
exports('IsPlaying',function() return active~=nil and not active.editor end)
exports('IsEditing',function() return active~=nil and active.editor==true end)
AddEventHandler('sn-scene:play',request)
AddEventHandler('sn-scene:stop',skip)

local function reject(cb,why)
    cb({ok=false,error=why})
end
RegisterNUICallback('ready',function(_,cb)
    uiReady=true
    if active then media(active,active.group,true) end
    if active and active.mode=='play' then
        if active.scene.effects then message('effects',active.scene.effects) end
        if active.mask then message('loading',{visible=true,locale=cfg.Locale}) end
    end
    cb({ok=true})
end)
RegisterNUICallback('close',function(_,cb)
    if active and active.mode=='edit' then close(active,'closed') end
    cb({ok=true})
end)
for _,verb in ipairs({'list','load','save','delete'}) do
    RegisterNUICallback(verb,function(data,cb)
        local s=active
        if not s or s.mode~='edit' then return reject(cb,'closed') end
        if verb=='save' then
            local scene,err=SceneSchema.validate(data.scene)
            if not scene then return reject(cb,err) end
            if #json.encode(scene)>SceneSchema.maxBytes then return reject(cb,'too_large') end
            data.scene=scene
        end
        serial=serial+1
        local seq=serial
        s.pending[seq]=cb
        SetTimeout(9000,function()
            if s.pending[seq] then s.pending[seq]=nil reject(cb,'timeout') end
        end)
        TriggerServerEvent('sn-scene:request',s.key,seq,verb,data)
    end)
end

local function edit(s,verb,data)
    local now=GetGameTimer()
    if not s.lastEdit or now-s.lastEdit>10000 then
        s.lastEdit=now
        TriggerServerEvent('sn-scene:editorActive',s.key)
    end
    if verb=='capture' then return capture(s) end
    local scene,t
    if verb=='fly' then
        -- Freecam can interrupt a debounced edit, even in an incomplete draft.
        local cursor=math.max(0,math.min(tonumber(data.t) or 0,180000))
        applyLook(s,SceneSchema.look(data),cursor)
    else
        local err
        scene,err=SceneSchema.validate(data.scene)
        if not scene then error(err,0) end
        t=math.floor(math.max(0,math.min(tonumber(data.t) or 0,scene.duration)))
        applyLook(s,scene,t)
    end
    if verb=='stage' then
        S.stage(s,scene,t,data.view==true)
    else
        local back=C.current(s.cam)
        C.set(s.cam,verb=='fly' and data.camera and SceneSchema.view(data.camera) or back)
        s.mode,s.back,s.armed=verb,back,false
        if verb=='preview' then S.stage(s,scene,t,true)
        elseif verb=='place' then S.place(s,scene,data.id,t) end
        focus(s,false)
        SceneInput.enable(true)
        hint(verb)
    end
    return {ok=true}
end
for _,verb in ipairs({'capture','stage','fly','place','preview'}) do
    RegisterNUICallback(verb,function(data,cb)
        local s=active
        if not s or s.mode~='edit' then return reject(cb,'busy') end
        local ok,result=pcall(edit,s,verb,data)
        if ok then return cb(result) end
        if s.mode~='edit' then
            s.mode='edit'
            SceneInput.enable(false)
            S.clear(s)
            focus(s,true)
            hint()
        end
        reject(cb,tostring(result))
    end)
end

AddEventHandler('onClientResourceStop',function(name)
    if name~=resource then return end
    P.cancel()
    if active then close(active,'resource_stop',true) end
end)
