import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LuaFactory } from 'wasmoon'
import arrival from '../templates/ankunft.json' with {type:'json'}
const factory = new LuaFactory()
const actors = readFileSync(new URL('../client/actors.lua', import.meta.url), 'utf8')
const stage = readFileSync(new URL('../client/stage.lua', import.meta.url), 'utf8')

async function run(t, check, template) {
  const lua = await factory.createEngine({ enableProxy: false })
  t.after(() => lua.global.close())
  if (template) lua.global.set('template',template)
  await lua.doString(`
    local now,serial,me = 0,1,1
    local items,deleted = {[me]={model=1234}},{}
    local function entity(id)
        assert(id~=me and items[id], 'must never touch the live player or a missing entity')
        return items[id]
    end
    local function create(kind,model)
        if model=='invalid' then return 0 end
        serial=serial+1
        items[serial]={kind=kind,model=model,seats={}}
        return serial
    end
    function PlayerPedId() return me end
    function GetGameTimer() return now end
    function Wait(ms) now=now+ms end
    function GetModelKey(name) assert(name=='buzzard') return 42 end
    function GetEntityModel(e) return items[e].model end
    function DoesEntityExist(e) return items[e]~=nil end
    function GetPedBodyShape(e) assert(e==me) return {weight=25} end
    function SetPedBodyShape(e,shape) entity(e).shape=shape end
    function RequestCollisionAtCoord() end
    function CreateVehicle(model,x,y,z,h,net)
        assert(net==false and type(model)=='number')
        createdHeading=h
        return create('car',model)
    end
    function CreatePed(pt,model,x,y,z,h,net,host)
        assert(pt==4 and net==false and host==false)
        return create('ped', model)
    end
    function CreateObjectNoOffset(model,x,y,z,net,host,dyn)
        assert(net==false and host==false and dyn==false)
        return create('prop',model)
    end
    function DeleteEntity(e)
        entity(e)
        deleted[#deleted+1]=e
        items[e]=nil
    end
    function SetEntityCoordsNoOffset(e,x,y,z)
        local d=entity(e)
        d.x,d.y,d.z=x,y,z
        d.placed=(d.placed or 0)+1
    end
    function SetEntityHeading(e,h) entity(e).heading=h end
    function SetEntityRotation(e,p,r,h,order)
        assert(order==2)
        local d=entity(e)
        d.pitch,d.roll,d.heading=p,r,h
    end
    function SetEntityVisible(e,b) entity(e).visible=b end
    function ResetEntityAlpha(e) entity(e).alpha=255 end
    function SetEntityAlpha(e,n) entity(e).alpha=n end
    function SetEntityCollision(e,b,physics)
        local d=entity(e)
        d.collision,d.physics=b,physics
    end
    function GetVehicleWheelCount(e) return road and 4 or 3 end
    function IsThisModelAHeli() return false end
    function IsThisModelAPlane() return false end
    function GetEntityBoneIndexByName(e,tag)
        return road and ({[101]=219,[102]=276})[tag] or -1
    end
    function IsThisModelACar(model) return false end
    function IsThisModelABike() return false end
    function IsThisModelAQuadbike() return false end
    function IsThisModelABicycle() return false end
    function SetVehicleHandbrake(e,b) entity(e).handbrake=b end
    function GetEntityCoords(e) return entity(e) end
    function GetEntitySpeed(e) return entity(e).speed or 0 end
    function SetDriverAggressiveness(p,level)
        assert(level>=0 and level<=1)
        entity(p).aggression=level
    end
    function SetDriveTaskMaxCruiseSpeed(p,v)
        local d=entity(p)
        d.maxCruise=v
        d.maxChanges=(d.maxChanges or 0)+1
    end
    function SetDriveTaskCruiseSpeed(p,v)
        local d=entity(p)
        assert(d.maxCruise==v and entity(d.car).speed==v)
        d.cruise=v
    end
    function ActivatePhysics(e) assert(entity(e).physics) end
    function SetVehicleOnGroundProperly(e) entity(e).grounded=true end
    function SetDriverAbility(p,level) entity(p).ability=level end
    function SetEntityNoCollisionEntity(e,player,once)
        assert(player==me and once)
        entity(e).ignored=(entity(e).ignored or 0)+1
    end
    function SetVehicleForwardSpeed(e,v,p)
        assert(p==false and v==0)
        entity(e).speed=v
    end
    function SetEntityVelocity(e,x,y,z) entity(e).velocity={x,y,z} end
    function TaskVehicleDriveStraightToPoint(p,e,x,y,z,v,r,flags,wrongWay)
        local d=entity(e)
        assert(d.engine and d.physics and d.collision and not d.frozen and not d.handbrake and d.grounded)
        assert(entity(p).ability==1 and d.seats[-1]==p)
        assert(r==.75 and flags==16777216 and wrongWay==false)
        d.orders=(d.orders or 0)+1
        d.target={x=x,y=y,z=z}
        d.speed=v
    end
    function FreezeEntityPosition(e,b) entity(e).frozen=b end
    function TaskGoToCoordAnyMeans(e,x,y,z,blend,vehicle,longRange,flags,distance)
        local d=entity(e)
        assert(d.kind=='ped' and not d.car and not d.frozen and d.physics and d.collision and d.ignored)
        assert((blend==1 or blend==2 or blend==3) and vehicle==0 and longRange==false and flags==0 and distance==0)
        d.steps=(d.steps or 0)+1
        d.goal={x=x,y=y,z=z,blend=blend}
    end
    function ClearPedTasks(e,immediate,other)
        local d=entity(e)
        assert(immediate==false and other==false and d.goal and not d.plays and not d.scenario)
        d.stops=(d.stops or 0)+1
        d.goal=nil
    end
    function SetPedDesiredHeading(e,h) entity(e).desired=h end
    function NetworkGetEntityIsNetworked(e) return entity(e).networked==true end
    function NetworkHasControlOfEntity(e) return entity(e).foreign~=true end
    function GetVehicleMaxNumberOfPassengers() return 2 end
    function GetPedInVehicleSeat(car,i) return entity(car).seats[i] or 0 end
    function GetVehiclePedIsIn(e) return entity(e).car or 0 end
    function SetPedIntoVehicle(p,car,i)
        assert(not entity(p).frozen and not items[car].seats[i])
        items[car].seats[i]=p
        items[p].car=car
    end
    function SetVehicleEngineOn(car,b) entity(car).engine=b end
    function GetIsVehicleEngineRunning(car) return entity(car).engine end
    function GetPedBoneIndex(p,tag) assert(entity(p) and tag==22798) return 50 end
    function AttachEntityToEntity(e,p,bone)
        assert(bone==50 and entity(p))
        entity(e).attached=p
    end
    function GetHashKey(k) return ({idle=91,lean=92,drink=93,wheel_lf=101,wheel_rf=102})[k] end
    function RequestAnimDict(h) assert(h==91) end
    function HasAnimDictLoaded() return true end
    local released = 0
    function RemoveAnimDict(h) assert(h==91) released=released+1 end
    function TaskPlayAnim(p,d,c,bi,bo,duration,flags)
        assert(d==91 and c==92)
        local ped=entity(p)
        ped.duration,ped.flags,ped.blendIn,ped.blendOut=duration,flags,bi,bo
        ped.plays=(ped.plays or 0)+1
        return true
    end
    function TaskStartScenarioInPlaceHash(p,h)
        assert(h==93)
        local d=entity(p)
        d.scenario,d.starts=h,(d.starts or 0)+1
    end
    function IsEntityPlayingAnim(p) return entity(p).playing~=false end
    local function near(a,b) assert(math.abs(a-b)<.00001,tostring(a)..' ~= '..tostring(b)) end
    ${actors}
    local car={id='heli',kind='vehicle',model='buzzard',x=0,y=0,z=5,engine=true}
    local ped={id='helper',kind='ped',model='0xF383E91505DB5484',x=1,y=2,z=3}
    local hero={id='hero',kind='player',x=10,y=20,z=30}
    local prop={id='prop',kind='prop',model='cone',x=2,y=2,z=1}
    local s=SceneActors.new()
    local function id(row) return SceneActors.get(s,row.id) end
    local function loadRows(...) return SceneActors.load(s,{actors={...}},playing) end
    ${check}
  `)
}

