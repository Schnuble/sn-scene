-- Server-only documents. VI:MP exposes individual files but no directory listing.
SceneStore = {}
local resource=GetCurrentResourceName()
local indexPath,legacyPrefix='scenes/index.v1.json','scene:v1:'
local entries,indexBytes,serial=nil,nil,0

local function filename(id)
    assert(SceneSchema.validId(id))
    -- Keep old IDs portable even when their basename is a Windows device.
    if id=='con' or id=='prn' or id=='aux' or id=='nul' or id:match('^com[1-9]$') or id:match('^lpt[1-9]$') then
        return 'scenes/id.'..id..'.json'
    end
    return 'scenes/'..id..'.json'
end

local function absolute(path)
    return assert(GetResourcePath(resource))..'/'..path
end
local function read(path)
    local bytes=LoadResourceFile(resource,path)
    if not bytes and LoadResourceFile(resource,path..'.bak') then
        -- Interrupted replacement on a host where rename cannot overwrite a file.
        assert(os.rename(absolute(path)..'.bak',absolute(path)))
        bytes=assert(LoadResourceFile(resource,path))
    end
    return bytes
end
-- The caller has already checked the current file. A leftover backup alongside
-- it can only be from an earlier, successfully promoted version.
local function backup(path)
    local dest=absolute(path)
    if LoadResourceFile(resource,path..'.bak') and not os.remove(dest..'.bak') then return false end
    return os.rename(dest,dest..'.bak')
