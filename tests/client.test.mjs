import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LuaFactory } from 'wasmoon'

const factory = new LuaFactory()
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
const scripts = ['config.lua','schema.lua','client/strings.lua','client/input.lua','client/preload.lua','client/stage.lua','client/timecycle.lua','client/environment.lua','client/main.lua'].map(read)

async function run(t, check) {
  const lua = await factory.createEngine({enableProxy:false})
  t.after(() => lua.global.close())
  await lua.doString(`
    now,threads,delays=0,{},{}
    net,handlers,api,routes,events,server,ui={},{},{},{},{},{},{}
    focused,visible,frozen,cam,hud,me=false,true,false,false,true,77
    created,removed=0,0
    function CreateThread(fn) table.insert(threads,coroutine.create(fn)) end
    function Wait(_) coroutine.yield() end
    function SetTimeout(ms,fn) table.insert(delays,{at=now+ms,fn=fn}) end
    function frame(ms)
      now=now+(ms or 16)
      local todo=threads
      threads={}
      for _,co in ipairs(todo) do
        local ok,err=coroutine.resume(co)
        assert(ok,err)
        if coroutine.status(co)~='dead' then table.insert(threads,co) end
      end
      for i=#delays,1,-1 do if now>=delays[i].at then table.remove(delays,i).fn() end end
    end
    function GetGameTimer() return now end
    SN={Debug={Warn=print,Error=print,Info=print,Fatal=print}}
    function GetCurrentResourceName() return 'sn-scene' end
    function GetResourceState() return 'started' end
    function PlayerPedId() return me end
    function PlayerId() return 1 end
    function GetEntityCoords() return {x=42,y=8,z=12} end
    function GetEntityHeading() return 1.5 end
    function GetEntityModel(e) return e+1 end
    function GetVehiclePedIsIn() return inCar and 1 or 0 end
    function IsEntityDead() return false end
    function DoesEntityExist() return true end
    function IsEntityFrozen() return frozen end
    function IsEntityVisible() return visible end
    function FreezeEntityPosition(e,b) assert(e==77) frozen=b end
    function SetEntityVisible(e,b) assert(e==77) visible=b end
    function IsGameplayCamRendering() return not cam end
    function SetNuiFocus(b,mouse) assert(b==mouse) focused=b end
    function IsNuiFocused() return focused end
    function SendNUIMessage(m) ui[m.action]=m.data end
    keymaps={}
    function RegisterRawKeymap(name,down,up,vk)
      assert(not keymaps[vk])
      keymaps[vk]={down=down,up=up}
    end
    function IsPauseMenuActive() return paused end
    function GetVimpMovementInput(vk) return false,0 end
    function RegisterNUICallback(n,f) routes[n]=f end
    function DisablePlayerFiring() end
    Citizen={InvokeNative=function(_,_,c) if c=='INPUT_ENTER' then blocked=true end end}
    json={encode=function() return '{}' end}
    function RegisterNetEvent(n,fn) net[n]=fn end
    function AddEventHandler(n,fn) handlers[n]=fn end
    function TriggerEvent(n,...) table.insert(events,{n,...}) end
    function TriggerServerEvent(n,...) table.insert(server,{n,...}) end
    exports=setmetatable({['sn-hud']={ToggleHud=function(_,b) hud=b end,GetTheme=function() return '#FFA807' end}},
      {__call=function(_,name,fn) api[name]=fn end})
    function receive(n,...) source=65535 net['sn-scene:'..n](...) source=nil end
    function nui(n,data)
      local reply
      routes[n](data or {},function(r) reply=r end)
      assert(reply and reply.ok,n..' rejected')
      return reply
    end
    function view() return {x=1,y=2,z=3,yaw=0,pitch=0,roll=0,fov=55} end
    function draft()
      local v=view()
      v.t=0
      return {id='scene_1',name='Test',version=1,duration=1200,cameras={v},actors={}}
    end
    function editor()
      nui('ready')
      receive('open','test',{},true)
      frame()
      assert(ui.loading==nil or not ui.loading.visible)
      assert(ui.open.point.x==42 and ui.open.canDelete and ui.open.accent=='#FFA807')
      assert(focused and frozen and not visible and not hud and api.IsEditing())
    end
    SceneCamera={
      open=function() assert(not focused) cam=true return {v=view(),handle=1001} end,
      close=function() cam=false end,
      current=function(c) return c.v end,
      set=function(c,v) c.v=v end,
      update=function(c,scene,t,resolve) lastTime=t c.v.x=t end,
      fly=function(c) c.v=view() c.v.x=100 return confirm end,
      place=function(c,p,e) assert(e==200) return {x=80,y=2,z=3,heading=.3},confirm end
    }
    SceneActors={
      new=function() created=created+1 return {} end,
      load=function(a,d)
        while loading do Wait(0) end
        if bad then return false,'model_failed' end
        return true
      end,
      clear=function(a) assert(not a.cleared) a.cleared=true removed=removed+1 end,
      get=function(a,id) return id=='obj' and 200 end,
      update=function(a,t) assert(not a.cleared) return true end,
      ghost=function(a,id,p) ghost=p return true end
    }
  `)
  for (const script of scripts) await lua.doString(script)
  await lua.doString(check)
}

