import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LuaFactory } from 'wasmoon'
const factory = new LuaFactory()
const input = readFileSync(new URL('../client/input.lua', import.meta.url), 'utf8')
const camera = readFileSync(new URL('../client/camera.lua', import.meta.url), 'utf8')

async function fixture(t, raw = false) {
  const lua = await factory.createEngine({ enableProxy: false })
  t.after(() => lua.global.close())
  await lua.doString(`
    now, frame, renders, shakes, cleared, destroyed = 0,1,0,0,0,0
    keys,taps,bound={}, {}, {}
    local p={x=10,y=20,z=30}
    local rot={x=-math.pi/6,y=0,z=math.pi/2}
    local gameplay={x=0,y=0,z=0}
    function near(a,b) assert(math.abs(a-b)<.00001,tostring(a)..' ~= '..tostring(b)) end
    function IsGameplayCamRendering() return not rendering end
    function GetFinalRenderedCamCoord() return p end
    function GetFinalRenderedCamRot(order) assert(order==2) return rot end
    function GetFinalRenderedCamFov() return math.rad(60) end
    function GetGameplayCamRot() return gameplay end
    function GetGameplayCamRelativeHeading() return 0 end
    function GetGameplayCamRelativePitch() return 0 end
    function turn(x,y) gameplay.z=gameplay.z+math.rad(x) gameplay.x=gameplay.x+math.rad(y) end
    function CreateCameraWithParams(hash,x,y,z,pitch,roll,yaw,fov,active,order)
      assert(hash==0x019286A9 and order==2 and active==false)
      near(x,p.x) near(y,p.y) near(z,p.z) near(pitch,rot.x) near(yaw,rot.z) near(fov,60)
      exists=true
      return 123
    end
    function GetGameTimer() return now end
    function GetFrameCount() return frame end
    function DoesCamExist(h) return h==123 and exists end
    function IsCamRendering(h) return rendering==h end
    function RenderScriptCams(enable) rendering=enable and 123 or nil renders=renders+1 end
    function SetCamActive(h,on) assert(h==123) end
    function SetFocusPosAndVel(x,y,z) assert(not fail) focus={x=x,y=y,z=z} end
    function ClearFocus() cleared=cleared+1 focus=nil end
    function DestroyCam(h) assert(h==123) destroyed=destroyed+1 exists=false end
    function SetCamCoord(h,x,y,z) assert(h==123) p={x=x,y=y,z=z} end
    function SetCamRot(h,pitch,roll,yaw,order) assert(h==123 and order==2) rot={x=pitch,y=roll,z=yaw} end
    function SetCamFov(h,fov) assert(h==123) lens=fov end
    function DoesEntityExist(id) return id==42 end
    function resolve(id) if id=='plane' and not missing then return 42 end end
    actorX=100
    function GetOffsetFromEntityInWorldCoords(entity,x,y,z)
      assert(entity==42)
      -- Aircraft heading at 90 degrees, world offset must rotate along with it.
      return {x=actorX-y,y=5+x,z=80+z}
    end
    function shot(t,x,y,z,yaw)
      return {x=x,y=y,z=z,yaw=yaw,pitch=0,roll=0,fov=60,t=t,mode='fixed',look='rotation'}
    end
    function RegisterRawKeymap(name,down,up,vk)
      assert(not bound[vk])
      bound[vk]={down=down,up=up}
    end
    function press(vk) keys[vk]=true bound[vk].down() end
    function release(vk) keys[vk]=nil bound[vk].up() end
    function GetVimpMovementInput(vk) assert(bound[vk]) return keys[vk], taps[vk] or 0 end
    function IsNuiFocused() return focused end
    function IsPauseMenuActive() return paused end
    function IsControlJustPressed(_,key) return key==wheel end
    function PlayerId() return 1 end
    function PlayerPedId() return 2 end
    function DisablePlayerFiring(id,v) assert(id==1 and v) end
    Citizen={
      InvokeNative=function(_,_,action) assert(type(action)=='string') end,
      PointerValueEntity=function() return 'entity' end,
      PointerValueInt=function() return 'int' end,
      PointerValueVector=function() return 'vec' end
    }
    function StartExpensiveSynchronousShapeTestLosProbe(x,y,z,ex,ey,ez,flags,ignore,options)
      near((ex-x)^2+(ey-y)^2+(ez-z)^2,120^2)
      assert(flags==-1 and options==7)
      ignored=ignore return 5
    end
    function GetShapeTestResult(ray,hit,a,b,e,flag)
      assert(ray==5 and hit=='int' and a=='vec' and b=='vec' and e=='entity' and flag==false)
      return 2,not miss,{x=1,y=4,z=9},{z=normal or 1},target or 0
    end
    function GetEntityModel(id) return 88 end
    function GetModelDimensions(id) assert(id==88) return {z=-.75},{z=.75} end
    function tick() frame=frame+1 now=now+50 end
  `)
  if (raw) await lua.doString('GetVimpMovementInput=nil')
  await lua.doString(input)
  await lua.doString('SceneInput.enable(true)')
  await lua.doString(camera)
  await lua.doString('C=SceneCamera c=assert(C.open())')
  return script => lua.doString(script)
}

