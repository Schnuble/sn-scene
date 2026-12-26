-- One JSON document per scene. No shared index file to reconcile after a restart.
SceneStore = {}
local prefix='scene:v1:'
local entries,serial=nil,0
local function read(id)
    local bytes=GetResourceKvpString(prefix..id)
    if not bytes or #bytes>SceneSchema.maxBytes+256 then return end
    local ok,record=pcall(json.decode,bytes)
    if not ok or type(record)~='table' or type(record.revision)~='string' then return end
    local scene=SceneSchema.validate(record.scene)
    if scene and scene.id==id then return {scene=scene,revision=record.revision} end
end

local function ensureLoaded()
    if entries then return end
    local cache={}
    local handle=StartFindKvp(prefix)
    local ok,err=pcall(function()
        while true do
            local key=FindKvp(handle)
            if not key then break end
            local id=key:sub(#prefix+1)
            if SceneSchema.validId(id) then
                cache[id]=read(id)
                if not cache[id] then SN.Debug.Warn('Invalid stored scene: '..id) end
            end
        end
    end)
    EndFindKvp(handle)
    if not ok then error(err) end
    entries=cache
end

function SceneStore.get(id)
    ensureLoaded()
    if not SceneSchema.validId(id) then return end
    return entries[id]
end

function SceneStore.list()
    ensureLoaded()
    local items={}
    for id,record in pairs(entries) do
        items[#items+1]={id=id,name=record.scene.name,duration=record.scene.duration,revision=record.revision}
    end
    table.sort(items,function(a,b) return a.id<b.id end)
    return items
end

function SceneStore.save(raw,revision)
    local scene,err=SceneSchema.validate(raw)
    if not scene then return nil,err end
    local id=scene.id
    local old=SceneStore.get(id)
    if (old and old.revision or '')~=revision then return nil,'stale' end
    local key=prefix..id
    if not old then
        if GetResourceKvpString(key)~=nil then return nil,'storage' end
        if #SceneStore.list()>=SceneConfig.MaxScenes then return nil,'limit' end
    end
    if #json.encode(scene)>SceneSchema.maxBytes then return nil,'too_large' end
    serial=serial+1
    local record={scene=scene,revision=('%s-%s-%s'):format(GetGameTimer(),serial,math.random(1,2147483647))}
    local bytes=json.encode(record)
    SetResourceKvp(key,bytes)
    if GetResourceKvpString(key)~=bytes then return nil,'storage' end
    entries[id]=record
    return record.revision
end

function SceneStore.delete(id,revision)
    local old=SceneStore.get(id)
    if not old then return nil,'missing' end
    if old.revision~=revision then return nil,'stale' end
    DeleteResourceKvp(prefix..id)
    if GetResourceKvpString(prefix..id)~=nil then return nil,'storage' end
    entries[id]=nil
    return true
end