const environment=`
  h,m,sec=9,20,37
  weather=129
  function GetClockHours() return h end
  function GetClockMinutes() return m end
  function GetClockSeconds() return sec end
  function SetClockTime(a,b,c) h,m,sec=a,b,c end
  function GetPrevWeatherTypeHashName() return weather end
  function GetHashKey(name) if name=='am_sunny' then return 456 end end
  function SetWeatherType(w) weather=w end
  function SetCamMotionBlurStrength(handle,value) assert(handle==1001) blur=value end
  d=draft()
  d.time={hour=19,minute=42}
  d.weather='am_sunny'
  d.effects={motionBlur=50,sepia=30,vignette=42}
  function checkLook()
    assert(h==19 and m==42 and sec==0 and weather==456 and blur==.5)
  end
  function restored()
    assert(h==9 and m==20 and sec==37 and weather==129)
    assert(not ui.effects or next(ui.effects)==nil)
  end
`

test('the scene clock drives both environment tracks in scrub, freecam and mid-shot preview',t=>run(t,environment+`
  editor()
  function GetHashKey(name) return name=='am_sunny' and 456 or 789 end
  function SetCurrWeatherState(a,b,f,update)
    assert(a==456 and b==789 and update)
    share=f
  end
  d.time={hour=23,minute=50}
  d.timeKeys={{t=1000,hour=0,minute=10}}
  d.weatherKeys={{t=1000,weather='am_rain'}}
  nui('stage',{scene=d,t=250}) frame() frame()
  assert(h==23 and m==55 and share==.25)
  nui('fly',{t=750,time=d.time,timeKeys=d.timeKeys,weather=d.weather,weatherKeys=d.weatherKeys})
  frame(150)
  assert(h==0 and m==5 and share==.75)
  confirm=true frame()
  nui('preview',{scene=d,t=500}) frame() frame()
  assert(math.abs(share-lastTime/1000)<.00001)
  frame(150)
  assert(h==0 and m>=3 and share>=.65 and math.abs(share-lastTime/1000)<.00001)
  frame(800)
  assert(focused and m==10 and weather==789)
  nui('stage',{scene=draft()})
  restored()
`))

test('editor holds its own weather and clock through seeking and preview, releases on new draft or close',t=>run(t,environment+`
  editor()
  nui('stage',{scene=d}) frame() frame()
  checkLook()
  nui('stage',{scene=d,t=650}) frame()
  assert(created==1)
  nui('fly',{time={hour=5,minute=1},effects={motionBlur=20}})
  assert(h==5 and m==1 and weather==129 and blur==.2)
  confirm=true frame()
  assert(focused)
  nui('preview',{scene=d,t=1000}) frame() frame() frame(210)
  assert(focused and api.IsEditing())
  checkLook()
  nui('stage',{scene=draft()})
  assert(blur==0)
  restored()
  nui('stage',{scene=d})
  checkLook()
  nui('close')
  restored()
`))

test('color grading survives late NUI ready and clears on skip, completion, load failure and stop',t=>run(t,environment+`
  for _,reason in ipairs({'skip','end','failure','stop'}) do
    bad=reason=='failure'
    receive('begin',reason,d)
    frame()
    checkLook()
    assert(ui.effects.sepia==30)
    ui.effects=nil
    nui('ready')
    assert(ui.effects.vignette==42)
    frame()
    if reason=='skip' then assert(api.StopScene())
    elseif reason=='end' then frame(1300)
    elseif reason=='stop' then handlers.onClientResourceStop('sn-scene')
    end
    assert(not api.IsPlaying())
    restored()
  end
`))