test('arrival template seats the player, cuts on the aircraft jump and sends the car off after the welcome', t => run(t,`
    ${readFileSync(new URL('../schema.lua',import.meta.url),'utf8')}
    local scene=assert(SceneSchema.validate(template))
    function GetModelKey(name) return assert(({banshee=42,shamal=43})[name]) end
    local starts={}
    function TaskStartScenarioInPlaceHash(p,h)
        assert(not starts[h] and not entity(p).car)
        starts[h]=now
    end
    road=true
    assert(A.load(s,scene,true))
    local function actor(name) return assert(A.get(s,name)) end
    local v=entity(actor('banshee'))
    assert(v.seats[-1]==actor('driver') and v.seats[0]==actor('arrival'))
    local jet=entity(actor('shamal'))
    local before
    for ms=0,scene.duration,25 do
        now=ms
        assert(A.update(s,ms,true))
        if ms==6975 then before=jet.x end
        if ms==7000 then assert(before-jet.x>70) end
        if ms<17600 then assert(not v.orders) end
    end
    local cut
    for i,c in ipairs(scene.cameras) do
        if c.t==7000 then cut=scene.cameras[i-1].ease=='hold' and c.mode=='fixed' end
    end
    assert(cut and starts[0x03F4C5C7]==6200 and starts[0xF7356024]==8350 and starts[0x739EC644]==11000)
    assert(v.orders==4 and not jet.orders)
    A.clear(s)
    assert(#deleted==#scene.actors)
`,arrival))

