import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LuaFactory } from 'wasmoon'

const factory = new LuaFactory()
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const scripts = ['config.lua', 'schema.lua', 'config/permissions.lua', 'server/storage.lua', 'server/main.lua'].map(read)

async function fixture(t) {
  const lua = await factory.createEngine({ enableProxy: false })
  t.after(() => lua.global.close())
  lua.global.set('encode', value => JSON.stringify(value))
  lua.global.set('decode', text => JSON.parse(text))
  await lua.doString(`
    json = { encode=encode, decode=decode }
    db,files,clients,events,users,ace = {},{},{},{},{true,true,true},{{},{},{}}
    api,net,handlers,commands,timers = {},{},{},{},{}
    now,closed = 0,0
    SN={Debug={Warn=print,Error=print,Info=print,Fatal=print}}
    function GetCurrentResourceName() return 'sn-scene' end
    function GetGameTimer() return now end
    function DoesPlayerExist(src) return users[src] == true end
    function IsPlayerAceAllowed(src,perm) return ace[src][perm] == true end
    function exports(name,fn) api[name] = fn end
    function AddEventHandler(name,fn) handlers[name] = fn end
    function RegisterCommand(name,fn) commands[name] = fn end
    function RegisterNetEvent(name,fn) net[name] = fn end
    function TriggerClientEvent(name,src,...)
      assert(users[src], 'unexpected broadcast or missing player')
      clients[#clients+1] = {name=name, src=src, ...}
    end
    function TriggerEvent(name,...) events[#events+1]={name=name, ...} end
    function SetTimeout(ms,fn) timers[#timers+1]={at=now+ms,fn=fn} end
    function CreateThread(fn)
      local co=coroutine.create(fn)
      local function run()
        local ok,delay=coroutine.resume(co)
        assert(ok,delay)
        if delay then SetTimeout(delay,run) end
      end
      run()
    end
    Wait=coroutine.yield
    function advance(ms)
      local target=now+ms
      while true do
        local i
        for j,timer in ipairs(timers) do
          if timer.at<=target and (not i or timer.at<timers[i].at) then i=j end
        end
        if not i then now=target return end
        local timer=table.remove(timers,i)
        now=timer.at
        timer.fn()
      end
    end
    function GetResourceKvpString(k) return db[k] end
    function GetResourcePath(name)
      assert(name=='sn-scene')
      return 'resources/sn-scene'
    end
    local function relative(path)
      local name=path:match('^resources/sn%-scene/(scenes/[%w%._%-]+)$')
      assert(name and not name:find('..',1,true),path)
      return name
    end
    function LoadResourceFile(name,path)
      return files[relative(GetResourcePath(name)..'/'..path)]
    end
    function SaveResourceFile(name,path,bytes,len)
      relative(GetResourcePath(name)..'/'..path)
      assert(len==#bytes)
      if readOnly or failWrite==path then return false end
      files[path]=truncate==path and bytes:sub(1,5) or bytes
      return true
    end
    -- Simulate Windows, where rename won't replace an existing destination.
    function os.rename(src,dst)
      src,dst=relative(src),relative(dst)
      if readOnly or failRename==src or not files[src] or (files[dst] and not posix) then return nil end
      files[dst],files[src]=files[src],nil
      return true
    end
    function os.remove(path)
      path=relative(path)
      if readOnly or not files[path] then return nil end
      files[path]=nil
      return true
    end
    function StartFindKvp(prefix)
      local keys={}
      for k in pairs(db) do if k:sub(1,#prefix)==prefix then keys[#keys+1]=k end end
      return keys
    end
    function FindKvp(keys)
      if failRead then error('fixture read failure') end
      return table.remove(keys)
    end
    function EndFindKvp() closed=closed+1 end
    function scene(id)
      return {id=id or 'intro',name='Arrivée',duration=3000,version=1,actors={
        {id='local',kind='player',vehicle='heli',seat=0,x=0,y=0,z=0},
        {id='pilot',kind='ped',model='player_one',x=0,y=0,z=0,vehicle='heli',seat=-1},
        {id='heli',kind='vehicle',model='buzzard',x=1,y=4,z=3,engine=true,
         route={{x=100,y=12,z=180,t=2000}}},
        {id='bag',kind='prop',model='0xABC123',x=4,y=1,z=3},
        {id='extra',kind='ped',model='player_zero',x=9,y=1,z=3,
         weapon='weapon_pistol',animation={dict='anim@wave',clip='wave',flags=0}}
      },cameras={
        {x=10,y=30,z=1,pitch=0,yaw=-40,fov=60,t=0,look='actor',target='pilot'},
        {x=11,y=32,z=4,pitch=4,yaw=2,fov=55,t=2000,mode='follow',actor='heli'}
      }}
    end
    function emit(src,name,...)
      source=src
      net['sn-scene:'..name](...)
      source=nil
    end
    function last(src,name)
      local msg=clients[#clients]
      assert(msg and msg.src==src and msg.name=='sn-scene:'..name,'expected '..name)
      return msg
    end
    function request(src,key,verb,data)
      local n=#clients
      emit(src,'request',key,n+1,verb,data)
      local msg=last(src,'result')
      assert(#clients==n+1 and msg[1]==key and msg[2]==n+1)
      return msg[3]
    end
    function finished(src,id,why,key)
      local e=events[#events]
      assert(e.name=='sn-scene:finished' and e[1]==src and e[2]==id and e[3]==why and e[4]==key)
      assert(not api.IsPlaying(src))
    end
  `)
  for (const script of scripts) await lua.doString(script)
  return code => lua.doString(code)
}

test('orbit, glow and pedestrian paths round-trip with safe limits, action times and seat exclusions',async t=>{
  const run=await fixture(t)
  await run(`
    local raw=scene()
    local cam,ped=raw.cameras[1],raw.actors[5]
    cam.mode,cam.point='orbit',{x=0,y=0,z=1}
    cam.orbit={speed=-45,angle=120,height=.5,radius=5}
    raw.effects={glow=65}
    ped.route={{t=525,ease='hold',x=33},{x=10,y=4,z=3,t=1500,gait='run'}}
    ped.animation.startMs=1500
    local s=assert(SceneSchema.validate(assert(SceneSchema.validate(raw))))
    assert(s.cameras[1].orbit.speed==-45 and s.cameras[1].ease=='hold' and s.effects.glow==65)
    assert(s.actors[5].route[1].x==9 and s.actors[5].route[2].gait=='run')
    local function rejects(obj,key,value)
      local old=obj[key]
      obj[key]=value
      assert(not SceneSchema.validate(raw),key)
      obj[key]=old
    end
    rejects(raw.effects,'glow',101)
    rejects(cam.orbit,'speed',361)
    rejects(cam.orbit,'radius',0)
    rejects(cam.orbit,'height',-501)
    rejects(cam,'look','rotation')
    rejects(cam,'target','unknown')
    rejects(cam,'point',nil)
    rejects(ped.route[2],'t',525)
    rejects(ped.route[2],'gait','drive')
    rejects(ped.animation,'startMs',1499)
    rejects(raw.actors[1],'route',ped.route)
    local player=raw.actors[1]
    player.vehicle,player.seat,player.route=nil,nil,ped.route
    cam.look,cam.target='point',nil
    assert(SceneSchema.validate(raw).actors[1].route[2].gait=='run')
  `)
})