const timecycle=`
  d=draft()
  d.timecycle={enabled=true,fadeOutMs=200,keys={
    {t=0,modifier='ARCADE_TL_1',strength=1,blendMs=200},
    {t=300,modifier='0x8074D52B',strength=.4,blendMs=400},
    {t=800,modifier='-2139826901',strength=.8,blendMs=200}
  }}
  local index,level,sets,clears,writes,warns=-1,nil,0,0,0,0
  function SN.Debug.Warn() warns=warns+1 end
  function GetHashKey(name) if name=='ARCADE_TL_1' then return 0x125A960C end end
  function GetTimecycleModifierIndex() return index end
  function SetTimecycleModifier(n)
    sets=sets+1
    index=({[0x125A960C]=4579,[0x8074D52B]=3611})[n] or -1
  end
  function SetTimecycleModifierStrength(s)
    writes=writes+1
    level=s
  end
  function ClearTimecycleModifier() index,level,clears=-1,nil,clears+1 end
  function expect(i,s)
    assert(index==i,'index '..index..' expected '..i)
    assert(level==s or (level and s and math.abs(level-s)<.00001),'strength '..tostring(level))
  end
`

test('modifier strength follows the camera when editing, seeking backwards, flying and previewing',t=>run(t,timecycle+`
  editor()
  function seek(t) nui('stage',{scene=d,t=t}) end
  seek(0) expect(-1)
  seek(100) expect(4579,.5)
  frame(700) frame(100) seek(100)
  assert(sets==1 and writes==1)
  seek(200) expect(4579,1)
  seek(400) expect(4579,.5)
  seek(500) expect(-1)
  seek(600) expect(3611,.2)
  seek(700) expect(3611,.4)
  seek(900) expect(3611,.6)
  seek(1100) expect(3611,.4)
  assert(sets==2 and clears==1)
  seek(100) expect(4579,.5)
  nui('fly',{t=1100,duration=d.duration,timecycle=d.timecycle})
  frame(300) expect(3611,.4)
  confirm=true frame()
  nui('preview',{scene=d,t=400}) frame() frame(0)
  expect(4579,.5)
  frame(200) expect(3611,.2)
  frame(600) expect(-1)
  assert(focused and warns==0)
  seek(250) expect(4579,1)
  d.timecycle.enabled=false
  seek(250) expect(-1)
  d.timecycle.enabled=true
  seek(250) expect(4579,1)
  nui('stage',{scene=draft()}) expect(-1)
  seek(300) nui('close') expect(-1)
`))

test('explicit off, cuts, offset start, short scenes and bounded, non-overlapping fades',t=>run(t,timecycle+`
  editor()
  local track=d.timecycle
  track.keys={
    {t=100,modifier='2155140395',strength=.6,blendMs=0},
    {t=400,modifier='',strength=1,blendMs=200},
    {t=800,modifier='ARCADE_TL_1',strength=1,blendMs=2000}
  }
  track.fadeOutMs=2000
  function seek(t) nui('stage',{scene=d,t=t}) end
  seek(99) expect(-1)
  seek(100) expect(3611,.6)
  seek(500) expect(3611,.3)
  seek(600) expect(-1)
  seek(900) expect(4579,.5)
  seek(1000) expect(4579,1)
  seek(1100) expect(4579,.5)
  seek(1200) expect(-1)
  track.keys[1].blendMs=1000
  seek(250) expect(3611,.3)
  seek(400) expect(3611,.6)
  track.keys[2].blendMs=0
  seek(400) expect(-1)
  assert(warns==0)
`))

test('timecycle cleanup on stop, skip, failed casts, completion and subsequent sessions',t=>run(t,timecycle+`
  d.timecycle.keys[1].blendMs=0
  for _,reason in ipairs({'skip','end','failure','stop'}) do
    bad=reason=='failure'
    receive('begin',reason,d)
    frame() expect(4579,1)
    frame()
    if reason=='skip' then assert(api.StopScene())
    elseif reason=='end' then frame(1300)
    elseif reason=='stop' then handlers.onClientResourceStop('sn-scene')
    end
    assert(not api.IsPlaying())
    expect(-1)
  end
  assert(clears==4)
`))

