-- One optional preload per client. No entities, world streaming focus, camera
-- or player model are acquired here. The real cast is built at playback time.
ScenePreload={}
local P,pending=ScenePreload,nil

local function model(p,name)
    if not RequestModel or not SetModelAsNoLongerNeeded then return end
    local key=math.tointeger(tonumber(name) or GetModelKey(name))
    if not key or key==0 or p.models[key] or (HasModelLoaded and HasModelLoaded(key)) then return end
    if RequestModel(key,false)~=false then p.models[key]=true end
end

local function animation(p,name)
    if not RequestAnimDict or not RemoveAnimDict then return end
    local key=math.tointeger(tonumber(name) or GetHashKey(name))
    if not key or key==0 or key< -2147483648 or key>4294967295 or p.dicts[key] then return end
    if DoesAnimDictExist and not DoesAnimDictExist(key) then return end
    if RequestAnimDict(key)~=false then p.dicts[key]=true end
end

function P.release(p)
    if not p then return end
    for key in pairs(p.models) do pcall(SetModelAsNoLongerNeeded,key) end
    for key in pairs(p.dicts) do pcall(RemoveAnimDict,key) end
    p.models,p.dicts={},{}
end

function P.cancel(key)
    if not pending or (key and pending.key~=key) then return end
    P.release(pending)
    pending=nil
end

function P.start(key,models,dicts)
    P.cancel()
    local p={key=key,models={},dicts={}}
    pending=p
    SetTimeout(SceneConfig.PreloadTimeout,function() P.cancel(key) end)
    -- Spread large casts over a few frames. Failed requests can still be
    -- retried by the regular actor loader. Never wait here for streaming.
    CreateThread(function()
        local function batch(names,request)
            for i,name in ipairs(names) do
                if pending~=p then return end
                pcall(request,p,name)
                if i%4==0 then Wait(0) end
            end
        end
        batch(models,model)
        batch(dicts,animation)
    end)
end

function P.take(key)
    local p=pending
    if p and p.key==key then
        pending=nil
        return p
    end
    P.cancel()
end