test('timecycle keys round-trip names, hex, signed and unsigned 32-bit inputs and validate disabled drafts',async t=>{
  const run=await fixture(t)
  await run(`
    local raw=scene()
    assert(not SceneSchema.validate(raw).timecycle)
    local tc={enabled=true,fadeOutMs=500,keys={}}
    raw.timecycle=tc
    assert(not SceneSchema.validate(raw).timecycle)
    for i,value in ipairs({' ARCADE_TL_1 ', '0x8074D52B', -2139826901, 4294967295, '', 'A B.1-2'}) do
      tc.keys[i]={t=(i-1)*500,modifier=value,strength=0.4,blendMs=200,extra='ignored'}
    end
    local track=assert(SceneSchema.validate(assert(SceneSchema.validate(raw)))).timecycle
    assert(track.enabled and track.fadeOutMs==500 and #track.keys==6)
    assert(track.keys[1].modifier=='ARCADE_TL_1' and not track.keys[1].extra)
    assert(track.keys[2].modifier=='0x8074D52B' and track.keys[3].modifier=='-2139826901')
    assert(track.keys[4].modifier=='4294967295' and track.keys[5].modifier=='')
    assert(track.keys[6].modifier=='A B.1-2' and track.keys[6].t==2500 and track.keys[6].strength==0.4)
    tc.enabled=false
    assert(SceneSchema.validate(raw).timecycle.enabled==false)
    local function rejects(obj,k,v)
      local old=obj[k]
      obj[k]=v
      local ok,err=SceneSchema.validate(raw)
      obj[k]=old
      assert(not ok and err=='invalid_timecycle',k..' '..tostring(v)..' '..tostring(err))
    end
    local first=tc.keys[1]
    for _,v in ipairs({'0x', '0x0000', '0x123456789','0xNope','-2147483649','4294967296','0',
      '___', 'bad/name', 'a\\nb', string.rep('x',81), 0, 0.1, -2147483649, math.huge, 0/0, true, {}}) do
      rejects(first,'modifier',v)
    end
    rejects(first,'modifier',nil)
    rejects(tc,'enabled',1)
    rejects(tc,'fadeOutMs',180001)
    rejects(first,'t',-1)
    rejects(first,'strength',1.001)
    rejects(first,'strength',-1)
    rejects(first,'blendMs',-1)
    rejects(first,'blendMs',1.5)
    rejects(tc.keys[2],'t',0)
    rejects(tc.keys[6],'t',3000)
    rejects(tc,'keys',{[2]=first})
    rejects(tc,'keys',{[49]=first})
  `)
})

test('independent weather and time tracks require bases and ordered, bounded target keys',async t=>{
  const run=await fixture(t)
  await run(`
    local raw=scene()
    raw.time={hour=23,minute=15}
    raw.weather='am_overcast'
    raw.timeKeys={{t=1000,hour=0,minute=15},{t=2500,hour=22,minute=30,direction='backward',ease='smooth'}}
    raw.weatherKeys={{t=1000,weather='am_rain',ease='hold'},{t=3000,weather='am_sunny'}}
    local clean=assert(SceneSchema.validate(assert(SceneSchema.validate(raw))))
    assert(clean.timeKeys[1].direction=='forward' and clean.timeKeys[2].direction=='backward')
    assert(clean.weatherKeys[1].ease=='hold' and clean.weatherKeys[2].ease=='linear')
    local function rejects(obj,key,value)
      local old=obj[key]
      obj[key]=value
      local ok,err=SceneSchema.validate(raw)
      assert(not ok and err=='invalid_look',key)
      obj[key]=old
    end
    rejects(raw,'time',nil)
    rejects(raw,'weather',nil)
    rejects(raw.timeKeys[1],'hour',24)
    rejects(raw.timeKeys[1],'minute',60)
    rejects(raw.timeKeys[1],'t',0)
    rejects(raw.timeKeys[2],'t',1000)
    rejects(raw.timeKeys[2],'direction','sideways')
    rejects(raw.weatherKeys[1],'weather','am_unknown')
    rejects(raw.weatherKeys[1],'ease','instant')
    rejects(raw.weatherKeys[2],'t',3001)
    rejects(raw.weatherKeys[2],'t',100)
    local many={}
    for i=1,49 do many[i]={t=i,weather='am_rain'} end
    rejects(raw,'weatherKeys',many)
    raw.timeKeys,raw.weatherKeys={},{}
    clean=assert(SceneSchema.validate(raw))
    assert(not clean.timeKeys and not clean.weatherKeys)
  `)
})

test('scene look is optional, bounded and restricted to known weather and numeric settings',async t=>{
  const run=await fixture(t)
  await run(`
    local raw=scene()
    local clean=assert(SceneSchema.validate(raw))
    assert(not clean.weather and not clean.time and not clean.effects)
    raw.weather='am_overcast'
    raw.time={hour=23,minute=59,day='x'}
    raw.effects={contrast=25,saturation=0,brightness=200,sepia=100,vignette=5,letterbox=true,motionBlur=0,css='ignored'}
    clean=assert(SceneSchema.validate(raw))
    assert(clean.time.hour==23 and clean.time.minute==59 and not clean.time.day and clean.weather==raw.weather)
    assert(clean.effects.saturation==0 and clean.effects.contrast==25 and clean.effects.brightness==200)
    assert(clean.effects.vignette==5 and clean.effects.sepia==100 and clean.effects.letterbox)
    assert(clean.effects.motionBlur==0 and not clean.effects.css)
    raw.effects={saturation=100,contrast=100,brightness=100,sepia=0,vignette=0,letterbox=false}
    assert(not assert(SceneSchema.validate(raw)).effects)
    for _,bad in ipairs({
      {weather='storm'}, {weather=false}, {time=12}, {time={hour=24,minute=0}}, {time={hour=1,minute=60}},
      {time={hour=1.5,minute=0}}, {time={minute=1}}, {effects='raw'}, {effects={saturation=201}},
      {effects={contrast=0}}, {effects={brightness='150%'}}, {effects={letterbox=1}},
      {effects={sepia=101}}, {effects={vignette=-1}}, {effects={motionBlur=1.5}},
    }) do
      local d=scene()
      for k,v in pairs(bad) do d[k]=v end
      local ok,err=SceneSchema.validate(d)
      assert(not ok and err=='invalid_look')
    end
  `)
})