test('the game blends once in real time, compensates for strength, and accepts an early native handoff',t=>run(t,timecycle+`
  local calls,seconds=0,nil
  function SetTransitionTimecycleModifier(target,duration)
    calls=calls+1
    assert(target==0x8074D52B and index==4579)
    seconds=duration
  end
  local env,s=SceneEnvironment,{mode='play'}
  env.apply(s,d,200)
  env.update(s,300,300)
  assert(calls==1 and math.abs(seconds-1)<.00001)
  env.update(s,500,500)
  expect(4579,.7)
  index=3611
  env.update(s,684,684)
  expect(3611,.4)
  env.update(s,687,687)
  expect(3611,.4)
  env.update(s,700,700)
  env.update(s,900,900)
  expect(3611,.6)
  assert(calls==1 and warns==0)
  env.clear(s)
  expect(-1)
  d.timecycle.keys[1].strength=.4
  d.timecycle.keys[2].strength=1
  env.apply(s,d,200)
  env.update(s,310,310)
  assert(calls==2 and math.abs(seconds-.156)<.00001)
  env.update(s,505,505)
  expect(4579,.85)
  env.update(s,700,700) -- engine clock still on A, scene clock forces B
  expect(3611,1)
  env.clear(s)
  expect(-1)
`))

test('native transitions cannot outlive an abort or overwrite a foreign modifier',t=>run(t,timecycle+`
  local starts=0
  function SetTransitionTimecycleModifier() starts=starts+1 end
  local env,s=SceneEnvironment,{mode='preview'}
  for _,current in ipairs({4579,3611,913}) do
    index=-1
    env.apply(s,d,200)
    env.update(s,300,300)
    index=current
    env.clear(s)
    assert(index==(current==913 and 913 or -1))
  end
  assert(starts==3)
  index=-1
  s.mode='edit'
  env.apply(s,d,200)
  env.update(s,350,350)
  env.update(s,500,500)
  expect(-1)
  assert(starts==3)
  s.mode='preview'
  env.apply(s,d,600) -- starting mid-blend must not restart it
  env.update(s,650,650)
  assert(starts==3)
  env.apply(s,d,250)
  env.update(s,330,330)
  assert(starts==4)
  s.mode='edit'
  env.update(s,550,500)
  expect(-1)
  assert(warns==0)
`))

test('a held effect recovers after a streaming reset but leaves a foreign slot alone',t=>run(t,timecycle+`
  editor()
  nui('stage',{scene=d,t=200}) frame()
  expect(4579,1)
  index=-1
  frame(600) assert(sets==1)
  frame(160) expect(4579,1) assert(sets==2)
  index=912
  frame(800) frame(800)
  assert(sets==2 and index==912 and warns==1)
  nui('close')
  assert(index==912 and clears==0)
`))

test('foreign modifiers are never cleared and failures cannot interrupt other tracks',t=>run(t,timecycle+`
  editor()
  index=912
  function seek(t) nui('stage',{scene=d,t=t}) end
  seek(120) seek(200) frame()
  assert(ui.error.error=='timecycle_busy')
  assert(index==912 and sets==0 and clears==0 and warns==1)
  index=-1
  seek(150) expect(4579,.84375)
  index=399
  nui('stage',{scene=draft()})
  assert(index==399 and clears==0)
  index=-1
  d.timecycle.keys[1].modifier='0xF123'
  seek(200) seek(250) frame()
  assert(ui.error.error=='timecycle_unknown')
  assert(index==-1 and sets==2 and warns==2)
  seek(700) expect(3611,.4)
  function SetTimecycleModifierStrength() error('missing native') end
  seek(900) expect(-1)
  SetTimecycleModifier=nil
  seek(700) frame() frame()
  assert(ui.error.error=='timecycle_unavailable')
  assert(warns==4 and api.IsEditing())
  nui('close')
`))

const media=`
  SceneConfig.Music={
    intro={file='My Intro-2.0.ogg',label='Intro'},
    arrival={file='Arrival.mp3',label='Ankunft'},
    outro={file='_short.wav'},
    bad={file='../outside.mp3'},url={file='https://invalid'},caps={file='Track.MP3'},
    invalid={file='t..t.ogg'},file={file='cover.jpg'},['bad id']={file='A.mp3'},
  }
  d=draft()
  d.music={startMs=0,endMs=1200,fadeInMs=50,fadeOutMs=150,volume=55,offsetMs=100,
    track='intro',file='not-allowed.ogg'}
  d.titles={{startMs=500,endMs=1200,fadeInMs=50,fadeOutMs=200,position='top',title='[Test](#197aaa)'}}
`

