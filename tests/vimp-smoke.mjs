// Optional integration test. Only run with a local VI:MP server binary.
// All scripts and data live in a fresh temporary directory. Never use a real server.cfg.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, cpSync, appendFileSync, writeFileSync, rmSync, realpathSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import arrival from '../templates/ankunft.json' with {type:'json'}

if (!process.argv[2]) throw Error('Usage: node tests/vimp-smoke.mjs <vimp-server> [package]')
const bin=realpathSync(process.argv[2])
const src=resolve(process.argv[3] || fileURLToPath(new URL('../',import.meta.url)))
const bot=process.argv[4] && realpathSync(process.argv[4])
const base=realpathSync(tmpdir())
const cwd=mkdtempSync(join(base,'sn-scene-smoke-'))
const dir=join(cwd,'resources','sn-scene')
const args=['--bind','127.0.0.1:17837','--max','1','--cfg','server.cfg','--resources','resources']

// Verify the same bytes the launcher downloads, including the music glob.
async function checkMusic() {
  const url='http://127.0.0.1:17837/vimp/'
  const name='music/arrival.mp3'
  if(!existsSync(join(dir,name)))return
  const opts={signal:AbortSignal.timeout(4500),redirect:'error'}
  const index=await fetch(url+'files.json',opts)
  assert.equal(index.status,200)
  const {files}=await index.json()
  const file=files.find(f=>f.resource==='sn-scene'&&f.path===name)
  assert.ok(file,'Missing '+name+' from VI:MP client files')
  assert.match(file.sha256,/^[a-f0-9]{64}$/i)
  const response=await fetch(url+'file/'+file.sha256,opts)
  assert.equal(response.status,200)
  const bytes=Buffer.from(await response.arrayBuffer())
  assert.equal(bytes.length,file.size)
  // The download is sealed by VI:MP. Verify it against the public file index.
  assert.ok(bytes.length>0)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256.toLowerCase())
  console.log('SCENE_MUSIC_OK',bytes.length)
}

function boot(expect,withPlayer=false) {
  return new Promise((ok,fail)=>{
    const srv=spawn(bin,args,{cwd,windowsHide:true,stdio:'pipe'})
    let output='',closing=false,player,checkError
    const limit=setTimeout(()=>srv.kill(),12000)
    function log(chunk){
      output+=chunk.toString()
      if(withPlayer && !player && output.includes('SCENE_SAVED')){
        player=spawn(bot,['--server','127.0.0.1:17837','--count','1','--prefix','Demo','--seconds','4'],{cwd,windowsHide:true,stdio:'ignore'})
      }
      if(!closing && output.includes(expect)) {
        closing=true
        const check=expect==='SCENE_RELOADED_AND_REMOVED'?Promise.resolve():checkMusic()
        check.catch(err=>{checkError=err}).finally(()=>srv.stdin.write('quit\n'))
      }
    }
    srv.stdout.on('data',log)
    srv.stderr.on('data',log)
    srv.stdin.on('error',()=>{})
    srv.once('error',fail)
    srv.once('close',(code)=>{
      clearTimeout(limit)
      if(player?.exitCode===null)player.kill()
      if(checkError)return fail(checkError)
      if(!closing || code!==0 || /script error|stack traceback/i.test(output)) return fail(Error(output.slice(-2200)))
      console.log(expect)
      ok()
    })
  })
}