test('media storage keeps colored text and a stable ID without paths, URLs or editor fields', async t => {
  const run = await fixture(t)
  await run(`
    local s=scene()
    assert(not SceneSchema.validate(s).titles and not SceneSchema.validate(s).music)
    s.titles={}
    assert(not SceneSchema.validate(s).titles)
    s.titles={
      {startMs=1000,endMs=3000,fadeInMs=400,fadeOutMs=700,position='center',
        title='[Vice City](#ffcc77)',html='<br>'},
      {startMs=500,endMs=3000,fadeInMs=0,fadeOutMs=0,position='bottom',subtitle='Über den Wolken'},
      {startMs=0,endMs=1000,fadeInMs=600,fadeOutMs=400,position='center',title='Intro'}
    }
    s.music={startMs=50,endMs=2800,fadeInMs=0,fadeOutMs=600,volume=100,
      offsetMs=3600000,track='arrival',file='../bad.mp3',url='https://invalid'}
    assert(SceneStore.save(s,''))
  `)
  await run(read('server/storage.lua'))
  await run(`
    local s=assert(SceneStore.get('intro')).scene
    assert(#s.titles==3 and s.titles[1].title=='[Vice City](#ffcc77)' and not s.titles[1].html)
    assert(s.titles[1].subtitle=='' and s.titles[2].title=='' and s.titles[2].subtitle=='Über den Wolken')
    assert(s.titles[3].fadeInMs==600 and s.titles[3].fadeOutMs==400)
    assert(s.music.track=='arrival' and not s.music.file and not s.music.url)
    assert(s.music.volume==100 and s.music.offsetMs==3600000 and s.music.startMs==50)
  `)
})

test('local logos share the scene clock with styled titles and survive a storage reload', async t => {
  const run = await fixture(t)
  await run(`
    local s=scene()
    assert(not SceneSchema.validate(s).logos)
    s.logos={}
    assert(not SceneSchema.validate(s).logos)
    s.titles={
      {startMs=0,endMs=2000,fadeInMs=0,fadeOutMs=0,position='center',title='Arrival',
        subtitle='Vice City',font='dafoe',subtitleFont='barlow'},
      {startMs=2000,endMs=3000,fadeInMs=0,fadeOutMs=0,position='center',title='Legacy'}
    }
    local function logo(file,start,stop,align)
      return {file=file,startMs=start,endMs=stop,fadeInMs=250,fadeOutMs=500,
        position='center',align=align,size=18,frame='corners',color='#12eFaB',effect='wipe',
        url='https://invalid',path='../invalid',bytes='unused'}
    end
    s.logos={logo('SN Intro-v2.webp',1000,3000,'center'),logo('mark.jpg',0,1000,'center'),
      logo('_badge.png',0,3000,'left'),logo('other.jpeg',0,3000,'right')}
    assert(SceneStore.save(s,''))
  `)
  await run(read('server/storage.lua'))
  await run(`
    local s=assert(SceneStore.get('intro')).scene
    assert(s.titles[1].font=='dafoe' and s.titles[1].subtitleFont=='barlow')
    assert(not s.titles[2].font and not s.titles[2].subtitleFont)
    local first=s.logos[1]
    assert(#s.logos==4 and first.file=='SN Intro-v2.webp' and s.logos[2].file=='mark.jpg')
    assert(first.startMs==1000 and first.endMs==3000 and first.fadeInMs==250 and first.fadeOutMs==500)
    assert(first.position=='center' and first.align=='center' and first.size==18)
    assert(first.frame=='corners' and first.color=='#12eFaB' and first.effect=='wipe')
    assert(not first.url and not first.path and not first.bytes)
  `)
})

test('logos accept only safe filenames, supported effects and non-overlapping screen positions', async t => {
  const run = await fixture(t)
  await run(`
    local function logo(fields)
      local r={file='ok.webp',startMs=100,endMs=500,fadeInMs=200,fadeOutMs=200,
        position='top',align='right',size=4,frame='none',color='#abcdef',effect='fade'}
      for k,v in pairs(fields or {}) do r[k]=v end
      return r
    end
    local function invalid(logos)
      local s=scene()
      s.logos=logos
      local result,err=SceneSchema.validate(s)
      assert(not result and err=='invalid_logo')
    end
    for _,file in ipairs({'','.png','.hidden.jpg','bad..png','../logo.png','path/logo.webp',
        'path'..string.char(92)..'img.jpg','a%2fb.jpg','https://invalid/logo.png','x.svg','x.PNG',
        'x.webp?x','a.png'..string.char(0),'ä.jpg',string.rep('x',125)..'.png',true,1}) do
      invalid({logo{file=file}})
    end
    assert(SceneSchema.validLogoFile(string.rep('x',124)..'.png'))
    for key in pairs(logo()) do
      local r=logo()
      r[key]=nil
      invalid({r})
    end
    for _,fields in ipairs({{align='top'},{position='right'},{size=3},{size=4.5},{size=71},
        {frame='other'},{effect='other'},{color='transparent'},{color='#fff'},{color='#00gg11'},
        {endMs=3001},{fadeInMs=201},{startMs=-1}}) do invalid({logo(fields)}) end
    invalid({logo(),logo{startMs=499,endMs=900}})
    invalid({[2]=logo()})
    local s=scene()
    s.logos={logo(),logo{position='bottom',size=70,frame='halo',effect='rise'}}
    assert(SceneSchema.validate(s))
    for i=1,24 do s.logos[i]=logo{startMs=i,endMs=i+1,fadeInMs=0,fadeOutMs=0} end
    assert(SceneSchema.validate(s))
    s.logos[25]=logo()
    invalid(s.logos)
  `)
})

test('reject invalid cue ranges, overlaps, unsafe track IDs and malformed text', async t => {
  const run = await fixture(t)
  await run(`
    local function invalid(titles,music)
      local s=scene()
      s.titles,s.music=titles,music
      local result,err=SceneSchema.validate(s)
      assert(not result and err==(titles~=nil and 'invalid_title' or 'invalid_music'))
    end
    local function row(fields)
      local r={startMs=100,endMs=500,fadeInMs=200,fadeOutMs=200,position='center',title='Intro',
        track='arrival',offsetMs=0,volume=0}
      for k,v in pairs(fields or {}) do r[k]=v end
      return r
    end
    for _,fields in ipairs({{startMs=-1},{startMs=0.1},{endMs=3001},{endMs=100},{fadeInMs=-3},
        {fadeOutMs=201},{fadeInMs='200'},{fadeOutMs=0/0}}) do
      invalid({row(fields)})
      invalid(nil,row(fields))
    end
    invalid(false)
    invalid({[2]=row()})
    invalid({row(),row()})
    invalid({row(),row{startMs=499,endMs=900}})
    local many={}
    for i=1,25 do many[i]=row{startMs=i,endMs=i+1,fadeInMs=0,fadeOutMs=0} end
    invalid(many)
    for _,fields in ipairs({{title='  '},{title=2},{title=string.char(255)},{position='right'},
       {subtitle=false},{title=string.rep('x',257)},{subtitle=string.rep('ä',257)},
       {font='url(remote)'},{font=false},{subtitleFont='unknown'},{subtitleFont={}}}) do
      invalid({row(fields)})
    end
    invalid(nil,'file')
    for _,fields in ipairs({{track='a.ogg'},{track='../track'},{track='https://invalid'},
        {track=''},{track=false},{volume=101},{volume=-1},{volume=.5},{offsetMs=-1},{offsetMs=3600001}}) do
      invalid(nil,row(fields))
    end
  `)
})