const logo=`
  d=draft()
  d.logos={{file='SN Logo.webp',position='top',align='center',size=18,color='#FFFFFF',frame='corners',
    effect='zoom',startMs=0,endMs=1200,fadeInMs=150,fadeOutMs=150}}
`

test('logos use local suggestions and travel with fonts in a preview, with no soundtrack required',t=>run(t,logo+`
  SceneConfig.Logos={'SN Logo.webp','../outside.jpg','SN Logo.webp','icon.png','logo.exe','broken/one.jpg'}
  editor()
  assert(#ui.open.logoFiles==2 and ui.open.logoFiles[1]=='SN Logo.webp' and ui.open.logoFiles[2]=='icon.png')
  d.titles={{startMs=0,endMs=1200,fadeInMs=50,fadeOutMs=200,position='center',title='Title',
    font='unbounded',subtitle='Subtitle',subtitleFont='dafoe'}}
  nui('preview',{scene=d,t=650}) frame() frame(0)
  assert(ui.media.t==650 and ui.media.logos[1].file=='SN Logo.webp' and ui.media.logos[1].effect=='zoom')
  assert(ui.media.titles[1].font=='unbounded' and ui.media.titles[1].subtitleFont=='dafoe' and not ui.media.music)
  keymaps[27].down() frame()
  assert(focused and ui.mediaStop)
`))

test('a logo alone starts the media clock and is released on exit without a catalog entry',t=>run(t,logo+`
  SceneConfig.Logos=nil
  receive('begin','brand',d) frame() frame()
  assert(ui.media.t==0 and ui.media.logos[1].file=='SN Logo.webp' and not ui.media.titles)
  frame(1000)
  assert(ui.mediaSync.t==1000 and not ui.mediaSync.logos)
  nui('ready')
  assert(ui.media.t==1000 and ui.media.logos[1].frame=='corners')
  assert(api.StopScene() and ui.mediaStop)
`))

test('editor offers safe local tracks and starts cues only on the first drawn preview frame', t=>run(t,media+`
  editor()
  local tracks=ui.open.tracks
  assert(#tracks==3 and tracks[1].id=='arrival' and tracks[2].id=='intro' and tracks[3].label=='outro')
  nui('stage',{scene=d,t=650}) frame() frame()
  assert(not ui.media)
  loading=true
  nui('preview',{scene=d,t=650}) frame() frame(2100)
  assert(not ui.media)
  loading=false frame() frame(0)
  assert(ui.media.t==650 and ui.media.file=='My Intro-2.0.ogg' and ui.media.music.volume==55)
  assert(not ui.media.music.file and ui.media.titles[1].title=='[Test](#197aaa)')
  frame(100) nui('ready')
  assert(ui.media.t==750)
  keymaps[27].down() frame()
  assert(focused and ui.mediaStop)
  keymaps[27].up()
  ui.media,ui.mediaStop=nil,nil
  nui('preview',{scene=d}) frame() frame(0)
  assert(ui.media.t==0)
  frame(1200)
  assert(focused and ui.mediaStop)
  nui('close')
`))

test('optional shared audio plays once, keeps titles separate, synchronizes and stops on exit',t=>run(t,media+`
  local plays,stops=0,0
  exports['sn-audio']={
    PlayTimed=function(_,path,cue,t)
      assert(path=='music/My Intro-2.0.ogg' and cue.volume==55 and t==0)
      plays=plays+1
      return 'audio-'..plays
    end,
    Sync=function(_,id,t) assert(id=='audio-1' and t==1000) synced=t return true end,
    Stop=function(_,id) assert(id=='audio-1') stops=stops+1 end,
  }
  receive('begin','timed',d) frame() frame()
  assert(plays==1 and ui.media.titles and not ui.media.music)
  nui('ready')
  assert(plays==1 and not ui.media.music)
  frame(1000)
  assert(synced==1000)
  assert(api.StopScene() and stops==1)
  receive('begin','replay',d) frame() frame()
  assert(plays==2)
  handlers['sn-audio:ended']('audio-1','error','sn-scene','music_output')
  assert(not ui.mediaError)
  handlers['sn-audio:ended']('audio-2','error','sn-scene','music_output')
  assert(ui.mediaError.code=='music_output')
  assert(api.StopScene() and stops==1)
`))