test('stand-in copies model and shape, delayed seats and driver ignition are confirmed', t => run(t,`
    hero.vehicle,hero.seat='heli',-1
    ped.vehicle,ped.seat='heli',0
    local sit = SetPedIntoVehicle
    function SetPedIntoVehicle(p,v,i) if now>=150 then sit(p,v,i) end end
    assert(loadRows(ped,hero,car,prop))
    local v,p,n=id(car),id(hero),id(ped)
    assert(v<p and v<n and items[p].model==1234 and items[p].shape.weight==25)
    assert(items[n].model==ped.model and items[p].alpha==255 and items[n].visible)
    assert(items[v].seats[-1]==p and items[v].seats[0]==n and items[v].engine)
    items[v].engine=false
    now=now+300
    assert(A.update(s,0) and items[v].engine)
    A.clear(s) A.clear(s)
    assert(#deleted==4 and deleted[4]==v and items[me] and not id(hero))
`))

test('aircraft route has absolute time, shortest rotation, holds, cuts and backwards seeking', t => run(t,`
    car.heading=math.rad(170)
    car.route={
        {t=1000,x=10,y=4,z=15,heading=math.rad(-170),pitch=20,roll=-16,ease='linear'},
        {t=2000,x=90,y=44,z=55,heading=0,ease='smooth'},
        {t=2100,x=0,y=0,z=0,heading=1,ease='hold'}
    }
    assert(loadRows(car))
    local e=items[id(car)]
    near(createdHeading,170)
    assert(A.update(s,500))
    near(e.x,5) near(e.y,2) near(e.z,10) near(e.heading,math.pi)
    near(e.pitch,math.rad(10)) near(e.roll,math.rad(-8))
    assert(A.update(s,1250)) near(e.x,22.5)
    assert(A.update(s,2099)) near(e.x,90)
    assert(A.update(s,2100)) near(e.x,0)
    assert(A.update(s,10)) near(e.x,.1)
    assert(e.frozen and e.collision==false)
    e.networked=true
    local ok,err=A.update(s,50)
    assert(not ok and err=='actor_lost')
    A.clear(s)
    assert(#deleted==0)
`))

test('cosmetic attachment, scenario, clip flags, loop detection and translucent placement', t => run(t,`
    playing=true
    hero.weapon='w_me_baton_01'
    hero.animation={dict='idle',clip='lean',duration=-1,flags=49,blendIn=5,blendOut=-3}
    ped.animation={scenario='drink'}
    assert(loadRows(hero,ped))
    local p,weapon=items[id(hero)],items[serial]
    assert(weapon.attached==id(hero) and not weapon.collision and not weapon.frozen)
    assert(not p.plays and not items[id(ped)].scenario)
    assert(A.update(s,0,true))
    assert(p.duration==-1 and p.flags==49 and p.blendIn==5 and p.blendOut==-3)
    assert(items[id(ped)].scenario==93)
    assert(A.update(s,0,true) and p.plays==1)
    p.playing=false
    now=300
    assert(A.update(s,300,true) and p.plays==2)
    assert(A.ghost(s,hero.id,{x=7,y=8,z=9,heading=1.5}))
    assert(p.x==7 and p.heading==1.5 and p.alpha<255 and weapon.alpha==p.alpha)
    A.clear(s)
    assert(deleted[1]==serial and #deleted==3 and released==1)
`))

test('invalid seat does not evict anyone and failed staging cleans up partial actors', t => run(t,`
    hero.vehicle,hero.seat='heli',4
    local ok,err=loadRows(hero,car)
    assert(not ok and err=='seat_failed' and #deleted==2)
    s=A.new()
    hero.vehicle,hero.weapon='','invalid'
    ok,err=loadRows(hero)
    assert(not ok and err=='weapon_failed' and #deleted==3)
    s=A.new()
    ped.model='invalid'
    ok,err=loadRows(prop,ped)
    assert(not ok and err=='model_failed' and #deleted==4)
`))