test('scene normalization keeps actor references and animation flags, drops unrelated fields', async t => {
  const run = await fixture(t)
  await run(`
    local raw=scene()
    raw.source=3
    raw.actors[1].model='ignore'
    raw.actors[1].weapon='ignore'
    raw.actors[1].animation={scenario='ignore'}
    raw.actors[3].netId=77
    raw.cameras[1].handler='ignore'
    local s=assert(SceneSchema.validate(raw))
    raw.actors[3].route[1].z=-1
    assert(s.skippable and not s.source and not s.actors[3].netId and not s.cameras[1].handler)
    assert(s.actors[1].vehicle=='heli' and s.actors[1].model=='' and s.actors[1].weapon=='')
    assert(not s.actors[1].animation and s.actors[5].animation.flags==0)
    assert(s.actors[3].route[1].z==180 and s.actors[3].route[1].ease=='linear')
    assert(s.cameras[1].target=='pilot' and s.cameras[1].ease=='smooth' and s.cameras[2].offset.z==0)
    assert(s.actors[5].animation.startMs==nil)
    s.actors[5].animation.startMs=2999
    assert(SceneSchema.validate(s).actors[5].animation.startMs==2999)
    s.actors[5].animation={scenario='WORLD_HUMAN_STAND_MOBILE',startMs=1525}
    assert(SceneSchema.validate(s).actors[5].animation.startMs==1525)
    assert(SceneSchema.validate(s).actors[5].animation.scenario=='WORLD_HUMAN_STAND_MOBILE')
  `)
})

test('legacy vehicles stay compact and explicit modes take precedence over the old drive switch', async t => {
  const run = await fixture(t)
  await run(`
    local raw=scene()
    local car=raw.actors[3]
    local original=assert(SceneSchema.validate(raw))
    local old=original.actors[3]
    assert(old.drive==nil and old.driveMode==nil and old.wanderStyle==nil and old.wanderSpeedKmh==nil)
    assert(old.snapToRoad==nil and old.avoidTraffic==nil and old.avoidPeds==nil and old.slowCorners==nil)
    assert(old.ignoreSignals==nil)
    car.drive=true
    local direct=assert(SceneSchema.validate(raw))
    assert(direct.actors[3].drive==nil and #json.encode(direct)==#json.encode(original))
    car.drive=false
    local exact=assert(SceneSchema.validate(raw)).actors[3]
    assert(exact.drive==false and exact.driveMode==nil)
    for _,mode in ipairs({'road','direct','exact','wander'}) do
      car.driveMode,car.drive=mode,mode=='exact'
      local saved=assert(SceneSchema.validate(raw))
      local copy=assert(SceneSchema.validate(saved)).actors[3]
      assert(copy.driveMode==mode and copy.drive==(mode~='exact'))
      assert(#copy.route==1 and copy.route[1].t==2000)
    end
  `)
})

test('driving options survive a storage reload, including wander with and without a saved route', async t => {
  const run = await fixture(t)
  await run(`
    local raw=scene()
    local car=raw.actors[3]
    car.driveMode,car.wanderSpeedKmh,car.wanderStyle='wander',54.5,'sport'
    car.snapToRoad,car.avoidTraffic,car.avoidPeds,car.slowCorners=false,true,false,true
    car.route[1].speedMode,car.route[1].speedKmh='manual',80
    raw.actors[6]={kind='vehicle',id='free',model='thrax',x=0,y=0,z=3,engine=true,driveMode='wander'}
    assert(SceneStore.save(raw,''))
  `)
  await run(read('server/storage.lua'))
  await run(`
    local s=assert(SceneStore.get('intro')).scene
    local car,free=s.actors[3],s.actors[6]
    assert(car.driveMode=='wander' and car.drive and car.wanderSpeedKmh==54.5 and car.wanderStyle=='sport')
    assert(car.snapToRoad==false and car.avoidTraffic==true and car.avoidPeds==false and car.slowCorners==true)
    assert(free.driveMode=='wander' and free.drive and #free.route==0)
    car.driveMode='road'
    local road=assert(SceneSchema.validate(s)).actors[3]
    assert(road.route[1].speedMode=='manual' and road.route[1].speedKmh==80)
    assert(road.wanderSpeedKmh==54.5 and road.wanderStyle=='sport')
  `)
})

test('vehicle option validation covers inactive settings and retained routes', async t => {
  const run = await fixture(t)
  await run(`
    local raw=scene()
    local car=raw.actors[3]
    car.driveMode='direct'
    local function rejects(key,values)
      local old=car[key]
      for _,value in ipairs(values) do
        car[key]=value
        local result,err=SceneSchema.validate(raw)
        assert(not result and err=='invalid_actor',key)
      end
      car[key]=old
    end
    rejects('driveMode',{'','auto','ROAD',false,2,{}})
    rejects('drive',{'false',0})
    for _,key in ipairs({'snapToRoad','avoidTraffic','avoidPeds','slowCorners','ignoreSignals'}) do
      rejects(key,{'true','false',0,1,{}})
    end
    rejects('wanderSpeedKmh',{0.99,500.01,0/0,math.huge,false,'40',{}})
    rejects('wanderStyle',{'','fast',false,0,{}})
    car.driveMode='wander'
    for _,speed in ipairs({1,40,500}) do
      car.wanderSpeedKmh=speed
      for _,style in ipairs({'normal','sport','aggressive'}) do
        car.wanderStyle=style
        local copy=assert(SceneSchema.validate(raw)).actors[3]
        assert(copy.wanderSpeedKmh==speed and copy.wanderStyle==style)
      end
    end
    car.route[1].speedMode='manual'
    assert(select(2,SceneStore.save(raw,''))=='invalid_route')
    assert(not files['scenes/intro.json'] and not next(db))
  `)
})

test('ignoreSignals round trips per vehicle without changing destinations or arrival settings', async t => {
  const run = await fixture(t)
  await run(`
    local raw=scene()
    local car=raw.actors[3]
    car.driveMode,car.ignoreSignals,car.route[1].stop='road',true,true
    car.route[1].x=145
    raw.actors[6]={kind='vehicle',id='other',model='thrax',x=0,y=0,z=3,engine=true,driveMode='road',ignoreSignals=false}
    assert(SceneStore.save(raw,''))
  `)
  await run(read('server/storage.lua'))
  await run(`
    local cars=assert(SceneStore.get('intro')).scene.actors
    assert(cars[3].ignoreSignals==true and cars[6].ignoreSignals==false)
    assert(cars[3].driveMode=='road' and cars[3].route[1].x==145 and cars[3].route[1].stop)
  `)
})