end
local function write(path,bytes)
    local tmp=path..'.tmp'
    if not SaveResourceFile(resource,tmp,bytes,#bytes) or LoadResourceFile(resource,tmp)~=bytes then
        return false
    end
    local dest=absolute(path)
    if os.rename(dest..'.tmp',dest) then return true end
    -- Windows requires a free destination. Keep the last complete file until commit.
    if not backup(path) then return false end
    if not os.rename(dest..'.tmp',dest) then
        assert(os.rename(dest..'.bak',dest))
        return false
    end
    os.remove(dest..'.bak')
    return true
end

local function decode(bytes)
    local ok,value=pcall(json.decode,bytes)
    if ok and type(value)=='table' then return value end
end
local function record(id,bytes)
    if not bytes or #bytes>SceneSchema.maxBytes+256 then return end
    local raw=decode(bytes)
    if not raw or type(raw.revision)~='string' or raw.revision=='' then return end
    local scene=SceneSchema.validate(raw.scene)
    if scene and scene.id==id then return {scene=scene,revision=raw.revision,bytes=bytes} end
end

local function encodeIndex(cache,add,remove)
    local ids={}
    for id in pairs(cache) do if id~=remove then ids[#ids+1]=id end end
    if add then ids[#ids+1]=add end
    table.sort(ids)
    return json.encode({version=1,ids=ids})
end

-- Only a missing index triggers the import. Commit it last, even for an empty
-- library, so a retry never overwrites a file or revives a deleted scene.
local function migrate()
    local cache,count={},0
    local handle=StartFindKvp(legacyPrefix)
    local ok,err=pcall(function()
        while true do
            local key=FindKvp(handle)
            if not key then break end
            local id=key:sub(#legacyPrefix+1)
            if SceneSchema.validId(id) then
                local path=filename(id)
                local bytes=read(path)
                local row=record(id,bytes or assert(GetResourceKvpString(key),'Cannot read legacy scene '..id))
                if row and not bytes then
                    assert(write(path,row.bytes),'Cannot import '..path)
                    count=count+1
                end
                if not row then SN.Debug.Warn('Invalid stored scene: '..id) end
                cache[id]=row or false
            end
        end
    end)
    EndFindKvp(handle)
    if not ok then error(err) end
    local bytes=encodeIndex(cache)
    assert(write(indexPath,bytes),'Cannot create '..indexPath)
    SN.Debug.Info('Scene file storage initialized',{imported=count})
    return cache,bytes
end

local function load()
    local bytes=read(indexPath)
    if not bytes then return migrate() end
    local index=decode(bytes)
    assert(index and index.version==1 and type(index.ids)=='table','Invalid '..indexPath)
    local cache,seen={},{}
    for i,id in pairs(index.ids) do
        assert(type(i)=='number' and i>=1 and i<=#index.ids and SceneSchema.validId(id)
            and not seen[id],'Invalid scene ID in '..indexPath)
        seen[id]=true
        local path=filename(id)
        local data=read(path)
        local row=record(id,data)
        if not row then SN.Debug.Warn('Missing or invalid scene file: '..path) end
        -- A crash after registering a new ID can leave an empty slot. Only
        -- reserve broken files that actually exist, so a save cannot clobber one.
        if data then cache[id]=row or false end
    end
    return cache,bytes
end
local function ensureLoaded()
    if not entries then entries,indexBytes=load() end
end
AddEventHandler('onResourceStart',function(name)
    if name~=resource then return end
    local ok,err=pcall(ensureLoaded)
    if not ok then SN.Debug.Error('Scene storage initialization failed: '..tostring(err)) end
end)

function SceneStore.get(id)
    if not SceneSchema.validId(id) then return end
    ensureLoaded()
    return entries[id] or nil
end

function SceneStore.list()
    ensureLoaded()
    local items={}
    for id,row in pairs(entries) do
        if row then
            items[#items+1]={id=id,name=row.scene.name,duration=row.scene.duration,revision=row.revision}
        end
    end
    table.sort(items,function(a,b) return a.id<b.id end)
    return items
end

-- Only creates and deletes change the index. Compare the exact bytes loaded at
-- startup so an editor cannot silently overwrite a manual change on disk.
local function commit(id,nextRow)
    local old,path=entries[id],filename(id)
    if old==false then return nil,'storage' end
    if LoadResourceFile(resource,path)~=(old and old.bytes) or read(indexPath)~=indexBytes then return nil,'stale' end
    if not nextRow then
        -- Until the index changes, a restart restores the file from .bak.
        local nextIndex=encodeIndex(entries,nil,id)
        if not backup(path) then return nil,'storage' end
        if not write(indexPath,nextIndex) then
            assert(os.rename(absolute(path)..'.bak',absolute(path)))
            return nil,'storage'
        end
        if not os.remove(absolute(path)..'.bak') then SN.Debug.Warn('Cannot remove backup for '..path) end
        indexBytes=nextIndex
    elseif not old then
        local nextIndex=encodeIndex(entries,id)
        if not write(indexPath,nextIndex) then return nil,'storage' end
        if not write(path,nextRow.bytes) then
            if not write(indexPath,indexBytes) then
                entries=nil
                SN.Debug.Error('Cannot restore '..indexPath)
            end
            return nil,'storage'
        end
        indexBytes=nextIndex
    elseif not write(path,nextRow.bytes) then
        return nil,'storage'
    end
    entries[id]=nextRow
    return true
end

function SceneStore.save(raw,revision)
    local scene,err=SceneSchema.validate(raw)
    if not scene then return nil,err end
    local id=scene.id
    local old=SceneStore.get(id)
    if (old and old.revision or '')~=revision then return nil,'stale' end
    if not old and #SceneStore.list()>=SceneConfig.MaxScenes then return nil,'limit' end
    if #json.encode(scene)>SceneSchema.maxBytes then return nil,'too_large' end
    serial=serial+1
    local row={scene=scene,revision=('%s-%s-%s'):format(GetGameTimer(),serial,math.random(1,2147483647))}
    row.bytes=json.encode(row)
    local ok,why=commit(id,row)
    if not ok then return nil,why end
    return row.revision
end

function SceneStore.delete(id,revision)
    local old=SceneStore.get(id)
    if not old then return nil,'missing' end
    if old.revision~=revision then return nil,'stale' end
    return commit(id,nil)
end