test('abort during streaming reclaims late handles, never applies tasks or deletes the player', t => run(t,`
    local make=CreatePed
    function CreatePed(...)
        A.clear(s)
        return make(...)
    end
    local ok,err=loadRows(prop,hero)
    assert(not ok and err=='cancelled' and #deleted==2)
    s=A.new()
    function CreatePed() return me end
    ok,err=loadRows(hero)
    assert(not ok and err=='model_failed' and #deleted==2)
    s=A.new()
    CreatePed=make
    playing=true
    hero.animation={dict='idle',clip='lean'}
    function HasAnimDictLoaded() return false end
    function Wait() A.clear(s) end
    ok,err=loadRows(hero)
    assert(not ok and err=='cancelled' and #deleted==3 and released==1)
`))

test('changed model invalidates the handle and cleanup protects occupied cars', t => run(t,`
    assert(loadRows(prop,car))
    local p,v=id(prop),id(car)
    items[p].model='something_else'
    items[v].seats[0]=me
    assert(not id(prop))
    local ok,err=A.update(s,0)
    assert(not ok and err=='actor_lost')
    A.clear(s)
    assert(not items[v].frozen and items[v].collision and #deleted==0)
`))

test('playback uses the seated stand-in and gives one order per leg without teleporting', t=>run(t,`
    playing,road=true,true
    hero.vehicle,hero.seat=car.id,-1
    car.route={{t=5000,x=32,y=0,z=5},{t=7500,x=32,y=14,z=6,ease='smooth'}}
    assert(loadRows(hero,car))
    local e=id(car)
    local d=entity(e)
    assert(#s.entities==2 and d.seats[-1]==id(hero) and entity(id(hero)).visible)
    assert(SceneActors.update(s,0,true))
    near(d.speed,8)
    local placed=d.placed
    d.x,d.y=26,1
    for i=1,49 do assert(SceneActors.update(s,100*i,true)) end
    assert(d.orders==1 and d.ignored==50 and d.placed==placed and d.x==26 and d.y==1)
    assert(SceneActors.update(s,5000,true))
    assert(d.orders==2 and d.target.y==14 and d.target.z==6 and d.placed==placed)
    assert(SceneActors.update(s,7500,true))
    assert(d.handbrake and d.speed==0 and d.frozen and not d.collision and d.placed==placed)
    SceneActors.clear(s)
    assert(#deleted==2 and deleted[2]==e)
`))

test('an empty seat gets an invisible temporary driver only in playback',t=>run(t,`
    playing,road=true,true
    car.route={{t=2000,x=0,y=0,z=5},{t=5000,x=0,y=21,z=5}}
    ped.vehicle,ped.seat=car.id,0
    assert(loadRows(car,ped))
    local e=id(car)
    local d=entity(e)
    local helper=d.seats[-1]
    assert(#s.entities==3 and d.seats[0]==id(ped) and helper~=me)
    assert(entity(helper).alpha==0 and not entity(helper).visible)
    assert(SceneActors.update(s,500,true) and not d.orders and d.frozen)
    assert(SceneActors.update(s,2000,true) and d.orders==1)
    assert(not entity(helper).visible)
    SceneActors.clear(s)
    assert(not items[helper] and not items[e] and items[me])
`))

test('seeking, aircraft, engine off and opt-out use absolute transforms without a driver',t=>run(t,`
    car.route={{t=2000,x=10,y=0,z=5}}
    for _,mode in ipairs({'edit','flight','off','exact','hover','legacy'}) do
        s=SceneActors.new()
        playing,road=mode~='edit',mode~='flight'
        car.engine,car.drive=mode~='off',mode~='exact'
        function IsThisModelAHeli() return mode=='hover' end
        if mode=='legacy' then TaskVehicleDriveStraightToPoint=nil end
        assert(loadRows(car))
        local d=entity(id(car))
        assert(SceneActors.update(s,1500,playing))
        near(d.x,7.5)
        assert(SceneActors.update(s,500,playing))
        near(d.x,2.5)
        assert(#s.entities==1 and not d.orders and d.frozen and not d.collision)
        SceneActors.clear(s)
    end
`))

test('a preview offset, hold, cut and return to scrub reset physics at the correct times',t=>run(t,`
    playing,road=true,true
    car.route={{t=2000,x=20,y=0,z=5},{t=4000,x=100,y=0,z=5,ease='hold'},{t=4500,x=200,y=0,z=5}}
    assert(loadRows(car))
    local d=entity(id(car))
    assert(SceneActors.update(s,1200,true))
    near(d.x,12)
    assert(d.orders==1)
    d.x=18
    assert(SceneActors.update(s,2200,true))
    assert(d.frozen and d.x==18 and d.speed==0)
    assert(SceneActors.update(s,4000,true))
    assert(d.x==100 and d.orders==2 and d.speed==45)
    assert(SceneActors.update(s,4000,false))
    assert(d.frozen and d.speed==0 and not d.collision)
    assert(SceneActors.update(s,500,false))
    near(d.x,5)
`))