test('the scene byte limit includes vehicle options without inflating legacy scenes', async t => {
  const run = await fixture(t)
  await run(`
    local raw=scene()
    assert(SceneSchema.maxBytes==32768)
    local legacyBytes=#json.encode(assert(SceneSchema.validate(raw)))
    SceneSchema.maxBytes=legacyBytes
    local revision=assert(SceneStore.save(raw,''))
    local car=raw.actors[3]
    car.driveMode,car.wanderSpeedKmh,car.wanderStyle='wander',500,'aggressive'
    car.snapToRoad,car.avoidTraffic,car.avoidPeds,car.slowCorners=false,false,false,false
    local bytes=#json.encode(assert(SceneSchema.validate(raw)))
    assert(bytes>legacyBytes)
    SceneSchema.maxBytes=bytes-1
    assert(select(2,SceneStore.save(raw,revision))=='too_large')
    assert(SceneStore.get('intro').revision==revision)
    SceneSchema.maxBytes=bytes
    assert(SceneStore.save(raw,revision))
  `)
})

test('schema rejects malformed input, bad references, impossible timings and unsafe identifiers', async t => {
  const run = await fixture(t)
  await run(`
    local function invalid(change,reason)
      local s=scene()
      change(s,s.actors,s.cameras)
      local result,err=SceneSchema.validate(s)
      assert(not result and err==reason,tostring(err)..' expected '..reason)
    end
    for _,id in ipairs({'', '../path', 'bad id','Test','x:y',string.rep('x',41),42}) do
      invalid(function(s) s.id=id end,'invalid')
    end
    invalid(function(s) s.duration=180001 end,'invalid')
    invalid(function(s) s.name=string.char(255) end,'invalid')
    invalid(function(s,a) a[2].seat=0 end,'duplicate_seat')
    invalid(function(s,a) a[3].id='bag' end,'invalid_actor')
    invalid(function(s,a) a[1].vehicle='bag' end,'invalid_actor')
    invalid(function(s,a) a[2].model='0x0000' end,'invalid_actor')
    invalid(function(s,a) a[2].model='file/invalid' end,'invalid_actor')
    invalid(function(s,a) a[3].drive='yes' end,'invalid_actor')
    for _,bad in ipairs({{speedMode='boost'},{speedMode=false},{speedMode='manual'},
      {speedMode='manual',speedKmh=0},{speedMode='manual',speedKmh=501},
      {speedMode='manual',speedKmh=0/0},{speedMode='manual',speedKmh='80'},
      {drivingStyle=1},{drivingStyle='crazy'},{stop=0},{stop='false'}}) do
      invalid(function(_,a)
        for k,v in pairs(bad) do a[3].route[1][k]=v end
      end,'invalid_route')
    end
    invalid(function(s,a) a[3].route[1].t=3001 end,'invalid_route')
    invalid(function(s,a) a[3].route[2]=a[3].route[1] end,'invalid_route')
    invalid(function(s,a) a[3].route[1].z=0/0 end,'invalid_route')
    invalid(function(s,a) a[5].kind='player' end,'invalid_actor')
    invalid(function(s,a) a[5].animation.scenario='conflict' end,'invalid_animation')
    invalid(function(s,a) a[5].animation.flags=1.5 end,'invalid_animation')
    for _,when in ipairs({false,'100',-1,3000,3001,1.5,0/0,math.huge}) do
      invalid(function(_,a) a[5].animation.startMs=when end,'invalid_animation')
      invalid(function(_,a) a[5].animation={scenario='drink',startMs=when} end,'invalid_animation')
    end
    invalid(function(s) s.cameras={} end,'invalid_camera')
    invalid(function(s,a,c) c[1]=nil end,'invalid_camera')
    invalid(function(s,a,c) c[1].t=1 end,'invalid_camera')
    invalid(function(s,a,c) c[2].t=0 end,'invalid_camera')
    invalid(function(s,a,c) c[2].actor='unknown' end,'invalid_camera')
    invalid(function(s,a,c) c[1].target='unknown' end,'invalid_camera')
    invalid(function(s,a,c) c[1].yaw=math.huge end,'invalid_camera')
    invalid(function(s,a,c) c[1].shake=1.01 end,'invalid_camera')
    invalid(function(s,a,c) c[1].fov=0 end,'invalid_camera')
  `)
})

test('JSON storage survives reload, enforces revisions and limits, verifies writes and deletes', async t => {
  const run = await fixture(t)
  await run(`
    SceneConfig.MaxScenes=2
    v1=assert(SceneStore.save(scene(),''))
    assert(SceneStore.save(scene('airport'),''))
    assert(select(2,SceneStore.save(scene('extra'),''))=='limit')
    local copy=SceneStore.list()
    assert(copy[1].id=='airport' and copy[2].id=='intro' and not copy[2].actors)
    copy[2].name='changed'
    assert(SceneStore.get('intro').scene.name=='Arrivée')
    assert(select(2,SceneStore.save(scene(),''))=='stale')
    readOnly=true
    assert(select(2,SceneStore.save(scene(),v1))=='storage')
    assert(select(2,SceneStore.delete('intro',v1))=='storage')
    assert(SceneStore.get('intro').revision==v1)
    readOnly=false
    local edited=scene()
    edited.name='Edited'
    edited.actors[3].drive=false
    local points=edited.actors[3].route
    points[1].speedMode,points[1].speedKmh,points[1].drivingStyle,points[1].stop='manual',128,'sport',false
    points[2]={x=104,y=12,z=180,t=2200,speedMode='full',drivingStyle='aggressive',stop=true,speedKmh=50}
    points[3]={x=109,y=14,z=185,t=2400,speedMode='auto',drivingStyle='normal'}
    v2=assert(SceneStore.save(edited,v1))
    assert(v2~=v1 and select(2,SceneStore.delete('intro',v1))=='stale')
  `)
  await run(read('server/storage.lua'))
  await run(`
    local r=SceneStore.get('intro')
    assert(r.scene.actors[3].drive==false)
    local points=r.scene.actors[3].route
    assert(points[1].speedMode=='manual' and points[1].speedKmh==128 and points[1].drivingStyle=='sport' and points[1].stop==false)
    assert(points[2].speedMode=='full' and points[2].drivingStyle=='aggressive' and points[2].stop==true and points[2].speedKmh==nil)
    assert(points[3].speedMode==nil and points[3].drivingStyle==nil and points[3].stop==nil)
    assert(r.scene.name=='Edited' and r.revision==v2 and r.scene.actors[3].route[1].z==180)
    assert(SceneStore.delete('intro',v2) and not files['scenes/intro.json'] and not next(db))
    assert(select(2,SceneStore.delete('intro',v2))=='missing')
    local huge=scene('heavy')
    for i=1,8 do
      local car=huge.actors[3]
      if i~=1 then
        car={id='v'..i,kind='vehicle',model='thrax',x=1,y=1,z=3,route={}}
        table.insert(huge.actors,car)
      end
      for n=1,48 do car.route[n]={t=n,x=1234.56789,y=1234.56789,z=1234.56789} end
    end
    assert(select(2,SceneStore.save(huge,''))=='too_large')
    assert(not files['scenes/heavy.json'])
  `)
})

