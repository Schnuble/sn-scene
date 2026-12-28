local cfg,resource=SceneConfig,GetCurrentResourceName()
local editors,runs,last,preloads={}, {}, {}, {}
local ticket,stopping=0,false
local function token()
    ticket=ticket+1
    return ('%s-%s'):format(GetGameTimer(),ticket)
end

local function player(src)
    src=tonumber(src)
    return src and src>0 and math.tointeger(src) and DoesPlayerExist(src) and src or nil
end
local function allowed(src,operation)
    local entry=Config.Permissions[operation]
    return entry and type(entry.permission)=='string' and entry.permission~=''
        and IsPlayerAceAllowed(src,entry.permission)==true
end
local function recent(src,ms)
    local now=GetGameTimer()
    if last[src] and now-last[src]<ms then return true end
    last[src]=now
end
local function notify(src,why)
    TriggerClientEvent('sn-scene:notice',src,why)
end

-- Only trusted server resources can request a preload. The client gets asset
-- names, never the camera track, locations or a permission to start playback.
local function cancelPreload(src,key)
    src=tonumber(src)
    local p=preloads[src]
    if not p or key~=p.key then return false end
    preloads[src]=nil
    if DoesPlayerExist(src) then TriggerClientEvent('sn-scene:cancelPreload',src,p.key) end
    return true
end
local function available(src,id)
    if stopping then return nil,'resource_stop' end
    if not player(src) then return nil,'player_missing' end
    if editors[src] or runs[src] then return nil,'busy' end
    local ok,entry=pcall(SceneStore.get,id)
    if not ok then return nil,'storage' end
    if not entry then return nil,'missing' end
    return entry