test('media follows scene time across loading, late ready, correction and all session exits', t=>run(t,media+`
  for _,reason in ipairs({'skip','end','stop','abort','interrupt','error'}) do
    me=77
    ui={}
    loading=true
    receive('begin',reason,d)
    frame() frame(3000)
    assert(not ui.media)
    loading=false frame()
    assert(ui.media.t==0)
    frame(999)
    assert(ui.media.t==0 and not ui.mediaSync)
    frame(1)
    assert(ui.mediaSync.t==1000 and not ui.mediaSync.titles and not ui.mediaSync.music)
    frame(25) nui('ready')
    assert(ui.media.t==1025 and ui.media.file=='My Intro-2.0.ogg')
    if reason=='skip' then assert(api.StopScene())
    elseif reason=='end' then frame(175)
    elseif reason=='stop' then handlers.onClientResourceStop('sn-scene')
    elseif reason=='abort' then receive('abort',reason,'stopped')
    elseif reason=='interrupt' then me=78 frame()
    else SceneActors.update=function() return false,'actor_lost' end frame() end
    assert(ui.mediaStop and not api.IsPlaying())
    ui={} nui('ready') frame()
    assert(not ui.media and not ui.mediaSync)
  end
`))

test('missing files cannot use a scene-supplied path, old scenes do not send media messages', t=>run(t,media+`
  d.music.track='bad'
  receive('begin','removed',d) frame() frame()
  assert(ui.media.titles and not ui.media.file)
  assert(api.StopScene())
  ui={}
  receive('begin','old',draft()) frame() frame() frame(1010) nui('ready') frame(200)
  assert(not ui.media and not ui.mediaSync and not ui.mediaStop)
`))

const preloadAssets=`
  requested,freed,dictRequests,dictFrees={},{},0,0
  function GetModelKey(name) return ({car=42,known=55,actor=66})[name] end
  function HasModelLoaded(key) return key==55 end
  function RequestModel(key,flag)
    if flag==false then requested[key]=(requested[key] or 0)+1 end
    if key==99 then return false end
  end
  function SetModelAsNoLongerNeeded(key) freed[key]=(freed[key] or 0)+1 end
  function GetHashKey(name) return name=='idle' and 73 or 0 end
  function RequestAnimDict(key) if key==73 then dictRequests=dictRequests+1 end end
  function RemoveAnimDict(key) if key==73 then dictFrees=dictFrees+1 end end
`

test('preloads only server assets, keeps the creator intact and transfers each request exactly once',t=>run(t,preloadAssets+`
  focused=true
  source=42 net['sn-scene:preload']('fake',{'car'},{'idle'})
  frame() assert(not next(requested) and dictRequests==0)
  receive('preload','x',{'car','0x2a','known','actor','99','0xFBF1DAE41545B75D'},{'idle','73'})
  frame() frame()
  assert(requested[42]==1 and requested[66]==1 and not requested[55] and requested[0xFBF1DAE41545B75D]==1)
  assert(dictRequests==1 and not next(freed) and dictFrees==0)
  assert(not cam and focused and visible and not frozen and hud and created==0)
  assert(not api.IsPlaying() and not api.IsEditing() and not next(ui) and not next(events) and not next(server))
  local clear=SceneActors.clear
  function SceneActors.clear(a)
    for dict in pairs(a.dicts) do RemoveAnimDict(dict) end
    clear(a)
  end
  function SceneActors.load(a,scene)
    assert(a.dicts[73] and scene.id=='scene_1' and not next(freed))
    return true
  end
  focused=false
  receive('begin','run',draft(),{preload='x'})
  receive('cancelPreload','x')
  frame() frame()
  assert(api.IsPlaying() and freed[42]==1 and freed[66]==1 and freed[0xFBF1DAE41545B75D]==1)
  assert(not freed[55] and not freed[99] and dictFrees==0)
  frame(1200) frame(SceneConfig.PreloadTimeout)
  assert(dictFrees==1 and freed[42]==1 and not api.IsPlaying())
`))