try{
  mkdirSync(dir,{recursive:true})
  for(const entry of ['debug_config.lua','sn_debug.lua','config.lua','schema.lua','fxmanifest.lua','web','server','client']) {
    cpSync(join(src,entry),join(dir,entry),{recursive:true})
  }
  if(existsSync(join(src,'music'))) cpSync(join(src,'music'),join(dir,'music'),{recursive:true})
  const mixer=process.env.SN_AUDIO_PACKAGE
  if(mixer){
    const root=realpathSync(mixer)
    const dst=join(cwd,'resources','sn-audio')
    for(const entry of ['fxmanifest.lua','debug_config.lua','sn_debug.lua','client.lua','web/index.html','web/app.js']){
      cpSync(join(root,entry),join(dst,entry))
    }
  }
  writeFileSync(join(cwd,'server.cfg'),'set sv_master 0\nset vimp_db "scene-test.db"\n'+
    (mixer?'ensure sn-audio\n':'')+'ensure sn-scene\n')
  const check=execFileSync(bin,['check','--resource-doctor',...args],{cwd,encoding:'utf8',windowsHide:true})
  console.log(check.slice(-650))
  appendFileSync(join(dir,'fxmanifest.lua'),"\nserver_script 'probe.lua'\n")
  writeFileSync(join(dir,'probe.lua'),`
    CreateThread(function()
      Wait(100)
      local id='test_intro'
      local scene={version=1,id=id,name='Überflug',duration=14000,
        titles={{startMs=10500,endMs=14000,fadeInMs=400,fadeOutMs=800,position='center',
          title='[Vice City](#ffaa77)',subtitle='Willkommen'}},
        music={track='arrival',startMs=0,endMs=14000,offsetMs=3500,fadeInMs=0,fadeOutMs=1000,volume=35},
        weather='am_drizzle',time={hour=0,minute=7},
        timecycle={enabled=true,fadeOutMs=700,keys={
          {t=0,modifier='ARCADE_TL_1',strength=1,blendMs=400},
          {t=5500,modifier='0x8074D52B',strength=0.4,blendMs=1500},
          {t=12500,modifier='',strength=0,blendMs=500}}},
        timeKeys={{t=8500,hour=23,minute=15,direction='shortest',ease='smooth'}},
        weatherKeys={{t=5500,weather='am_clear',ease='linear'},{t=14000,weather='am_sunny',ease='hold'}},
        effects={saturation=0,contrast=120,vignette=35,letterbox=true,motionBlur=0,glow=40},actors={
          {id='heli',kind='vehicle',model='buzzard',x=0,y=0,z=10,route={{t=10000,x=10,y=10,z=60}}},
          {id='me',kind='player',vehicle='heli',seat=-1,x=0,y=0,z=10},
          {id='car',kind='vehicle',model='banshee',engine=true,x=0,y=0,z=0,route={
            {t=3000,x=0,y=35,z=0,speedMode='manual',speedKmh=72,drivingStyle='sport',stop=true},
            {t=10000,x=0,y=100,z=0,speedMode='full',drivingStyle='aggressive',stop=false}}},
          {id='first',kind='ped',model='player_one',x=0,y=5,z=0,animation={scenario='drink',startMs=2425},
            route={{t=1800,x=0,y=6,z=0,gait='run'}}},
          {id='second',kind='ped',model='player_zero',x=0,y=6,z=0,animation={dict='idle',clip='lean',startMs=8150}}
      },cameras={{x=0,y=0,z=10,t=0,yaw=0,pitch=0,fov=55,look='actor',target='heli',
          mode='orbit',orbit={radius=4,speed=-20,angle=0,height=1},point={x=0,y=0,z=0}},
          {x=2,y=2,z=20,t=12000,yaw=0,pitch=0,fov=55,mode='follow',actor='heli'}}}
      local entries=SceneStore.list()
      local arrival=json.decode([==[${JSON.stringify(arrival)}]==])
      if #entries==0 then
        assert(SceneStore.save(arrival,''))
        local rev=assert(SceneStore.save(scene,''))
        assert(SceneStore.get(id).revision==rev)
        print('SCENE_SAVED')
      else
        local row=assert(SceneStore.get(id))
        assert(#entries==2 and row.scene.name==scene.name and row.scene.actors[1].route[1].z==60)
        assert(row.scene.weather=='am_drizzle' and row.scene.time.hour==0 and row.scene.time.minute==7)
        assert(row.scene.timeKeys[1].direction=='shortest' and row.scene.weatherKeys[2].t==14000)
        local tc=row.scene.timecycle
        assert(tc.enabled and tc.fadeOutMs==700 and tc.keys[1].modifier=='ARCADE_TL_1')
        assert(tc.keys[2].modifier=='0x8074D52B' and tc.keys[2].strength==0.4)
        assert(tc.keys[3].modifier=='' and tc.keys[3].blendMs==500)
        assert(row.scene.effects.saturation==0 and row.scene.effects.contrast==120 and row.scene.effects.vignette==35)
        assert(row.scene.effects.letterbox==true and row.scene.effects.motionBlur==0)
        assert(row.scene.effects.glow==40 and row.scene.cameras[1].orbit.speed==-20)
        assert(row.scene.actors[4].route[1].gait=='run' and row.scene.actors[4].route[1].t==1800)
        assert(row.scene.titles[1].title=='[Vice City](#ffaa77)' and row.scene.titles[1].endMs==14000)
        assert(row.scene.music.track=='arrival' and row.scene.music.offsetMs==3500)
        local intro=assert(SceneStore.get(arrival.id))
        assert(#intro.scene.cameras==#arrival.cameras and #intro.scene.actors==#arrival.actors)
        assert(intro.scene.cameras[1].target=='shamal' and intro.scene.actors[2].seat==0)
        assert(SceneStore.delete(arrival.id,intro.revision))
        assert(row.scene.cameras[2].actor=='heli' and row.scene.actors[2].seat==-1)
        local route=row.scene.actors[3].route
        assert(route[1].speedMode=='manual' and route[1].speedKmh==72 and route[1].drivingStyle=='sport' and route[1].stop==true)
        assert(route[2].speedMode=='full' and route[2].drivingStyle=='aggressive' and route[2].stop==false)
        assert(row.scene.actors[4].animation.startMs==2425 and row.scene.actors[5].animation.startMs==8150)
        assert(SceneStore.delete(id,row.revision))
        assert(#SceneStore.list()==0)
        print('SCENE_RELOADED_AND_REMOVED')
      end
    end)
  `)
  if(bot){
    const consumer=join(cwd,'resources','consumer')
    mkdirSync(consumer)
    writeFileSync(join(consumer,'fxmanifest.lua'),"fx_version 'cerulean'\ngame 'common'\nserver_script 'consumer.lua'\n")
    writeFileSync(join(consumer,'consumer.lua'),`
      local finished=0
      AddEventHandler('sn-scene:finished',function(src,id,why,key)
        local expected=finished==0 and '${arrival.id}' or 'test_intro'
        assert(id==expected and why=='stopped' and key)
        finished=finished+1
      end)
      AddEventHandler('playerJoining', function()
        local src=tonumber(source)
        CreateThread(function()
          Wait(150)
          local api=exports['sn-scene']
          assert(#api:ListScenes()==2)
          local yes,key=api:PlayScene(src,'${arrival.id}')
          assert(yes and key and api:IsPlaying(src))
          assert(api:StopScene(src,key))
          Wait(50)
          assert(not api:IsPlaying(src) and finished==1)
          TriggerEvent('sn-scene:play',src,'test_intro')
          Wait(50)
          assert(api:IsPlaying(src))
          TriggerEvent('sn-scene:stop',src)
          Wait(50)
          assert(not api:IsPlaying(src) and finished==2)
          print('SCENE_EXPORTS_AND_EVENTS_OK')
        end)
      end)
    `)
    appendFileSync(join(cwd,'server.cfg'),'ensure consumer\n')
  }
  await boot(bot?'SCENE_EXPORTS_AND_EVENTS_OK':'SCENE_SAVED',!!bot)
  await boot('SCENE_RELOADED_AND_REMOVED')
}finally{
  assert.equal(dirname(realpathSync(cwd)),base)
  assert.ok(cwd.startsWith(join(base,'sn-scene-smoke-')))
  rmSync(cwd,{recursive:true,force:true})
}