test('broken KVP entries are skipped, preserved and isolated from healthy scenes', async t => {
  const run = await fixture(t)
  await run(`
    db['scene:v1:broken']='bad json'
    db['scene:v1:mismatch']=json.encode({revision='old',scene=scene('other')})
    db['scene:v1:large']=string.rep('x',50000)
    db['scene:v1:intro']=json.encode({revision='v1',scene=scene()})
    db['other:data']='unrelated'
    failRead=true
    assert(not pcall(SceneStore.list) and closed==1)
    failRead=false
    assert(#SceneStore.list()==1 and closed==2)
    assert(SceneStore.get('intro').revision=='v1' and not SceneStore.get('mismatch'))
    assert(select(2,SceneStore.save(scene('broken'),''))=='storage')
    assert(db['scene:v1:broken']=='bad json' and db['other:data']=='unrelated')
  `)
})

test('startup migrates scene_1 once, leaves KVP unchanged and keeps intro playback independent of KVP', async t => {
  const run=await fixture(t)
  await run(`
    legacy=json.encode({revision='from-kvp',scene=scene('scene_1')})
    db['scene:v1:scene_1']=legacy
    handlers.onResourceStart('other')
    assert(not next(files))
    handlers.onResourceStart('sn-scene')
    assert(files['scenes/scene_1.json']==legacy)
    local index=json.decode(files['scenes/index.v1.json'])
    assert(index.version==1 and #index.ids==1 and index.ids[1]=='scene_1')
    local ok,key=api.PlayScene(1,'scene_1')
    assert(ok and last(1,'begin')[2].id=='scene_1' and api.StopScene(1,key))
    local edit=scene('scene_1')
    edit.name='Updated'
    saved=assert(SceneStore.save(edit,'from-kvp'))
    assert(json.decode(files['scenes/scene_1.json']).scene.name=='Updated')
    assert(db['scene:v1:scene_1']==legacy)
    StartFindKvp=nil
    GetResourceKvpString=nil
  `)
  await run(read('server/storage.lua'))
  await run(`
    assert(SceneStore.get('scene_1').revision==saved)
    assert(SceneStore.delete('scene_1',saved))
    assert(not files['scenes/scene_1.json'] and not files['scenes/scene_1.json.bak'])
  `)
  await run(read('server/storage.lua'))
  await run("assert(#SceneStore.list()==0 and db['scene:v1:scene_1']==legacy)")
})

test('a failed import retries without overwriting pre-existing scene files',async t=>{
  const run=await fixture(t)
  await run(`
    db['scene:v1:intro']=json.encode({revision='old',scene=scene()})
    db['scene:v1:heli']=json.encode({revision='second',scene=scene('heli')})
    files['scenes/intro.json']=json.encode({revision='on-disk',scene=scene()})
    failWrite='scenes/heli.json.tmp'
    assert(not pcall(SceneStore.list) and closed==1)
    assert(not files['scenes/index.v1.json'])
    failWrite='scenes/index.v1.json.tmp'
    assert(not pcall(SceneStore.list) and closed==2)
    assert(files['scenes/heli.json']==db['scene:v1:heli'] and not files['scenes/index.v1.json'])
    failWrite=nil
    assert(#SceneStore.list()==2 and closed==3)
    assert(SceneStore.get('intro').revision=='on-disk')
  `)
})

test('interrupted writes, failed promotion and failed delete keep the previous library',async t=>{
  const run=await fixture(t)
  await run(`
    saved=assert(SceneStore.save(scene(),''))
    before=files['scenes/intro.json']
    local index=files['scenes/index.v1.json']
    truncate='scenes/intro.json.tmp'
    assert(select(2,SceneStore.save(scene(),saved))=='storage')
    truncate=nil
    failRename='scenes/intro.json.tmp'
    assert(select(2,SceneStore.save(scene(),saved))=='storage')
    assert(files['scenes/intro.json']==before and SceneStore.get('intro').revision==saved)
    failRename='scenes/index.v1.json.tmp'
    assert(select(2,SceneStore.delete('intro',saved))=='storage')
    assert(files['scenes/intro.json']==before and files['scenes/index.v1.json']==index)
    failRename=nil
    failWrite='scenes/missing.json.tmp'
    assert(select(2,SceneStore.save(scene('missing'),''))=='storage')
    assert(files['scenes/index.v1.json']==index and #SceneStore.list()==1)
    -- Simulate termination after moving the originals out of the way.
    for _,path in ipairs({'scenes/intro.json','scenes/index.v1.json'}) do
      files[path..'.bak'],files[path]=files[path],nil
    end
  `)
  await run(read('server/storage.lua'))
  await run(`
    assert(SceneStore.get('intro').revision==saved and files['scenes/intro.json']==before)
    files['scenes/intro.json.bak']='incomplete cleanup'
    assert(SceneStore.save(scene(),saved))
    assert(not files['scenes/intro.json.bak'])
  `)
})

test('unreadable index never triggers legacy import, file corruption is isolated and external edits win',async t=>{
  const run=await fixture(t)
  await run(`
    for _,bad in ipairs({'{',json.encode({version=1,ids={'../a'}}),json.encode({version=1,ids={'a','a'}})}) do
      files['scenes/index.v1.json']=bad
      assert(not pcall(SceneStore.list) and closed==0)
      assert(files['scenes/index.v1.json']==bad)
    end
    files['scenes/index.v1.json']=json.encode({version=1,ids={'intro','broken','other','missing'}})
    files['scenes/intro.json']=json.encode({scene=scene(),revision='old'})
    files['scenes/broken.json']='bad json'
    files['scenes/other.json']=files['scenes/intro.json']
    assert(#SceneStore.list()==1 and SceneStore.get('intro').revision=='old')
    assert(select(2,SceneStore.save(scene('broken'),''))=='storage')
    assert(files['scenes/broken.json']=='bad json')
    assert(SceneStore.save(scene('missing'),''))
    files['scenes/intro.json']=json.encode({scene=scene(),revision='manual'})
    assert(select(2,SceneStore.save(scene(),'old'))=='stale')
    assert(select(2,SceneStore.delete('intro','old'))=='stale')
    files['scenes/index.v1.json']=json.encode({version=1,ids={'intro'}})
    assert(select(2,SceneStore.save(scene('new'),''))=='stale')
  `)
  await run(read('server/storage.lua'))
  await run("assert(#SceneStore.list()==1 and SceneStore.get('intro').revision=='manual')")
})