test('lost driver seat cancels without giving the real player a task',t=>run(t,`
    playing,road=true,true
    car.route={{t=1000,x=1,y=4,z=5}}
    assert(loadRows(car))
    local d=entity(id(car))
    d.seats[-1]=me
    local ok,err=SceneActors.update(s,200,true)
    assert(not ok and err=='seat_failed' and not d.orders)
    SceneActors.clear(s)
    assert(items[me] and d.seats[-1]==me and not d.frozen and d.collision)
`))

test('a moving driver starts a corner early without switching back or skipping a stop', t=>run(t,`
    playing,road=true,true
    car.route={{t=3000,x=20,y=0,z=5},{t=5000,x=20,y=10,z=5},{t=7000,x=20,y=10,z=5}}
    assert(loadRows(car))
    local d=entity(id(car))
    assert(SceneActors.update(s,0,true))
    d.x=17
    assert(SceneActors.update(s,2200,true))
    assert(d.orders==2 and d.target.y==10)
    assert(SceneActors.update(s,2600,true) and SceneActors.update(s,3000,true))
    d.x,d.y=20,9
    assert(SceneActors.update(s,4400,true) and d.orders==2 and not d.frozen)
    assert(SceneActors.update(s,5000,true) and d.frozen and d.speed==0)
`))

test('editor scrubbing stays exact, preview and exported playback stage a local driver and clean up',t=>run(t,`
    SceneConfig={LoadTimeout=5000}
    SceneCamera={current=function() return {} end,set=function() end}
    function CreateThread(f) f() end
    ${stage}
    road=true
    car.route={{t=4000,x=18,y=0,z=5}}
    local scene={actors={car},duration=5000}
    local session={mode='edit'}
    SceneStage.stage(session,scene,2000,false)
    local group=SceneStage.draw(session,now)
    local d=entity(group.resolve(car.id))
    assert(d.x==9 and d.frozen and not d.orders and #group.actors.entities==1)
    for _,mode in ipairs({'preview','play'}) do
        session.mode=mode
        SceneStage.stage(session,scene,0,false)
        group=SceneStage.draw(session,now)
        local e=group.resolve(car.id)
        assert(entity(e).orders==1 and #group.actors.entities==2)
        SceneStage.clear(session)
        assert(not items[e] and items[me])
    end
`))

test('automatic, manual and full speeds convert units independently of the timeline and reset driver settings',t=>run(t,`
    playing,road=true,true
    car.route={
        {t=1000,x=100,y=0,z=5},
        {t=8000,x=300,y=0,z=5,speedMode='manual',speedKmh=216,drivingStyle='sport'},
        {t=24000,x=700,y=0,z=5,speedMode='full',drivingStyle='aggressive'},
        {t=30000,x=900,y=0,z=5,speedMode='manual',speedKmh=1}}
    assert(loadRows(car))
    local d=entity(id(car))
    local driver=entity(d.seats[-1])
    local function step(t,speed,style)
        assert(SceneActors.update(s,t,true))
        near(d.speed,speed)
        near(driver.maxCruise,speed)
        near(driver.cruise,speed)
        near(driver.aggression,style)
    end
    step(0,45,.2)
    step(1000,60,.6)
    step(8000,500/3.6,1)
    step(8100,500/3.6,1)
    assert(d.orders==3 and driver.maxChanges==3)
    step(24000,1/3.6,.2)
    assert(d.target.x==900 and d.orders==4 and driver.maxChanges==4)
    assert(SceneActors.update(s,30000,true) and d.frozen)
`))

test('full throttle passes a final waypoint and stays moving until scrub or cleanup',t=>run(t,`
    playing,road=true,true
    car.route={{t=3000,x=30,y=40,z=5,speedMode='full',stop=false}}
    assert(loadRows(car))
    local d=entity(id(car))
    assert(SceneActors.update(s,0,true))
    local target=d.target
    assert(target.x>30 and target.y>40)
    near(target.x/target.y,3/4)
    d.x,d.y=30,40
    assert(SceneActors.update(s,3000,true) and SceneActors.update(s,4500,true))
    assert(d.orders==1 and not d.frozen and not d.handbrake and d.speed>45)
    d.x,d.y=target.x,target.y
    assert(SceneActors.update(s,8000,true) and d.orders==2 and d.target.x>target.x)
    assert(SceneActors.update(s,8100,false) and d.frozen and d.speed==0)
    near(d.x,30)
    assert(SceneActors.update(s,8400,true) and not d.frozen and d.speed>45)
    SceneActors.clear(s)
    assert(#deleted==2)
`))