test('open, capture, heartbeat, restore and release only the owned camera', async t => {
  const run = await fixture(t)
  await run(`
    local view=C.current(c)
    near(view.pitch,-30) near(view.yaw,90) near(view.fov,60)
    view.x=30
    assert(c.view.x==10 and renders==1)
    C.set(c,view)
    near(focus.x,30)
    C.set(c,view)
    assert(renders==3)
    local other,err=C.open()
    assert(other==nil and err=='camera_unavailable')
    C.close(c) C.close(c)
    assert(not rendering and cleared==1 and destroyed==1)
    fail=true
    assert(not C.open() and destroyed==2 and not rendering)
    fail=false
    c=assert(C.open())
    rendering=456
    C.close(c)
    assert(rendering==456 and destroyed==3 and cleared==1)
  `)
})

test('camera sequence eases, takes the short yaw path and performs an instantaneous cut', async t => {
  const run = await fixture(t)
  await run(`
    local a,b,d=shot(0,0,0,0,170),shot(1000,10,20,30,-170),shot(2000,44,55,66,45)
    a.ease='smooth' b.ease='hold' b.fov=80
    local scene={cameras={a,b,d}}
    C.update(c,scene,250,resolve) near(c.view.x,1.5625)
    C.update(c,scene,500,resolve)
    near(c.view.x,5) near(math.abs(c.view.yaw),180) near(lens,70)
    C.update(c,scene,1999,resolve) near(c.view.x,10)
    C.update(c,scene,2000,resolve) near(c.view.x,44)
    C.update(c,scene,5000,resolve) near(c.view.z,66)
    a.ease='linear'
    C.update(c,scene,250,resolve) near(c.view.x,2.5)
    assert(a.yaw==170 and b.fov==80)
  `)
})

test('orbit is relative to key time, can run backwards, and blends radii without crossing the subject',async t=>{
  const run=await fixture(t)
  await run(`
    local fixed=shot(0,0,0,0,0)
    fixed.ease='hold'
    local a=shot(1000,3,2,1,0)
    a.mode,a.look,a.ease='orbit','point','hold'
    a.orbit={angle=0,speed=90,height=3,radius=4}
    a.point={x=10,y=20,z=30}
    local b=shot(3000,0,0,0,0)
    b.mode,b.look,b.point,b.ease='orbit','point',a.point,'hold'
    b.orbit={angle=180,speed=-90,height=1,radius=6}
    local scene={cameras={fixed,a,b}}
    C.update(c,scene,999,resolve) near(c.view.x,0)
    C.update(c,scene,1000,resolve) near(c.view.x,10) near(c.view.y,16) near(c.view.z,33)
    near(c.view.pitch,-math.deg(math.atan(3,4)))
    C.update(c,scene,2000,resolve) near(c.view.x,14) near(c.view.y,20) near(c.view.yaw,90)
    C.update(c,scene,3000,resolve) near(c.view.x,10) near(c.view.y,26)
    C.update(c,scene,4000,resolve) near(c.view.x,16) near(c.view.y,20)
    a.ease='linear'
    C.update(c,scene,2000,resolve) near(c.view.x,15) near(c.view.y,20) near(c.view.z,32)
  `)
})

test('orbit follows the resolved actor and local offset, and tolerates a disappearing subject',async t=>{
  const run=await fixture(t)
  await run(`
    local a=shot(0,1,2,3,0)
    a.mode,a.look,a.target,a.ease='orbit','actor','plane','hold'
    a.orbit={angle=0,speed=-90,height=-1,radius=4}
    a.point={x=1,y=2,z=3}
    local scene={cameras={a}}
    C.update(c,scene,0,resolve) near(c.view.x,98) near(c.view.y,2) near(c.view.z,82)
    actorX=104
    C.update(c,scene,1000,resolve) near(c.view.x,98) near(c.view.y,6) near(c.view.yaw,-90)
    missing=true C.update(c,scene,1500,resolve) near(c.view.x,1)
    missing=false C.update(c,scene,2000,resolve) near(c.view.x,102) near(c.view.y,10)
  `)
})