test('file names stay private, portable and distinct from the index on both rename implementations',async t=>{
  const run=await fixture(t)
  await run(`
    posix=true
    for _,id in ipairs({'index','con','com1','id','lpt9','aux','prn','nul'}) do
      local r=assert(SceneStore.save(scene(id),''))
      assert(SceneStore.save(scene(id),r))
    end
    assert(files['scenes/index.json'] and files['scenes/index.v1.json'])
    assert(files['scenes/id.con.json'] and not files['scenes/con.json'])
    assert(not SceneStore.get('../secret'))
    assert(not SceneStore.delete('../secret','x'))
    assert(not SceneStore.save(scene('../secret'),''))
  `)
  await run(read('server/storage.lua'))
  await run("assert(#SceneStore.list()==8 and SceneStore.get('lpt9').scene.id=='lpt9')")
})

test('standalone ACE checks use the same permission keys as the server export', async t => {
  const run = await fixture(t)
  await run(`
    local rights=api.GetGamePermissions()
    assert(rights.edit.permission=='scene.edit' and rights.delete.permission=='scene.delete')
    assert(rights.play.permission=='scene.play' and not SceneConfig.Permissions)
    Config.Permissions.edit.permission='custom.edit'
    ace[1]['scene.edit']=true
    commands.scene(1,{})
    assert(last(1,'notice')[1]=='forbidden')
    advance(300)
    ace[1][api.GetGamePermissions().edit.permission]=true
    commands.scene(1,{})
    assert(last(1,'open')[1])
  `)
})

test('editor and delete permissions are distinct, bound to the session and rechecked', async t => {
  const run = await fixture(t)
  await run(`
    local cmd=commands.scene
    cmd(0,{}) assert(#clients==0)
    cmd(1,{}) assert(last(1,'notice')[1]=='forbidden')
    advance(300)
    ace[1]['scene.edit']=true
    cmd(1,{})
    local opened=last(1,'open')
    assert(not opened[3] and #opened[2]==0)
    local k,n=opened[1],#clients
    emit(2,'request',k,1,'save',{scene=scene(),revision=''})
    emit(1,'request','wrong',1,'save',{scene=scene(),revision=''})
    emit(1,'request',k,1.2,'save',{scene=scene(),revision=''})
    assert(#clients==n and not next(db) and not files['scenes/intro.json'])
    assert(request(1,k,'list',false).error=='invalid')
    assert(request(1,k,'load',{id='missing'}).error=='missing')
    local saved=request(1,k,'save',{scene=scene(),revision=''})
    assert(saved.ok and #saved.scenes==1)
    assert(request(1,k,'save',{scene=scene(),revision=saved.revision}).error=='busy')
    assert(request(1,k,'load',{id='intro'}).revision==saved.revision)
    assert(select(2,api.PlayScene(1,'intro'))=='busy')
    local deletion={id='intro',revision=saved.revision}
    advance(300)
    assert(request(1,k,'delete',deletion).error=='forbidden')
    advance(300)
    ace[1]['scene.delete']=true
    assert(request(1,k,'delete',deletion).ok and #api.ListScenes()==0)
    ace[1]['scene.edit']=false
    emit(1,'request',k,30,'list',{})
    assert(last(1,'close')[2]=='forbidden')
    ace[1]['scene.edit']=true
    cmd(1,{})
    local fresh=last(1,'open')[1]
    assert(fresh~=k)
    emit(1,'exit',k)
    assert(request(1,fresh,'list',{}).ok)
    emit(1,'exit',fresh)
    assert(select(2,api.PlayScene(1,'intro'))=='missing')
  `)
})

test('a concurrent edit cannot overwrite a newer revision or change a running take', async t => {
  const run = await fixture(t)
  await run(`
    local rev=assert(SceneStore.save(scene(),''))
    local _,run=api.PlayScene(3,'intro')
    local k={}
    for i=1,2 do
      ace[i]['scene.edit']=true
      commands.scene(i,{})
      k[i]=last(i,'open')[1]
      assert(request(i,k[i],'load',{id='intro'}).revision==rev)
    end
    local updated=scene()
    updated.duration=15000
    local saved=request(1,k[1],'save',{scene=updated,revision=rev})
    assert(saved.ok and saved.revision~=rev)
    assert(request(2,k[2],'save',{scene=scene(),revision=rev}).error=='stale')
    assert(request(2,k[2],'load',{id='intro'}).scene.duration==15000)
    emit(3,'startedAck',run)
    advance(3000)
    emit(3,'finishAck',run,'completed')
    finished(3,'intro','completed',run)
  `)
})

test('editor heartbeat only keeps the owning session alive, idle or revoked sessions close', async t => {
  const run = await fixture(t)
  await run(`
    SceneConfig.EditorIdleTimeout=15000
    local k={}
    for i=1,3 do
      ace[i]['scene.edit']=true
      commands.scene(i,{})
      k[i]=last(i,'open')[1]
    end
    ace[3]['scene.edit']=false
    advance(10000)
    assert(last(3,'close')[2]=='forbidden')
    emit(1,'editorActive',k[1])
    emit(2,'editorActive',k[1])
    advance(10000)
    assert(last(2,'close')[2]=='timeout')
    assert(request(1,k[1],'list',{}).ok)
    handlers.onResourceStop('other')
    assert(request(1,k[1],'list',{}).ok)
    handlers.onResourceStop('sn-scene')
    assert(last(1,'close')[2]=='closed')
  `)
})

test('self-service accepts only allowed scenes and never controls another player', async t => {
  const run = await fixture(t)
  await run(`
    local locked=scene()
    locked.skippable=false
    assert(SceneStore.save(locked,'') and SceneStore.save(scene('other'),''))
    assert(not net['sn-scene:play'] and not net['sn-scene:stop'] and not net['sn-scene:finished'])
    assert(select(2,api.PlayScene(-1,'intro'))=='player_missing')
    emit(1,'requestPlay','intro',2) assert(last(1,'notice')[1]=='forbidden')
    SceneConfig.PublicScenes.intro=true
    advance(300)
    emit(1,'requestPlay','intro',2)
    local k=last(1,'begin')[1]
    assert(api.IsPlaying(1) and not api.IsPlaying(2))
    assert(select(2,api.PlayScene(1,'other'))=='busy')
    advance(300)
    commands.scene(1,{'stop'}) assert(last(1,'notice')[1]=='forbidden')
    emit(1,'finishAck',k,'skipped')
    emit(2,'finishAck',k,'failed')
    emit(2,'startedAck',k)
    assert(api.IsPlaying(1) and #events==0)
    assert(not api.StopScene(1,'wrong-key'))
    assert(api.StopScene(1,k) and not api.StopScene(1,k))
    assert(last(1,'abort')[1]==k)
    finished(1,'intro','stopped',k)
    ace[2]['scene.play']=true
    commands.scene(2,{'play','other'})
    local k2=last(2,'begin')[1]
    assert(last(2,'begin')[2].id=='other')
    advance(300)
    commands.scene(2,{'stop'})
    finished(2,'other','stopped',k2)
  `)
})