test('an explicit stop prevents early cornering, brakes briefly, then dispatches the next leg once',t=>run(t,`
    playing,road=true,true
    car.route={{t=2000,x=22,y=0,z=5,speedMode='full',stop=true},
               {t=5000,x=22,y=30,z=5,speedMode='manual',speedKmh=72,stop=true}}
    assert(loadRows(car))
    local d=entity(id(car))
    assert(SceneActors.update(s,0,true) and d.target.x==22)
    d.x=21
    assert(SceneActors.update(s,1900,true) and d.orders==1)
    assert(SceneActors.update(s,2000,true) and d.frozen and d.handbrake)
    assert(SceneActors.update(s,2350,true) and d.frozen)
    assert(SceneActors.update(s,2400,true) and not d.frozen and d.target.y==30)
    near(d.speed,20)
    assert(SceneActors.update(s,2500,true) and d.orders==2)
    assert(SceneActors.update(s,5000,true) and d.frozen and d.speed==0)
`))

test('manual legs can flow through successive corners before their nominal times, respecting pauses',t=>run(t,`
    playing,road=true,true
    car.route={{t=4000,x=30,y=0,z=5,speedMode='manual',speedKmh=90},
               {t=7000,x=60,y=0,z=5,speedMode='full',stop=false},
               {t=9000,x=100,y=0,z=5,speedMode='full',stop=false},
               {t=12000,x=100,y=0,z=5}}
    assert(loadRows(car))
    local d=entity(id(car))
    assert(SceneActors.update(s,0,true) and d.target.x>30)
    d.x=29
    assert(SceneActors.update(s,1700,true) and d.orders==2 and d.target.x>60)
    d.x=59
    assert(SceneActors.update(s,2800,true) and d.orders==3 and d.target.x==100)
    d.x=100
    assert(SceneActors.update(s,4400,true) and SceneActors.update(s,8100,true) and d.orders==3)
    assert(SceneActors.update(s,9000,true) and d.frozen)
    assert(SceneActors.update(s,300,true) and d.orders==4 and d.speed==25)
`))

test('manual speed survives missing optional natives, cut and restart, with no speed task on a hold',t=>run(t,`
    playing,road=true,true
    SetDriverAggressiveness,SetDriveTaskCruiseSpeed,SetDriveTaskMaxCruiseSpeed=nil,nil,nil
    car.route={{t=1000,x=10,y=0,z=5,speedMode='full',stop=false,ease='hold'},
               {t=6000,x=60,y=0,z=5,speedMode='manual',speedKmh=36,stop=false}}
    assert(loadRows(car))
    local d=entity(id(car))
    assert(SceneActors.update(s,500,true) and d.frozen and not d.orders)
    assert(SceneActors.update(s,1000,true) and d.x==10 and d.speed==10)
    assert(SceneActors.update(s,6300,true) and not d.frozen and d.target.x>60)
    assert(SceneActors.update(s,0,true) and d.frozen and d.x==0)
`))

test('editing and scrubbing never start a scenario or clip, even at the last frame', t => run(t,`
    hero.animation={dict='idle',clip='lean'}
    ped.animation={scenario='drink',startMs=1000}
    assert(loadRows(hero,ped))
    for _,ms in ipairs({0,500,1300,5000,0}) do
        assert(A.update(s,ms,false))
        assert(not items[id(ped)].scenario and not items[id(hero)].plays)
    end
    assert(#s.tasks==0 and not next(s.dicts))
    A.clear(s)
`))

test('independent scene times fire once, including a frame between periodic entity checks', t => run(t,`
    playing=true
    ped.animation={scenario='drink',startMs=2525}
    hero.animation={dict='idle',clip='lean',startMs=3200,flags=0}
    local checks=0
    function IsPedUsingScenarioHash(p,h)
        checks=checks+1
        assert(p==id(ped) and h==93 and entity(p).scenario==93)
        return true
    end
    assert(loadRows(hero,ped))
    local a,b=items[id(ped)],items[id(hero)]
    now=8000
    assert(A.update(s,0,true) and not a.scenario and not b.plays and checks==0)
    now=10524
    assert(A.update(s,2524,true) and not a.scenario and checks==0)
    now=10525
    assert(A.update(s,2525,true) and a.starts==1 and not b.plays)
    now=11000
    assert(A.update(s,3000,true) and checks==1 and not b.plays)
    now=11214
    assert(A.update(s,3214,true) and b.plays==1)
    now=13000
    assert(A.update(s,5000,true) and a.starts==1 and b.plays==1)
`))

