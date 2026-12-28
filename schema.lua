-- Shared by the editor and server. Only normalized fields ever reach storage or playback.
SceneSchema = {maxBytes = 32768}
local S = SceneSchema
local function check(ok, err)
    if not ok then error(err or 'invalid', 0) end
end

function S.validId(s)
    return type(s)=='string' and #s<=40 and s:match('^[a-z0-9_%-]+$')~=nil
end

local logoFormats={png=true,jpg=true,jpeg=true,webp=true}
function S.validLogoFile(file)
    if type(file)~='string' or #file>128 or file:find('..',1,true) then return false end
    return logoFormats[file:match('^[A-Za-z0-9_][A-Za-z0-9 _.-]*%.([a-z]+)$')]==true
end

local function number(n,lo,hi,err)
    check(type(n)=='number' and n>=lo and n<=hi,err)
    return n
end
local function int(n,lo,hi,err)
    local i=math.tointeger(number(n,lo,hi,err))
    check(i,err)
    return i
end
local function text(s,max,err)
    check(type(s)=='string' and #s<=max and not s:find('%c') and utf8.len(s),err)
    return s
end
local function model(s)
    text(s,80,'invalid_actor')
    if s:match('^0[xX]') then
        check(#s<=18 and s:match('^0[xX]%x+$') and not s:match('^0[xX]0+$'),'invalid_actor')
    else
        check(s:match('^[%w_%-]+$'),'invalid_actor')
    end
    return s
end
local function list(raw,max,fn,err)
    if raw==nil then return {} end
    check(type(raw)=='table',err)
    local n,out=0,{}
    for k in pairs(raw) do
        int(k,1,max,err)
        n=n+1
    end
    for i=1,n do
        check(type(raw[i])=='table',err)
        out[i]=fn(raw[i],i)
    end
    return out
end

local function xyz(p,limit,err)
    check(type(p)=='table',err)
    return {x=number(p.x,-limit,limit,err),y=number(p.y,-limit,limit,err),z=number(p.z,-limit,limit,err)}
end
local function pose(p,err)
    local out=xyz(p,100000,err)
    out.heading=number(p.heading or 0,-math.pi*2-.001,math.pi*2+.001,err)
    out.pitch=number(p.pitch or 0,-360,360,err)
    out.roll=number(p.roll or 0,-360,360,err)
    return out
end
local function ease(s,err)
    check(s=='smooth' or s=='linear' or s=='hold',err)
    return s
end
local driveModes={road=true,direct=true,exact=true,wander=true}
local drivingStyles={normal=true,sport=true,aggressive=true}
local driveSwitches={'snapToRoad','avoidTraffic','avoidPeds','slowCorners','ignoreSignals'}

-- Old scenes only stored drive=false for exact playback. Keep their size and
-- let an explicit mode win over a stale checkbox from an earlier edit.
local function vehicleOptions(a,v)
    local err='invalid_actor'
    check(a.engine==nil or type(a.engine)=='boolean',err)
    check(a.drive==nil or type(a.drive)=='boolean',err)
    v.engine=a.engine==true
    if a.driveMode~=nil then
        check(driveModes[a.driveMode],err)
        v.driveMode=a.driveMode
        v.drive=a.driveMode~='exact'
    elseif a.drive==false then
        v.drive=false
    end
    -- Assistance defaults to on. Ignoring traffic signals is opt-in.
    for _,key in ipairs(driveSwitches) do
        check(a[key]==nil or type(a[key])=='boolean',err)
        v[key]=a[key]
    end
    if a.wanderSpeedKmh~=nil then v.wanderSpeedKmh=number(a.wanderSpeedKmh,1,500,err) end
    check(a.wanderStyle==nil or drivingStyles[a.wanderStyle],err)
    v.wanderStyle=a.wanderStyle
end

-- Keep default driving settings implicit so existing scenes remain compact.
local function driving(r,wp)
    local mode,style = r.speedMode,r.drivingStyle
    check(mode==nil or mode=='auto' or mode=='manual' or mode=='full','invalid_route')
    check(style==nil or drivingStyles[style],'invalid_route')
    check(r.stop==nil or type(r.stop)=='boolean','invalid_route')
    if mode and mode~='auto' then wp.speedMode=mode end
    if mode=='manual' then wp.speedKmh=number(r.speedKmh,1,500,'invalid_route') end
    if style and style~='normal' then wp.drivingStyle=style end
    wp.stop=r.stop
end

-- A walking leg describes the destination. A pause inherits the previous
-- pose, even if an earlier point has been moved since the pause was added.
local function route(raw,actor,duration)
    local err='invalid_route'
    local prev,at=actor,0
    return list(raw,48,function(r)
        local vehicle=actor.kind=='vehicle'
        local mode=ease(r.ease or 'linear',err)
        local wp=pose(not vehicle and mode=='hold' and prev or r,err)
        wp.t=int(r.t,at+1,duration,err)
        wp.ease=mode
        if vehicle then
            driving(r,wp)
        else
            check(mode=='hold' or mode=='linear',err)
            local gait=r.gait or 'walk'
            check(gait=='walk' or gait=='run' or gait=='sprint',err)
            wp.gait=mode=='hold' and 'walk' or gait
        end
        prev,at=wp,wp.t
        return wp
    end,err)
end

local function animation(a,sceneDuration)
    if a==nil then return end
    local err='invalid_animation'
    check(type(a)=='table',err)
    local startMs
    if a.startMs~=nil then
        local t=int(a.startMs,0,sceneDuration-1,err)
        if t>0 then startMs=t end -- zero is the default for existing scenes
    end
    local scenario=text(a.scenario or '',128,err)
    local dict,clip=text(a.dict or '',128,err),text(a.clip or '',128,err)
    if scenario~='' then
        check(not scenario:find('%s') and dict=='' and clip=='',err)
        return {scenario=scenario,startMs=startMs}
    end
    if dict=='' and clip=='' then return end
    check(dict:find('%S') and clip:find('%S'),err)
    return {dict=dict,clip=clip,startMs=startMs,flags=int(a.flags or 1,0,2147483647,err),
        blendIn=number(a.blendIn or 8,-1000,1000,err),blendOut=number(a.blendOut or -8,-1000,1000,err),
        duration=int(a.duration or -1,-1,2147483647,err)}
end

function S.view(c)
    local err='invalid_camera'
    local v=xyz(c,100000,err)
    v.pitch=number(c.pitch,-90,90,err)
    v.roll=number(c.roll or 0,-360,360,err)
    v.yaw=number(c.yaw,-360,360,err)
    v.fov=number(c.fov,10,110,err)
    return v
end

local weather={}
for name in ('am_clear am_clouds am_drizzle am_fog am_heavyrain am_misty am_overcast am_rain '
    ..'am_scattered_clouds am_shower am_sunny am_thunder am_thunder_lightning am_thunder_storm am_veryfoggy'):gmatch('%S+') do
    weather[name]=true
end
-- Percentages, with neutral settings left out of saved scenes. A native blur
-- override of zero is intentional and differs from an untouched camera.
local ranges={
    saturation={0,200,100},contrast={25,200,100},brightness={25,200,100},
    sepia={0,100,0},glow={0,100,0},vignette={0,100,0},motionBlur={0,100}
}
-- Key times are absolute scene milliseconds. Each track starts at the
-- existing fixed setting, so old saves need no migration or implicit keys.
local function lookKeys(raw,base,duration,isTime)
    if raw==nil then return end
    local err='invalid_look'
    local at=0
    local keys=list(raw,48,function(row)
        check(base~=nil,err)
        at=int(row.t,at+1,duration,err)
        local key={t=at,ease=ease(row.ease or 'linear',err)}
        if isTime then
            key.hour=int(row.hour,0,23,err)
            key.minute=int(row.minute,0,59,err)
            key.direction=row.direction or 'forward'
            check(key.direction=='forward' or key.direction=='backward' or key.direction=='shortest',err)
        else
            check(weather[row.weather],err)
            key.weather=row.weather
        end
        return key
    end,err)
    if #keys>0 then return keys end
end

-- Keep names readable in the editor. A hash can arrive as hex, signed or
-- unsigned decimal. The engine's runtime modifier index is never serialized.
local function modifier(value,err)
    if type(value)=='number' then value=tostring(int(value,-2147483648,4294967295,err)) end
    local name=text(value,80,err):match('^ *(.-) *$')
    if name=='' then return '' end -- explicit Off key
    if name:match('^0[xX]') then
        check(#name<=10 and name:match('^0[xX]%x+$') and tonumber(name)~=0,err)
    elseif name:match('^%-?%d+$') then
        check(int(tonumber(name),-2147483648,4294967295,err)~=0,err)
    else
        check(name:match('^[a-zA-Z0-9_ .%-]+$') and name:find('[a-zA-Z0-9]'),err)
    end
    return name
end

local function timecycle(raw,duration)
    if raw==nil then return end
    local err='invalid_timecycle'
    check(type(raw)=='table' and type(raw.enabled)=='boolean' and type(raw.keys)=='table',err)
    local fade=int(raw.fadeOutMs,0,180000,err)
    local at=-1
    local keys=list(raw.keys,48,function(k)
        at=int(k.t,at+1,duration-1,err)
        return {t=at,modifier=modifier(k.modifier,err),strength=number(k.strength,0,1,err),
            blendMs=int(k.blendMs,0,180000,err)}
    end,err)
    if #keys>0 then return {enabled=raw.enabled,fadeOutMs=fade,keys=keys} end
end

function S.look(raw)
    local scene={}
    local err='invalid_look'
    if raw.weather~=nil then
        check(weather[raw.weather],err)
        scene.weather=raw.weather
    end
    if raw.time~=nil then
        check(type(raw.time)=='table',err)
        scene.time={hour=int(raw.time.hour,0,23,err),minute=int(raw.time.minute,0,59,err)}
    end
    local duration=int(raw.duration or 180000,500,180000)
    scene.timeKeys=lookKeys(raw.timeKeys,scene.time,duration,true)
    scene.weatherKeys=lookKeys(raw.weatherKeys,scene.weather,duration,false)
    scene.timecycle=timecycle(raw.timecycle,duration)
    if scene.timecycle then scene.duration=duration end -- freecam samples the end fade too
    if raw.effects==nil then return scene end
    check(type(raw.effects)=='table',err)
    local out={}
    for key,range in pairs(ranges) do
        local value=raw.effects[key]
        if value~=nil and value~=range[3] then out[key]=int(value,range[1],range[2],err) end
    end
    if raw.effects.letterbox~=nil then
        check(type(raw.effects.letterbox)=='boolean',err)
        if raw.effects.letterbox then out.letterbox=true end
    end
    if next(out) then scene.effects=out end
    return scene
end

-- Keep timing on the same millisecond clock as the camera. The two fades
-- can meet but must never overlap or extend beyond their cue.
local function cue(raw,duration,err)
    check(type(raw)=='table',err)
    local start=int(raw.startMs,0,duration-1,err)
    local stop=int(raw.endMs,start+1,duration,err)
    local fadeIn=int(raw.fadeInMs,0,stop-start,err)
    local fadeOut=int(raw.fadeOutMs,0,stop-start-fadeIn,err)
    return {startMs=start,endMs=stop,fadeInMs=fadeIn,fadeOutMs=fadeOut}
end

local fonts={dm=true,unbounded=true,barlow=true,dafoe=true}
local frames={none=true,line=true,corners=true,glass=true,halo=true}
local effects={fade=true,zoom=true,rise=true,wipe=true}

-- Check each track independently. Keep the editor's ordering and allow
-- adjacent cues to share an anchor when one ends as the next starts.
local function overlays(rows,duration,err,fields)
    if rows==nil then return end
    local cues=list(rows,24,function(row)
        local out=cue(row,duration,err)
        local pos=row.position
        check(pos=='top' or pos=='center' or pos=='bottom',err)
        out.position=pos
        fields(out,row,err)
        return out
    end,err)
    for i,a in ipairs(cues) do
        for j=1,i-1 do
            local b=cues[j]
            check(a.position~=b.position or a.align~=b.align or a.endMs<=b.startMs or b.endMs<=a.startMs,err)
        end
    end
    if #cues>0 then return cues end
end

local function titleFields(out,row,err)
    out.title=text(row.title==nil and '' or row.title,256,err)
    out.subtitle=text(row.subtitle==nil and '' or row.subtitle,512,err)
    check(out.title:find('%S') or out.subtitle:find('%S'),err)
    check(row.font==nil or fonts[row.font],err)
    check(row.subtitleFont==nil or fonts[row.subtitleFont],err)
    out.font,out.subtitleFont=row.font,row.subtitleFont
end

local function logoFields(out,row,err)
    check(S.validLogoFile(row.file),err)
    check(row.align=='left' or row.align=='center' or row.align=='right',err)
    check(frames[row.frame] and effects[row.effect],err)
    check(type(row.color)=='string' and row.color:match('^#%x%x%x%x%x%x$'),err)
    out.size=int(row.size,4,70,err)
    out.file,out.align=row.file,row.align
    out.frame,out.effect,out.color=row.frame,row.effect,row.color
end

local function media(raw,scene)
    scene.titles=overlays(raw.titles,scene.duration,'invalid_title',titleFields)
    scene.logos=overlays(raw.logos,scene.duration,'invalid_logo',logoFields)
    if raw.music~=nil then
        local row,err=raw.music,'invalid_music'
        local out=cue(row,scene.duration,err)
        -- Filenames come exclusively from the local catalog. A removed track
        -- must not invalidate a stored scene or prevent a later replacement.
        check(S.validId(row.track),err)
        out.track=row.track
        out.volume=int(row.volume,0,100,err)
        out.offsetMs=int(row.offsetMs,0,3600000,err)
        scene.music=out
    end
end

local function normalize(raw)
    check(type(raw)=='table' and raw.version==1 and S.validId(raw.id))
    local scene=S.look(raw)
    scene.version,scene.id=1,raw.id
    scene.name,scene.duration=text(raw.name,80),int(raw.duration,500,180000)
    check(scene.name:find('%S') and (raw.skippable==nil or type(raw.skippable)=='boolean'))
    scene.skippable=raw.skippable~=false
    media(raw,scene)

    local limits={vehicle=8,ped=16,player=1,prop=32}
    local kinds,seats={},{}
    scene.actors=list(raw.actors,57,function(a)
        local k=a.kind
        check(limits[k] and limits[k]>0 and S.validId(a.id) and not kinds[a.id],'invalid_actor')
        kinds[a.id],limits[k]=k,limits[k]-1
        local v=pose(a,'invalid_actor')
        v.kind,v.id,v.label=k,a.id,text(a.label or '',64,'invalid_actor')
        v.model=k=='player' and '' or model(a.model)
        if k=='vehicle' then
            vehicleOptions(a,v)
            v.route=route(a.route,v,scene.duration)
        elseif k=='player' or k=='ped' then
            v.vehicle=text(a.vehicle or '',40,'invalid_actor')
            v.seat=int(a.seat or -1,-1,15,'invalid_actor')
            v.weapon=''
            if v.vehicle~='' then
                check(a.route==nil or (type(a.route)=='table' and not next(a.route)),'invalid_route')
                local seat=v.vehicle..'/'..v.seat
                check(not seats[seat],'duplicate_seat')
                seats[seat]=true
            else
                if a.weapon and a.weapon~='' then v.weapon=model(a.weapon) end
                v.animation=animation(a.animation,scene.duration)
                local path=route(a.route,v,scene.duration)
                if #path>0 then
                    check(not v.animation or (v.animation.startMs or 0)>=path[#path].t,'invalid_route')
                    v.route=path
                end
            end
        end
        return v
    end,'invalid_actor')
    for _,a in ipairs(scene.actors) do
        if a.vehicle and a.vehicle~='' then check(kinds[a.vehicle]=='vehicle','invalid_actor') end
    end

    local prev=-1
    local zero={x=0,y=0,z=0}
    scene.cameras=list(raw.cameras,48,function(c,i)
        local err='invalid_camera'
        local v=S.view(c)
        v.t=int(c.t,prev+1,scene.duration,err)
        check(i>1 or v.t==0,err)
        prev=v.t
        local orbit=c.mode=='orbit'
        v.ease=ease(c.ease or (orbit and 'hold' or 'smooth'),err)
        v.shake=number(c.shake or 0,0,1,err)
        v.mode=c.mode or 'fixed'
        v.look=c.look or 'rotation'
        check(v.mode=='fixed' or v.mode=='attach' or v.mode=='follow' or orbit,err)
        check(v.look=='rotation' or v.look=='point' or v.look=='actor',err)
        v.offset=xyz(c.offset or zero,1000,err)
        v.point=xyz(c.point or zero,v.look=='actor' and 1000 or 100000,err)
        v.actor=(v.mode=='fixed' or orbit) and '' or c.actor
        v.target=v.look=='actor' and c.target or ''
        check(v.mode=='fixed' or orbit or kinds[v.actor],err)
        check(v.look~='actor' or kinds[v.target],err)
        if orbit then
            local o=c.orbit
            check(type(o)=='table' and v.look~='rotation' and c.point~=nil,err)
            v.orbit={radius=number(o.radius,.25,1000,err),height=number(o.height,-500,500,err),
                speed=number(o.speed,-360,360,err),angle=number(o.angle,-360,360,err)}
        end
        return v
    end,'invalid_camera')
    check(#scene.cameras>0,'invalid_camera')
    return scene
end

function S.validate(raw)
    local ok,result=pcall(normalize,raw)
    if ok then return result end
    return nil,result
end