test('only server resources can preload, with asset names scoped to one player and no playback rights',async t=>{
  const run=await fixture(t)
  await run(`
    assert(SceneStore.save(scene(),''))
    assert(not net['sn-scene:preload'] and not net['sn-scene:cancelPreload'])
    assert(select(2,api.PreloadScene(-1,'intro'))=='player_missing')
    assert(select(2,api.PreloadScene(1,'unknown'))=='missing')
    local ok,preload=api.PreloadScene(1,'intro')
    local payload=last(1,'preload')
    assert(ok and payload[1]==preload and not api.IsPlaying(1))
    assert(table.concat(payload[2],',')=='player_one,buzzard,0xABC123,player_zero,weapon_pistol')
    assert(#payload[3]==1 and payload[3][1]=='anim@wave' and not payload[4])
    assert(not api.CancelPreload(2,preload) and not api.CancelPreload(1,'wrong'))
    emit(1,'requestPlay','intro',preload)
    assert(last(1,'notice')[1]=='forbidden' and not api.IsPlaying(1))
    local yes,key=api.PlayScene(1,'intro',preload,2300)
    local options=last(1,'begin')[3]
    assert(yes and key~=preload and options.preload==preload and options.fadeMs==1500)
    assert(not api.CancelPreload(1,preload))
    assert(select(2,api.PreloadScene(1,'intro'))=='busy')
    emit(1,'startedAck',key)
    advance(3000)
    emit(1,'finishAck',key,'completed')
    finished(1,'intro','completed',key)
  `)
})

test('stale or deleted scenes cannot reuse a preload and replacements ignore old keys and timeouts',async t=>{
  const run=await fixture(t)
  await run(`
    local revision=assert(SceneStore.save(scene(),''))
    SceneConfig.PreloadTimeout=1000
    local _,old=api.PreloadScene(1,'intro')
    advance(750)
    local _,new=api.PreloadScene(1,'intro')
    advance(500)
    assert(new~=old and last(1,'preload')[1]==new and not api.CancelPreload(1,old))
    local edit=scene()
    edit.name='Updated'
    revision=assert(SceneStore.save(edit,revision))
    assert(api.PlayScene(1,'intro',new,250))
    local msg=last(1,'begin')
    assert(not msg[3].preload and msg[2].name=='Updated' and msg[3].fadeMs==250)
    api.StopScene(1)
    local _,late=api.PreloadScene(1,'intro')
    advance(1000)
    assert(last(1,'cancelPreload')[1]==late)
    assert(api.PlayScene(1,'intro',late))
    assert(not last(1,'begin')[3].preload)
    api.StopScene(1)
    local _,missing=api.PreloadScene(1,'intro')
    assert(SceneStore.delete('intro',revision))
    assert(select(2,api.PlayScene(1,'intro',missing))=='missing')
    assert(last(1,'cancelPreload')[1]==missing and not api.IsPlaying(1))
  `)
})

test('preloads are discarded on disconnect, owner stop, editor open and resource stop',async t=>{
  const run=await fixture(t)
  await run(`
    function GetInvokingResource() return 'creator' end
    assert(SceneStore.save(scene(),''))
    local _,old=api.PreloadScene(1,'intro')
    source=1 users[1]=false handlers.playerDropped() source=nil users[1]=true
    assert(not api.CancelPreload(1,old))
    local _,new=api.PreloadScene(1,'intro')
    handlers.onResourceStop('creator')
    assert(last(1,'cancelPreload')[1]==new)
    local _,opening=api.PreloadScene(1,'intro')
    ace[1]['scene.edit']=true
    commands.scene(1,{})
    assert(last(1,'open')[1] and not api.CancelPreload(1,opening))
    assert(select(2,api.PreloadScene(1,'intro'))=='busy')
    local _,other=api.PreloadScene(2,'intro')
    handlers.onResourceStop('sn-scene')
    assert(not api.CancelPreload(2,other))
    local n=#clients
    advance(SceneConfig.PreloadTimeout)
    assert(#events==0 and #clients==n)
  `)
})

test('playback acknowledges once per run, rejects impossible completion and ignores old timers', async t => {
  const run = await fixture(t)
  await run(`
    assert(SceneStore.save(scene(),''))
    local ok,k=api.PlayScene(1,'intro')
    assert(ok and last(1,'begin')[1]==k)
    emit(1,'finishAck',k,'completed')
    finished(1,'intro','interrupted',k)
    handlers['sn-scene:play'](1,'intro')
    local nextKey=last(1,'begin')[1]
    emit(1,'startedAck',k)
    emit(1,'finishAck',nextKey,'invalid')
    assert(#events==1)
    emit(1,'startedAck',nextKey)
    emit(1,'startedAck',nextKey)
    assert(#events==2 and events[2].name=='sn-scene:started' and events[2][3]==nextKey)
    advance(3000)
    emit(1,'finishAck',nextKey,'completed')
    emit(1,'finishAck',nextKey,'completed')
    finished(1,'intro','completed',nextKey)
    local _,third=api.PlayScene(1,'intro')
    emit(1,'startedAck',third)
    advance(5500)
    assert(api.IsPlaying(1))
    advance(2500)
    finished(1,'intro','timeout',third)
    assert(last(1,'abort')[1]==third)
    advance(40000)
    assert(#events==5)
  `)
})

test('timeouts, drop, rejoin and stop clean up only the intended runs', async t => {
  const run = await fixture(t)
  await run(`
    assert(SceneStore.save(scene(),''))
    local _,k=api.PlayScene(1,'intro')
    advance(SceneConfig.LoadTimeout+5000)
    finished(1,'intro','timeout',k)
    local _,old=api.PlayScene(1,'intro')
    local _,other=api.PlayScene(2,'intro')
    source=1 users[1]=false handlers.playerDropped() source=nil
    finished(1,'intro','disconnected',old)
    users[1]=true
    local _,fresh=api.PlayScene(1,'intro')
    emit(1,'finishAck',old,'failed')
    assert(fresh~=old and api.IsPlaying(1) and api.IsPlaying(2))
    emit(1,'finishAck',fresh,'skipped')
    finished(1,'intro','skipped',fresh)
    local dispatch=TriggerEvent
    function TriggerEvent(name,src,id,why,key)
      dispatch(name,src,id,why,key)
      if why=='resource_stop' then
        local ok,reason=api.PlayScene(src,id)
        assert(not ok and reason=='resource_stop')
      end
    end
    handlers.onResourceStop('sn-scene')
    finished(2,'intro','resource_stop',other)
    advance(40000)
    assert(#events==4)
  `)
})