test('replaced, cancelled, expired, mismatched and interrupted preloads never leak into a later session',t=>run(t,preloadAssets+`
  SceneConfig.PreloadTimeout=200
  receive('preload','a',{'car','known','car','car','actor'},{'idle'})
  frame()
  receive('preload','b',{'actor'},{'idle'})
  receive('cancelPreload','a')
  frame()
  assert(freed[42]==1 and requested[66]==1 and dictRequests==1 and not freed[66])
  receive('cancelPreload','b')
  assert(freed[66]==1 and dictFrees==1)
  receive('preload','c',{'car'},{'idle'})
  frame(200)
  assert(freed[42]==2 and dictFrees==2)
  receive('preload','d',{'car'},{}) frame()
  receive('begin','cold',draft(),{preload='other'})
  assert(freed[42]==3 and api.IsPlaying())
  receive('abort','cold','stopped')
  receive('preload','e',{'car'},{'idle'}) frame()
  receive('begin','cancel',draft(),{preload='e'})
  receive('abort','cancel','stopped')
  assert(freed[42]==4 and dictFrees==3)
  receive('preload','f',{'car'},{'idle'}) frame()
  handlers.onClientResourceStop('sn-scene')
  frame(500)
  assert(freed[42]==5 and dictFrees==4 and not cam and not frozen)
`))

test('handoff announces a fade before completion and returns the actual final camera after cleanup',t=>run(t,`
  local dispatch=TriggerEvent
  function TriggerEvent(n,...)
    if n=='sn-scene:ending' then assert(cam and api.IsPlaying() and frozen and not visible) end
    if n=='sn-scene:finished' then assert(not cam and not api.IsPlaying() and not frozen and visible) end
    dispatch(n,...)
  end
  receive('begin','flow',draft(),{fadeMs=300})
  frame() frame() frame(899)
  assert(#events==1)
  frame(1)
  assert(events[2][1]=='sn-scene:ending' and events[2][2]=='scene_1' and events[2][3]=='completed')
  assert(events[2][4]=='flow' and events[2][5].x==900 and cam)
  frame(150)
  assert(#events==2 and lastTime==1050 and not api.StopScene('flow'))
  frame(150)
  assert(#events==3 and events[3][1]=='sn-scene:finished' and events[3][3]=='completed')
  assert(events[3][4]=='flow' and events[3][5].x==1200 and events[3][5].fov==55)
  assert(server[#server][1]=='sn-scene:finishAck' and server[#server][3]=='completed')
`))

test('skipping holds the last shot for the configured fade while aborts and load failures release immediately',t=>run(t,`
  receive('begin','skip',draft(),{fadeMs=300})
  frame() frame() frame(175)
  assert(api.StopScene('skip') and not api.StopScene('skip'))
  assert(events[2][1]=='sn-scene:ending' and events[2][3]=='skipped')
  frame(299)
  assert(cam and api.IsPlaying() and #events==2 and lastTime==175)
  frame(1)
  assert(not cam and #events==3 and events[3][3]=='skipped' and events[3][5].x==175)
  receive('begin','abort',draft(),{fadeMs=300})
  frame() frame() frame(940)
  receive('abort','abort','stopped')
  frame(1000)
  assert(not cam and #events==6 and events[6][3]=='stopped')
  bad=true
  receive('begin','failed',draft(),{fadeMs=300})
  frame() frame()
  assert(not cam and #events==7 and events[7][3]=='failed' and not events[7][5])
`))

test('plays only server-authorized runs, starts after loading, completes once and restores the player', t => run(t,`
  assert(api.PlayScene('scene_1') and server[1][1]=='sn-scene:requestPlay')
  source=42 net['sn-scene:begin']('fake',draft())
  assert(not api.IsPlaying())
  loading=true
  receive('begin','run',draft())
  frame() frame(1300)
  assert(ui.loading.visible)
  assert(not focused and not visible and frozen and cam and not hud and blocked and #events==0)
  loading=false frame()
  assert(events[1][1]=='sn-scene:started' and events[1][2]=='scene_1' and events[1][3]=='run')
  assert(not ui.loading.visible)
  assert(lastTime==0 and server[2][1]=='sn-scene:startedAck')
  frame(1199) assert(api.IsPlaying())
  frame(1)
  receive('abort','run','timeout')
  assert(#events==2 and events[2][1]=='sn-scene:finished' and events[2][3]=='completed' and events[2][4]=='run')
  assert(server[3][1]=='sn-scene:finishAck' and server[3][3]=='completed')
  assert(not api.IsPlaying() and visible and not frozen and not cam and hud and created==removed)
`))