test('preview and playback count from the scene clock after loading, cancel pending actions and restart cleanly', t=>run(t,`
    SceneConfig={LoadTimeout=5000}
    SceneCamera={current=function() return {} end,set=function() end}
    function CreateThread(f) f() end
    ${stage}
    ped.animation={scenario='drink',startMs=1750}
    hero.animation={dict='idle',clip='lean',startMs=4000}
    function HasAnimDictLoaded() return now>=1000 end
    local scene={actors={hero,ped},duration=5000}
    local session={mode='preview'}
    SceneStage.stage(session,scene,1000,false)
    local group=SceneStage.draw(session,now)
    assert(now==1000 and group.t==1000)
    local first=entity(group.resolve(ped.id))
    now=1749
    SceneStage.draw(session,now)
    assert(not first.scenario)
    SceneStage.clear(session)
    now=6000
    session.mode='play'
    SceneStage.stage(session,scene,0,false)
    group=SceneStage.draw(session,now)
    local second=entity(group.resolve(ped.id))
    assert(group.t==0 and not second.scenario)
    now=7749
    SceneStage.draw(session,now)
    assert(not second.scenario)
    now=7750
    SceneStage.draw(session,now)
    assert(second.starts==1 and not first.scenario)
    SceneStage.clear(session)
    session.mode='preview'
    SceneStage.stage(session,scene,2000,false)
    group=SceneStage.draw(session,now)
    assert(entity(group.resolve(ped.id)).starts==1 and not entity(group.resolve(hero.id)).plays)
    SceneStage.clear(session)
    assert(released==3)
`))

test('starting in the middle skips expired clips and plays only the remaining duration', t=>run(t,`
    playing=true
    hero.animation={dict='idle',clip='lean',duration=3000,startMs=1000,flags=0}
    ped.animation={dict='idle',clip='lean',duration=2000,startMs=1000}
    assert(loadRows(hero,ped))
    assert(A.update(s,3000,true))
    local h,p=entity(id(hero)),entity(id(ped))
    assert(h.duration==1000 and h.plays==1 and not p.plays)
    assert(hero.animation.duration==3000)
    now=6000
    assert(A.update(s,7000,true) and h.plays==1 and not p.plays)
`))

test('a late actor retry cannot block another actor or run after cancellation',t=>run(t,`
    playing=true
    hero.animation={dict='idle',clip='lean',startMs=600}
    ped.animation={scenario='drink',startMs=600}
    local attempts=0
    function TaskPlayAnim()
        attempts=attempts+1
        return false,'the ped is too far away'
    end
    assert(loadRows(hero,ped))
    now=600
    assert(A.update(s,600,true) and now==600 and attempts==1 and entity(id(ped)).starts==1)
    now=630
    assert(A.update(s,630,true) and attempts==1)
    now=650
    assert(A.update(s,650,true) and attempts==2)
    A.clear(s)
    now=800
    assert(not A.update(s,800,true) and attempts==2)
`))

test('a reused actor handle between periodic checks cannot receive a pending scenario',t=>run(t,`
    playing=true
    ped.animation={scenario='drink',startMs=50}
    assert(loadRows(ped))
    local d=entity(id(ped))
    assert(A.update(s,0,true))
    now=50
    d.model=1234
    local ok,err=A.update(s,50,true)
    assert(not ok and err=='actor_lost' and not d.scenario)
`))

test('standing editor preview interpolates a walking route, including holds and reverse scrubbing',t=>run(t,`
    ped.route={{x=1,y=2,z=3,t=1000,ease='hold'},{x=5,y=6,z=4,t=3000,gait='run',heading=1}}
    ped.animation={scenario='drink',startMs=3000}
    assert(loadRows(ped))
    local d=entity(id(ped))
    assert(A.update(s,100,false) and d.x==1)
    assert(A.update(s,2000,false) and d.x==3 and d.y==4 and d.z==3.5 and d.heading==.5)
    local placed=d.placed
    assert(A.update(s,2000,false) and d.placed==placed)
    assert(A.update(s,4500,false) and d.x==5)
    assert(A.update(s,0,false) and d.x==1 and d.frozen and not d.collision and not d.steps and not d.scenario)
`))

