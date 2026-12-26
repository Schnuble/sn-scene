import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LuaFactory } from 'wasmoon'

const factory = new LuaFactory()
const source = readFileSync(new URL('../client/environment.lua',import.meta.url),'utf8')

async function check(t,body) {
  const lua=await factory.createEngine({enableProxy:false})
  t.after(()=>lua.global.close())
  await lua.doString(`
    local s,env={},nil
    local h,m,sec=15,44,32
    local prev,nextWeather=41,41
    local clockWrites,weatherWrites,clears,persistent=0,0,0,nil
    function GetClockHours() return h end
    function GetClockMinutes() return m end
    function GetClockSeconds() return sec end
    function SetClockTime(hour,minute,second,force)
        assert(force==false)
        h,m,sec=hour,minute,second
        clockWrites=clockWrites+1
    end
    function GetHashKey(name) return ({am_clear=41,am_misty=-73,am_rain=53})[name] end
    function GetPrevWeatherTypeHashName() return prev end
    function GetNextWeatherTypeHashName() return nextWeather end
    function SetWeatherType(key,instant,persist,opt,delay,a,b)
        assert(instant and opt==false and delay==0 and a==false and b==false)
        prev,nextWeather,persistent=key,key,persist
        weatherWrites=weatherWrites+1
    end
    function ClearWeatherTypePersist() clears=clears+1 end
    ${source}
    env=SceneEnvironment
    local night={time={hour=0,minute=0},weather='am_misty'}
    ${body}
  `)
}

test('scene changes and repeated stage updates preserve one snapshot per channel',t=>check(t,`
    env.apply(s,{})
    env.update(s,0)
    assert(not s.environment and clockWrites==0 and weatherWrites==0)
    env.apply(s,night)
    assert(h==0 and m==0 and sec==0 and prev==-73 and persistent)
    env.apply(s,night)
    env.update(s,16)
    assert(clockWrites==1 and weatherWrites==1)
    env.apply(s,{time={hour=23,minute=59},weather='am_rain'})
    assert(h==23 and m==59 and prev==53)
    env.apply(s,{weather='am_rain'})
    assert(h==15 and m==44 and sec==32 and prev==53 and clears==0)
    env.apply(s,{})
    assert(not s.environment and prev==41 and clears==1 and not persistent)
    env.clear(s)
    assert(clears==1 and clockWrites==3 and weatherWrites==3)
`))

test('correct only drifting values, restore current sn-world data on close',t=>check(t,`
    local reads=0
    function GetResourceState(name) assert(name=='sn-world') return 'started' end
    exports={['sn-world']={
      GetTime=function() reads=reads+1 return {hour=19,minute=10,second=11} end,
      GetWeather=function() reads=reads+1 return {type='am_rain'} end
    }}
    env.apply(s,night)
    sec=3
    env.update(s,20)
    assert(sec==0 and clockWrites==2 and weatherWrites==1)
    nextWeather=41
    env.update(s,40)
    assert(nextWeather==-73 and weatherWrites==2 and clockWrites==2 and reads==0)
    env.clear(s)
    env.update(s,60)
    env.clear(s)
    assert(h==19 and m==10 and sec==11 and prev==53 and persistent)
    assert(reads==2 and clockWrites==3 and weatherWrites==3 and clears==1)
`))

test('unavailable or malformed world exports fall back independently and a new session snapshots anew',t=>check(t,`
    function GetResourceState() return 'started' end
    exports={['sn-world']={
      GetTime=function() return {hour=42,minute=1,second=0} end,
      GetWeather=function() error('provider stopped') end
    }}
    env.apply(s,night)
    env.clear(s)
    assert(h==15 and m==44 and sec==32 and prev==41 and not persistent)
    h,m,sec,prev,nextWeather=1,2,3,53,53
    env.apply(s,night)
    env.clear(s)
    assert(h==1 and m==2 and sec==3 and prev==53 and clears==2)
`))

test('never claim matching weather or change a channel without a restorable original',t=>check(t,`
    GetClockHours=nil
    env.apply(s,{time=night.time,weather='am_clear'})
    env.clear(s)
    assert(clockWrites==0 and weatherWrites==0 and clears==0)
    GetClockHours=function() return h end
    GetPrevWeatherTypeHashName=nil
    env.apply(s,night)
    assert(h==0 and weatherWrites==0)
    env.clear(s)
    assert(h==15 and clears==0)
`))