test('freecam, preview, placement and Esc resume the same editor without lifecycle events',t => run(t,`
  editor()
  local d=draft()
  d.actors={{id='obj',kind='prop',model='box',x=0,y=0,z=0}}
  nui('stage',{scene=d,t=600,view=true}) frame() frame()
  assert(lastTime==600)
  nui('stage',{scene=d,t=700,view=true}) frame()
  assert(lastTime==700 and created==1)
  nui('fly') confirm=true frame()
  assert(ui.resume.camera.x==100 and not ui.resume.cancelled and focused)
  nui('place',{scene=d,id='obj'}) frame() frame()
  assert(ghost.x==80 and ui.resume.pose.x==80 and focused and removed==created)
  nui('preview',{scene=d,t=300}) frame() frame()
  assert(not focused and lastTime==300)
  frame(900)
  assert(focused and not ui.resume.cancelled and ui.resume.camera.x==100 and created==removed)
  nui('preview',{scene=d}) frame() keymaps[27].down() frame()
  assert(ui.resume.cancelled and focused and created==removed)
  nui('close')
  assert(#events==0 and not api.IsEditing() and not cam and not focused and visible and not frozen)
`))

test('stale loaders and failed actors leave the editor recoverable, late replies cannot reopen it',t => run(t,`
  editor()
  loading=true nui('stage',{scene=draft()}) frame()
  local d=draft()
  d.actors={{id='obj',kind='prop',model='missing',x=0,y=0,z=0}}
  nui('stage',{scene=d}) loading=false bad=true frame() frame()
  assert(ui.error.error=='model_failed' and created==removed and focused)
  bad=false
  nui('stage',{scene=draft()}) frame() frame()
  local count=0
  routes.save({scene=draft(),revision=''},function(r) count=count+1 assert(not r.ok) end)
  local seq=server[#server][3]
  receive('close','test','closed')
  receive('result','test',seq,{ok=true}) frame(10000)
  assert(count==1 and not cam and created==removed and #events==0)
`))

test('skippable, forced, interrupted, busy and stopped sessions restore preexisting states',t=>run(t,`
  visible=false frozen=true
  receive('begin','a',draft()) frame() frame() keymaps[27].down() frame()
  assert(events[#events][3]=='skipped' and not visible and frozen and hud)
  local d=draft() d.skippable=false
  keymaps[27].up() receive('begin','b',d) frame() frame() keymaps[27].down() frame()
  assert(api.IsPlaying() and not api.StopScene('b'))
  receive('abort','a','stopped') assert(api.IsPlaying())
  receive('abort','b','stopped') assert(events[#events][3]=='stopped' and not cam)
  inCar=true receive('begin','c',d) frame(3010) assert(events[#events][3]=='busy')
  inCar=false receive('begin','d',d) frame() me=78 frame()
  assert(events[#events][3]=='interrupted' and not cam)
  me=77 receive('begin','e',d) frame()
  handlers.onClientResourceStop('sn-scene')
  assert(events[#events][3]=='resource_stop' and not cam and created==removed)
`))

test('timeout, model errors, self-skip, editor reopen and RPC callbacks close exactly once',t=>run(t,`
  loading=true receive('begin','t',draft()) frame() frame(31000)
  assert(events[#events][3]=='timeout' and visible and not cam and not ui.loading.visible)
  loading=false bad=true receive('begin','x',draft()) frame() frame() frame()
  assert(events[#events][3]=='failed' and not api.IsPlaying())
  bad=false receive('begin','y',draft()) frame() assert(api.StopScene('y'))
  assert(events[#events][3]=='skipped' and not api.StopScene())
  editor()
  local count=0
  routes.list({}, function(r) count=count+1 assert(r.error=='timeout') end)
  frame(9010)
  assert(count==1)
  nui('close') editor()
  assert(focused and api.IsEditing())
  nui('close') assert(not focused and created==removed)
`))

test('editor ignores stale Escape, catches a fast tap in flight and can preview again',t=>run(t,`
  editor()
  keymaps[27].down()
  nui('fly') frame()
  keymaps[27].up() frame()
  assert(not focused and api.IsEditing())
  keymaps[27].down() keymaps[27].up() frame()
  assert(ui.resume.cancelled and focused)
  nui('preview',{scene=draft()}) frame() frame()
  frame(1200)
  assert(focused and not ui.resume.cancelled and #events==0)
  nui('close')
`))