test('world targets stay centered, actor offsets rotate, follow dampens and scrubbing resets', async t => {
  const run = await fixture(t)
  await run(`
    local a,b=shot(0,0,0,2,0),shot(1000,20,0,2,0)
    local scene={cameras={a,b}}
    a.ease='linear'
    a.look,b.look='point','point'
    a.point={x=10,y=5,z=2} b.point=a.point
    C.update(c,scene,250,resolve) near(c.view.yaw,-45)
    a.mode,a.actor,a.offset='attach','plane',{x=2,y=-10,z=1}
    a.look,a.target,a.point='actor','plane',{x=2,y=0,z=1}
    scene.cameras={a}
    C.update(c,scene,0,resolve)
    near(c.view.x,110) near(c.view.y,7) near(c.view.z,81) near(c.view.yaw,90)
    a.mode='follow' C.update(c,scene,0,resolve)
    actorX=200 C.update(c,scene,160,resolve)
    near(c.view.x,210-100/math.exp(1))
    C.update(c,scene,120,resolve) near(c.view.x,210)
    missing=true C.update(c,scene,130,resolve) near(c.view.x,0)
    missing=false C.update(c,scene,140,resolve) near(c.view.x,210)
    a.shake=1
    C.update(c,scene,170,resolve) local prev=c.view.pitch
    C.update(c,scene,200,resolve) assert(prev~=c.view.pitch)
    C.update(c,scene,170,resolve) near(prev,c.view.pitch)
    C.set(c,shot(0,1,2,3,4))
    near(c.view.pitch,0) near(c.view.roll,0)
  `)
})

for (const raw of [false,true]) test('flight ignores menu input, samples mouse once per frame and confirms on release '+(raw?'raw':'beta'), async t => {
  const run = await fixture(t,raw)
  await run(`
    C.set(c,shot(0,0,0,0,0))
    focused=true press(0x57) press(0x10)
    assert(not C.fly(c,.05)) near(c.view.y,0)
    release(0x57) release(0x10) focused=false press(0x57) press(0x10) tick() C.fly(c,.05)
    C.fly(c,.05) near(c.view.y,2.4)
    turn(9,8) release(0x57) release(0x10) tick() C.fly(c,.05)
    near(c.view.pitch,8) near(c.view.yaw,9)
    taps={[0x57]=10} tick() C.fly(c,.05)
    if GetVimpMovementInput then near(c.view.y,2.4+.12*math.cos(math.rad(9))*math.cos(math.rad(8))) end
    taps={} press(0x0D) tick() assert(not C.fly(c,.05))
    tick() assert(not C.fly(c,.05))
    release(0x0D) tick() assert(C.fly(c,.05))
    exists=false tick()
    local ok,err=pcall(C.fly,c,.05)
    assert(not ok and err=='camera_lost')
  `)
})

test('surface placement ignores the ghost and player, updates heading, preserves height and rejects misses', async t => {
  const run = await fixture(t)
  await run(`
    local pose={heading=math.rad(15),pitch=30,roll=5}
    press(0x52) press(0x21)
    local at,done=C.place(c,pose,42,.1)
    near(at.z,9.85) near(math.deg(at.heading),22.5)
    assert(not done and ignored==42 and at.pitch==30 and at.roll==5)
    release(0x52) release(0x21) normal=0 wheel='INPUT_CURSOR_SCROLL_DOWN' tick()
    at=C.place(c,at,42,.1)
    near(at.z,9.1) near(math.deg(at.heading),17.5)
    wheel=nil target=42 tick() assert(not C.place(c,at,42,.05))
    target=2 tick() assert(not C.place(c,at,42,.05))
    target=0 press(0x01) tick() at,done=C.place(c,at,42,.05) assert(not done)
    miss=true release(0x01) tick() at,done=C.place(c,at,42,.05) assert(not done and not at)
    C.set(c,C.current(c))
    miss=false tick() at,done=C.place(c,pose,0,.05)
    assert(ignored==2 and not done) near(at.z,9)
    press(0x45) tick() C.place(c,at,0,.05)
    release(0x45) tick() at,done=C.place(c,at,0,.05) assert(done)
  `)
})

test('beta key callbacks support aim, zoom and single-frame clicks without leaking across focus changes', async t => {
  const run = await fixture(t)
  await run(`
    C.set(c,shot(0,0,0,0,0))
    press(0x4A) press(0x49) press(0xBB)
    assert(not C.fly(c,.1))
    near(c.view.yaw,7.5) near(c.view.pitch,6) near(c.view.fov,56.5)
    paused=true tick() assert(not C.fly(c,.1))
    paused=false tick() assert(not C.fly(c,.1))
    near(c.view.yaw,7.5) near(c.view.pitch,6) near(c.view.fov,56.5)
    press(1) release(1) tick() assert(C.fly(c,.1))
    tick() assert(not C.fly(c,.1))
    press(0x4A) press(0x45) press(27)
    SceneInput.enable(false)
    SceneInput.enable(true)
    assert(not SceneInput.escape())
    tick() assert(not C.fly(c,.1)) near(c.view.yaw,7.5)
  `)
})