test('clock keys go through midnight in either direction and seek to the nearest second',t=>check(t,`
    local scene={time={hour=23,minute=59},timeKeys={
        {t=4000,hour=0,minute=1},
        {t=8000,hour=23,minute=59,direction='shortest'},
        {t=9000,hour=23,minute=58,direction='backward',ease='hold'},
        {t=10000,hour=0,minute=0,direction='backward'}
    }}
    env.apply(s,scene,1000)
    assert(h==23 and m==59 and sec==30)
    env.update(s,110,2000,true)
    assert(h==0 and m==0 and sec==0)
    env.update(s,120,4000,true)
    assert(h==0 and m==1 and sec==0)
    env.update(s,130,6500,true)
    assert(h==23 and m==59 and sec==45)
    env.update(s,140,8999,true)
    assert(h==23 and m==59 and sec==0)
    env.update(s,150,9500,true)
    assert(h==11 and m==59 and sec==0)
    env.update(s,160,10000,true)
    assert(h==0 and m==0 and sec==0)
    env.update(s,160,3000,false)
    assert(h==0 and m==0 and sec==30)
    sec=31
    env.update(s,300)
    assert(h==0 and m==0 and sec==30)
    env.clear(s)
    assert(h==15 and m==44 and sec==32 and weatherWrites==0)
`))

test('clock and weather sample different segments, hold while paused and settle exactly at cuts',t=>check(t,`
    local blends,share,hashReads=0,nil,0
    local hash=GetHashKey
    function GetHashKey(name) hashReads=hashReads+1 return hash(name) end
    function SetCurrWeatherState(a,b,amount,override)
        assert(override and amount>0 and amount<1)
        prev,nextWeather,share=a,b,amount
        blends=blends+1
    end
    local scene={time={hour=7,minute=0},timeKeys={
        {t=8000,hour=8,minute=0,ease='smooth'}
    },weather='am_clear',weatherKeys={
        {t=4000,weather='am_misty',ease='smooth'},
        {t=5000,weather='am_clear',ease='hold'},
        {t=7000,weather='am_rain',ease='linear'},
        {t=8000,weather='am_rain',ease='linear'}
    }}
    env.apply(s,scene,1000)
    assert(prev==41 and nextWeather==-73 and share==.15625 and clears==1)
    assert(h==7 and m==2 and sec==35)
    env.update(s,200,2000,true)
    env.update(s,200,2000,true)
    assert(share==.5 and blends==2 and clears==1 and weatherWrites==0)
    assert(h==7 and m==9 and sec==23)
    env.update(s,10000,nil,false)
    assert(share==.5 and h==7 and m==9 and sec==23)
    env.update(s,10020,4000,true)
    assert(prev==-73 and nextWeather==-73 and weatherWrites==1)
    assert(h==7 and m==30 and sec==0)
    env.update(s,10040,4999,true)
    assert(prev==-73 and nextWeather==-73 and weatherWrites==1)
    env.update(s,10060,5000,true)
    assert(prev==41 and nextWeather==41 and weatherWrites==2)
    env.update(s,10080,5500,true)
    assert(prev==41 and nextWeather==53 and share==.25 and clears==2)
    env.update(s,10100,7100,true)
    assert(prev==53 and nextWeather==53 and weatherWrites==3)
    env.update(s,10120,8100,true)
    assert(h==8 and m==0 and sec==0 and weatherWrites==3 and hashReads==5)
    env.update(s,10140,1000,false)
    assert(prev==41 and nextWeather==-73 and share==.15625)
    env.clear(s)
    assert(prev==41 and nextWeather==41 and h==15 and m==44 and sec==32)
`))

test('missing or failing blend setter falls back to cuts without aborting or repeatedly failing',t=>check(t,`
    local attempts=0
    local scene={weather='am_misty',weatherKeys={{t=800,weather='am_rain'}}}
    env.apply(s,scene,300)
    assert(prev==-73 and nextWeather==-73)
    env.update(s,1000,800)
    assert(prev==53 and nextWeather==53)
    env.clear(s)
    function SetCurrWeatherState() attempts=attempts+1 error('not available') end
    env.apply(s,scene,150)
    env.update(s,1100,300)
    env.update(s,1200,600)
    assert(attempts==1 and prev==-73 and nextWeather==-73)
    env.update(s,1300,800)
    assert(prev==53 and nextWeather==53)
    env.clear(s)
    assert(prev==41 and nextWeather==41 and clockWrites==0)
`))