end
local function preload(src,id)
    src=tonumber(src)
    local entry,why=available(src,id)
    if not entry then return false,why end
    local p={key=token(),id=id,revision=entry.revision,owner=GetInvokingResource and GetInvokingResource()}
    local models,dicts={},{}
    for _,a in ipairs(entry.scene.actors) do
        if a.model~='' then models[#models+1]=a.model end
        if a.weapon and a.weapon~='' then models[#models+1]=a.weapon end
        if a.animation and a.animation.dict then dicts[#dicts+1]=a.animation.dict end
    end
    preloads[src]=p
    TriggerClientEvent('sn-scene:preload',src,p.key,models,dicts)
    SetTimeout(cfg.PreloadTimeout,function()
        if preloads[src]==p then cancelPreload(src,p.key) end
    end)
    return true,p.key
end

local function closeEditor(src,why)
    local e=editors[src]
    if not e then return end
    editors[src]=nil
    if why and DoesPlayerExist(src) then TriggerClientEvent('sn-scene:close',src,e.key,why) end
end
local function openEditor(src)
    if not allowed(src,'edit') then return notify(src,'forbidden') end
    if editors[src] then return closeEditor(src,'closed') end
    if runs[src] then return notify(src,'busy') end
    local ok,scenes=pcall(SceneStore.list)
    if not ok then return notify(src,'storage') end
    preloads[src]=nil
    local e={key=token(),seen=GetGameTimer()}
    editors[src]=e
    TriggerClientEvent('sn-scene:open',src,e.key,scenes,allowed(src,'delete'))
end

local function process(src,verb,data)
    if type(data)~='table' then return {ok=false,error='invalid'} end
    if verb=='list' then return {ok=true,scenes=SceneStore.list()} end
    if verb=='load' then
        local r=SceneStore.get(data.id)
        if not r then return {ok=false,error='missing'} end
        return {ok=true,scene=r.scene,revision=r.revision}
    end
    if verb=='save' then
        local rev,why=SceneStore.save(data.scene,data.revision)
        if not rev then return {ok=false,error=why} end
        return {ok=true,scenes=SceneStore.list(),revision=rev}
    end
    if verb=='delete' and allowed(src,'delete') then
        local ok,why=SceneStore.delete(data.id,data.revision)
        if not ok then return {ok=false,error=why} end
        return {ok=true,scenes=SceneStore.list()}
    end
    return {ok=false,error='forbidden'}
end

RegisterNetEvent('sn-scene:request',function(key,seq,verb,data)
    local src=player(source)
    local e=editors[src]
    if not e or e.key~=key or type(seq)~='number' or not math.tointeger(seq) then return end
    if not allowed(src,'edit') then return closeEditor(src,'forbidden') end
    e.seen=GetGameTimer()
    local ok,result
    if (verb=='save' or verb=='delete') and e.lastWrite and e.seen-e.lastWrite<300 then
        result={ok=false,error='busy'}
    else
        if verb=='save' or verb=='delete' then e.lastWrite=e.seen end
        ok,result=pcall(process,src,verb,data)
        if not ok then
            SN.Debug.Error('Storage request failed')
            result={ok=false,error='storage'}
        end
    end
    TriggerClientEvent('sn-scene:result',src,key,seq,result)
end)

RegisterNetEvent('sn-scene:exit',function(key)
    local src=tonumber(source)
    if editors[src] and editors[src].key==key then closeEditor(src) end
end)
RegisterNetEvent('sn-scene:editorActive',function(key)
    local src=player(source)
    if editors[src] and editors[src].key==key then
        if not allowed(src,'edit') then return closeEditor(src,'forbidden') end
        editors[src].seen=GetGameTimer()
    end
end)

-- Local events only. The client can report a result for its own outstanding run.
-- A client acknowledgement must never be treated as proof for granting rewards.
local function finish(src,r,reason,requestStop)
    if not r or runs[src]~=r then return false end
    runs[src]=nil
    if requestStop and DoesPlayerExist(src) then TriggerClientEvent('sn-scene:abort',src,r.key,reason) end
    TriggerEvent('sn-scene:finished',src,r.id,reason,r.key)
    return true
end

local function play(src,id,preloadKey,fadeMs)
    src=tonumber(src)
    local entry,why=available(src,id)
    if not entry then
        if preloadKey then cancelPreload(src,preloadKey) end
        return false,why
    end
    local p=preloads[src]
    preloads[src]=nil
    local options={fadeMs=math.max(0,math.min(1500,entry.scene.duration,math.tointeger(fadeMs) or 0))}
    if p and p.key==preloadKey and p.id==id and p.revision==entry.revision then options.preload=p.key end
    local r={id=id,key=token(),duration=entry.scene.duration,skippable=entry.scene.skippable}
    runs[src]=r
    TriggerClientEvent('sn-scene:begin',src,r.key,entry.scene,options)
    SetTimeout(cfg.LoadTimeout+5000,function()
        if runs[src]==r and not r.start then finish(src,r,'timeout',true) end
    end)
    return true,r.key
end

local function stop(src,key)
    src=tonumber(src)
    local r=runs[src]
    if not r or key and r.key~=key then return false end
    return finish(src,r,'stopped',true)
end

local function requestPlay(src,id)
    if not SceneSchema.validId(id) then return notify(src,'invalid') end
    if cfg.PublicScenes[id]~=true and not allowed(src,'play') then return notify(src,'forbidden') end
    local ok,reason=play(src,id)
    if not ok then notify(src,reason) end
end

RegisterCommand(cfg.Command,function(src,args)
    src=player(src)
    if not src or recent(src,250) then return end
    if not args[1] then return openEditor(src) end
    if args[1]=='play' and not args[3] then return requestPlay(src,args[2]) end
    if args[1]=='stop' and not args[2] then
        if editors[src] then return closeEditor(src,'closed') end
        if not runs[src] then return notify(src,'missing') end
        if runs[src].skippable or allowed(src,'play') then stop(src) else notify(src,'forbidden') end
        return
    end
    notify(src,'usage')
end,false)

RegisterNetEvent('sn-scene:requestPlay',function(id)
    local src=player(source)
    if src and not recent(src,250) then requestPlay(src,id) end
end)
RegisterNetEvent('sn-scene:startedAck',function(key)
    local src=player(source)
    local r=runs[src]
    if not r or r.key~=key or r.start then return end
    r.start=GetGameTimer()
    SetTimeout(r.duration+5000,function() finish(src,r,'timeout',true) end)
    TriggerEvent('sn-scene:started',src,r.id,r.key)
end)
local reasons={completed=true,skipped=true,failed=true,busy=true,interrupted=true,timeout=true}
RegisterNetEvent('sn-scene:finishAck',function(key,reason)
    local src=player(source)
    local r=runs[src]
    if not r or r.key~=key or not reasons[reason] then return end
    if reason=='skipped' and not r.skippable then return end
    if reason=='completed' and (not r.start or GetGameTimer()-r.start<r.duration-250) then
        reason='interrupted'
    end
    finish(src,r,reason,false)
end)

exports('PreloadScene',preload)
exports('CancelPreload',cancelPreload)
exports('PlayScene',play)
exports('StopScene',stop)
exports('ListScenes',SceneStore.list)
exports('IsPlaying',function(src) return runs[tonumber(src)]~=nil end)
AddEventHandler('sn-scene:play',play)
AddEventHandler('sn-scene:stop',stop)

AddEventHandler('playerDropped',function()
    local src=tonumber(source)
    if not src then return end
    editors[src],last[src],preloads[src]=nil,nil,nil
    finish(src,runs[src],'disconnected',false)
end)
CreateThread(function()
    while true do
        Wait(10000)
        for src,e in pairs(editors) do
            if not player(src) then editors[src]=nil
            elseif not allowed(src,'edit') then closeEditor(src,'forbidden')
            elseif GetGameTimer()-e.seen>cfg.EditorIdleTimeout then closeEditor(src,'timeout') end
        end
    end
end)
AddEventHandler('onResourceStop',function(name)
    for src,p in pairs(preloads) do
        if name==resource or name==p.owner then cancelPreload(src,p.key) end
    end
    if name~=resource then return end
    stopping=true
    for src in pairs(editors) do closeEditor(src,'closed') end
    for src,r in pairs(runs) do finish(src,r,'resource_stop',true) end
end)