test('NPC and double walk independently, wait without teleporting and hand off to scheduled actions once',t=>run(t,`
    playing=true
    hero.route={{t=1000,x=10,y=20,z=30,ease='hold'},{t=2500,x=18,y=20,z=30,gait='sprint',heading=.6},
      {t=3000,x=18,y=20,z=30,ease='hold',heading=.6},{t=4500,x=18,y=23,z=31,gait='run',heading=.3}}
    hero.animation={scenario='drink',startMs=4500}
    ped.route={{t=1500,x=3,y=2,z=3,gait='walk'},{t=2500,x=3,y=6,z=3,gait='run'}}
    ped.animation={dict='idle',clip='lean',startMs=2700}
    assert(loadRows(ped,hero))
    local h,d=entity(id(hero)),entity(id(ped))
    assert(A.update(s,0,true) and not h.steps and d.goal.blend==1 and d.goal.x==3)
    local hp,dp=h.placed,d.placed
    assert(A.update(s,999,true) and not h.steps and d.steps==1)
    assert(A.update(s,1000,true) and h.goal.blend==3 and h.goal.x==18)
    assert(A.update(s,1500,true) and d.goal.y==6 and d.goal.blend==2 and d.steps==2 and not d.stops)
    -- The game owns movement. Even a missed waypoint must not cause a warp.
    h.x,d.y=17.8,5.4
    assert(A.update(s,2500,true) and h.stops==1 and d.stops==1 and not h.goal and not d.goal)
    assert(h.desired==.6 and d.y==5.4 and h.x==17.8)
    assert(A.update(s,2700,true) and d.plays==1 and not h.goal)
    assert(A.update(s,3000,true) and h.goal.blend==2 and h.goal.z==31 and h.steps==2)
    assert(A.update(s,4500,true) and h.stops==2 and not h.goal and h.starts==1 and h.desired==.3)
    assert(A.update(s,6000,true) and h.starts==1 and d.plays==1)
    assert(h.placed==hp and d.placed==dp and not h.frozen and not d.frozen)
    A.clear(s)
    assert(#deleted==2 and items[me] and #s.walkers==0)
`))

test('partial playback starts from the planned location, skips old legs and waits for collision',t=>run(t,`
    playing=true
    hero.route={{x=12,y=20,z=30,t=1000,gait='walk'}, {x=22,y=24,z=32,t=5000,gait='run'}}
    ped.route={{x=2,y=3,z=4,t=2000,gait='walk'}}
    ped.animation={scenario='drink',startMs=2100}
    assert(loadRows(hero,ped))
    local h,d=entity(id(hero)),entity(id(ped))
    function HasCollisionLoadedAroundEntity(e) return now>=100 end
    assert(A.update(s,3000,true) and h.x==17 and h.y==22 and h.z==31 and h.frozen and not h.steps)
    assert(not d.steps and d.x==2 and d.y==3 and d.starts==1)
    now=100
    assert(A.update(s,3100,true) and h.goal.x==22 and h.goal.blend==2 and h.steps==1)
    local placed=h.placed
    now=1890
    assert(A.update(s,4890,true) and h.steps==1 and h.placed==placed)
    now=1900
    assert(A.update(s,4900,true) and h.steps==2 and h.placed==placed)
    A.clear(s)
    assert(not A.update(s,5000,true) and h.steps==2)
`))

test('active motion and early arrival do not receive repeated walking commands',t=>run(t,`
    playing=true
    hero.route={{x=20,y=20,z=30,t=5000,gait='walk'}}
    ped.route={{x=5,y=2,z=3,t=5000,gait='run'}}
    assert(loadRows(hero,ped))
    local h,d=entity(id(hero)),entity(id(ped))
    assert(A.update(s,0,true))
    h.speed=1.5
    d.x=4.8
    for ms=50,4900,50 do assert(A.update(s,ms,true)) end
    assert(h.steps==1 and d.steps==1 and not h.stops and not d.stops)
    d.model=1234
    local ok,err=A.update(s,5000,true)
    assert(not ok and err=='actor_lost' and not d.stops)
`))

test('a seated double is never walked and unsupported walking fails before unfreezing the actor',t=>run(t,`
    playing=true
    hero.route={{x=20,y=20,z=30,t=5000,gait='walk'}}
    hero.vehicle,hero.seat=car.id,0
    assert(loadRows(hero,car))
    assert(A.update(s,0,true) and #s.walkers==0 and not entity(id(hero)).steps)
    A.clear(s)
    s=A.new()
    ped.route=hero.route
    assert(loadRows(ped))
    TaskGoToCoordAnyMeans=nil
    local ok,err=A.update(s,0,true)
    assert(not ok and err=='walk_failed' and entity(id(ped)).frozen)
    A.clear(s)
`))

test('placing a ped waypoint uses its rotation and releases the ghost from the path',t=>run(t,`
    SceneConfig={LoadTimeout=5000}
    SceneCamera={place=function(cam,pose,e)
        assert(pose.heading==1.5 and pose.x==15)
        return {x=25,y=26,z=27,heading=.5},true
    end}
    function CreateThread(f) f() end
    ${stage}
    hero.route={{x=15,y=20,z=30,t=5000,gait='walk',heading=1.5}}
    hero.animation={scenario='drink',startMs=6000}
    local session={mode='place'}
    S.place(session,{actors={hero},duration=7000},hero.id,5000)
    local group=S.draw(session,0)
    local d=entity(group.resolve(hero.id))
    assert(S.moveGhost(session,group,0).x==25)
    S.draw(session,100)
    assert(d.x==25 and d.heading==.5 and d.alpha==140 and not d.scenario and not d.steps)
    S.clear(session)
    assert(#deleted==1)
`))
