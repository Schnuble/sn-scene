import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'

const message=(page:Page,action:string,data:object={})=>page.evaluate(
  payload=>window.dispatchEvent(new MessageEvent('message',{data:payload})),{action,data})
const title={
  startMs:1000,endMs:5000,fadeInMs:1000,fadeOutMs:500,position:'center',
  title:'Willkommen in [Vice City](#ff9032)',subtitle:'[Schön](#80DBBF), dass du hier bist.',
}
const music={...title,track:'intro',offsetMs:3000,volume:60}
const sound=(page:Page)=>page.evaluate(()=>{
  const {sounds,failures,requested,revoked,code}=window as any
  const last=sounds.at(-1)
  return {count:sounds.length,failures,requested,revoked,code,src:last?.src,position:last?.currentTime,
    level:last?.volume,plays:last?.plays,paused:last?.paused,unloaded:last?.unloaded}
})

test.beforeEach(async({page})=>{
  await page.clock.install({time:new Date('2026-01-01T10:00:00Z')})
  await page.route('https://cfx-nui-sn-scene/web/**',route=>route.fulfill({
    path:resolve('../web',new URL(route.request().url()).pathname.slice('/web/'.length)),
  }))
  await page.addInitScript(()=>{
    const w=window as any
    w.sounds=[]
    w.failures=0
    w.revoked=[]
    window.addEventListener('scene-music-error',(e:any)=>{w.failures++;w.code=e.detail.code})
    URL.createObjectURL=()=>('blob:local-'+w.sounds.length)
    URL.revokeObjectURL=url=>w.revoked.push(url)
    w.Audio=class {
      path=''
      onloadedmetadata?:()=>void
      get src(){return this.path}
      set src(value:string){
        this.path=value
        if(value&&!w.deferMetadata)this.onloadedmetadata?.()
      }
      paused=true
      plays=0
      unloaded=false
      duration=120
      currentTime=0
      constructor(){ w.sounds.push(this) }
      async play(){
        this.plays++
        if(w.blocked)throw new DOMException('User action required','NotAllowedError')
        this.paused=false
      }
      pause(){this.paused=true}
      removeAttribute(name:string){if(name==='src')this.src=''}
      load(){this.unloaded=true}
    }
    window.fetch=async(url,options)=>{
      if(String(url).includes('/music/')){
        w.requested=String(url)
        w.signal=options?.signal
        if(w.deferFetch)await new Promise(resolve=>w.complete=resolve)
        return new Response('fixture',{status:w.statusCode??200})
      }
      w.announced=true
      return Response.json({ok:true})
    }
  })
  await page.goto('https://cfx-nui-sn-scene/web/index.html')
  await expect.poll(()=>page.evaluate(()=>(window as any).announced)).toBe(true)
  await page.clock.pauseAt(new Date('2026-01-01T10:00:10Z'))
})

test('Titel folgen der Szenenzeit, verwenden Text statt HTML und benötigen kein Game View',async({page})=>{
  const titles=[title,{...title,position:'bottom',startMs:5000,endMs:8000,title:'<img src=x> [alt](red)',subtitle:''}]
  const caption=page.locator('[data-scene-title]')
  await message(page,'media',{t:0,titles})
  await expect(caption).toHaveCount(0)
  await page.clock.runFor(1500)
  await expect(caption).toHaveText('Willkommen in Vice CitySchön, dass du hier bist.')
  await expect(caption.getByText('Vice City',{exact:true})).toHaveCSS('color','rgb(255, 144, 50)')
  await expect(caption.getByText('Schön',{exact:true})).toHaveCSS('color','rgb(128, 219, 191)')
  await expect(caption).toHaveCSS('pointer-events','none')
  expect(await caption.evaluate(el=>(el.getAnimations()[0].effect as KeyframeEffect)
    .getKeyframes().map(k=>[k.offset,Number(k.opacity)]))).toEqual([[0,0],[.25,1],[.875,1],[1,0]])
  await expect(page.locator('canvas')).toHaveCount(0)
  expect((await sound(page)).count).toBe(0)
  await message(page,'mediaSync',{t:5200})
  await expect(caption).toHaveAttribute('data-scene-title','bottom')
  await expect(caption).toHaveText('<img src=x> [alt](red)')
  await expect(caption.locator('img')).toHaveCount(0)
  await page.clock.runFor(2800)
  await expect(caption).toHaveCount(0)
})

test('Musik startet zur richtigen Zeit, blendet und springt beim Vorschau-Einstieg zur richtigen Stelle',async({page})=>{
  await message(page,'media',{t:0,music,file:'Cue A.ogg'})
  await expect.poll(()=>sound(page)).toMatchObject({plays:0,src:'blob:local-1',requested:'https://cfx-nui-sn-scene/music/Cue%20A.ogg'})
  await page.clock.runFor(1000)
  expect(await sound(page)).toMatchObject({plays:1,position:3,level:0})
  await page.clock.runFor(500)
  expect((await sound(page)).level).toBeCloseTo(.3,1)
  await page.clock.runFor(700)
  expect((await sound(page)).level).toBeCloseTo(.6)
  await message(page,'mediaSync',{t:4750})
  expect(await sound(page)).toMatchObject({plays:1,position:6.75,level:.3})
  await page.clock.runFor(250)
  expect(await sound(page)).toMatchObject({paused:true,unloaded:true,src:'',revoked:['blob:local-1']})
  await message(page,'media',{t:3200,music,file:'Cue A.ogg'})
  await expect.poll(()=>sound(page)).toMatchObject({plays:1,position:5.2,level:.6})
  await message(page,'mediaStop')
  expect(await sound(page)).toMatchObject({paused:true,unloaded:true,failures:0})
})

test('Abbruch verwirft verzögertes Autoplay und ungültige Dateinamen laden keine Medien',async({page})=>{
  await page.evaluate(()=>{(window as any).blocked=true})
  await message(page,'media',{t:2000,music,file:'local.mp3',titles:[title]})
  await expect(page.locator('[data-scene-title]')).toHaveCount(1)
  await message(page,'resume')
  await page.evaluate(()=>{(window as any).blocked=false})
  await page.keyboard.press('Space')
  await page.clock.runFor(7000)
  await expect(page.locator('[data-scene-title]')).toHaveCount(0)
  expect(await sound(page)).toMatchObject({plays:1,paused:true,unloaded:true})
  for(const file of ['../test.mp3','https://example.org/a.wav','bad.exe','x.ogg?x=/',''])
    await message(page,'media',{t:2000,music,file})
  expect(await sound(page)).toMatchObject({count:1,failures:5})
})

test('Ungültiger Songstart meldet sich im Editor und unterbricht die Einblendung nicht',async({page})=>{
  await message(page,'media',{t:2000,titles:[title],music:{...music,offsetMs:120000},file:'short.ogg'})
  await expect.poll(()=>sound(page)).toMatchObject({plays:0,unloaded:true,failures:1,code:'music_offset'})
  await expect(page.locator('[data-scene-title]')).toHaveCount(1)
})

test('Eine verspätete Wiedergabe folgt der Szenenzeit und wird bei Ersatz vollständig beendet',async({page})=>{
  await page.evaluate(()=>{(window as any).blocked=true})
  await message(page,'media',{t:1000,music,file:'Cue_B.wav'})
  await expect.poll(()=>sound(page)).toMatchObject({plays:1})
  await page.clock.runFor(1750)
  await page.evaluate(()=>{(window as any).blocked=false})
  await page.keyboard.press('Space')
  expect(await sound(page)).toMatchObject({plays:2,position:4.75,paused:false,level:.6})
  await message(page,'media',{t:1300,titles:[title]})
  expect(await sound(page)).toMatchObject({count:1,paused:true,unloaded:true,failures:0})
  await message(page,'close')
  await expect(page.locator('[data-scene-title]')).toHaveCount(0)
})

test('Erst nach Metadaten springen und zwischenzeitliche Zeitänderungen berücksichtigen',async({page})=>{
  await page.evaluate(()=>{(window as any).deferMetadata=true})
  await message(page,'media',{t:1500,music,file:'test.mp3'})
  await expect.poll(()=>sound(page)).toMatchObject({plays:0,position:0,src:'blob:local-1'})
  await message(page,'mediaSync',{t:3300})
  await page.evaluate(()=>(window as any).sounds[0].onloadedmetadata())
  expect(await sound(page)).toMatchObject({plays:1,position:5.3,failures:0})
  await page.evaluate(()=>(window as any).sounds[0].onerror())
  await expect.poll(()=>sound(page)).toMatchObject({code:'music_decode',revoked:['blob:local-1'],failures:1})
})

test('Fehlende Datei und abgebrochenes Laden bleiben unterscheidbar',async({page})=>{
  await page.evaluate(()=>{(window as any).statusCode=404})
  await message(page,'media',{t:1100,music,file:'missing.mp3'})
  await expect.poll(()=>sound(page)).toMatchObject({code:'music_fetch',failures:1,plays:0})
  await page.evaluate(()=>{Object.assign(window,{deferFetch:true,statusCode:200})})
  await message(page,'media',{t:1300,music,file:'late.mp3'})
  await message(page,'mediaStop')
  expect(await page.evaluate(()=>{const w=window as any;w.complete();return w.signal.aborted})).toBe(true)
  await page.clock.runFor(12000)
  expect(await sound(page)).toMatchObject({plays:0,failures:1,src:'',revoked:[]})
})

for(const deviceError of [true,false]){
  test('Ausgabefehler getrennt vom Dateiformat melden · '+(deviceError?'Gerätefehler':'Uhr steht'),async({page})=>{
    await page.evaluate(()=>{
      const w=window as any
      w.AudioContext=class extends EventTarget {
        state='suspended'
        sampleRate=44100
        currentTime=0
        constructor(){super();w.context=this}
        createGain(){return {connect(){},disconnect(){}}}
        async decodeAudioData(){w.decoded=true;return {duration:60}}
        async resume(){}
        async close(){w.closedCount=(w.closedCount??0)+1}
      }
    })
    await message(page,'media',{t:1100,music,file:'test.mp3'})
    await expect.poll(()=>sound(page)).toMatchObject({plays:1})
    await page.evaluate(()=>(window as any).sounds[0].onerror())
    await expect.poll(()=>page.evaluate(()=>!!(window as any).decoded)).toBe(true)
    if(deviceError)await page.evaluate(()=>(window as any).context.dispatchEvent(new Event('error')))
    await page.clock.runFor(2700)
    expect(await sound(page)).toMatchObject({code:'music_output',unloaded:true,paused:true,failures:1})
    expect(await page.evaluate(()=>(window as any).closedCount)).toBe(1)
  })
}

test('Abbruch während der zweiten Dekodierung verhindert spätes Abspielen',async({page})=>{
  await page.evaluate(()=>{
    const w=window as any
    w.AudioContext=class {
      state='running'
      createGain(){return {connect(){},disconnect(){}}}
      decodeAudioData(){return new Promise(resolve=>w.complete=resolve)}
      createBufferSource(){w.staleStart=true}
      async close(){w.closedCount=(w.closedCount??0)+1}
    }
  })
  await message(page,'media',{t:1100,music,file:'late.mp3'})
  await expect.poll(()=>sound(page)).toMatchObject({plays:1})
  await page.evaluate(()=>(window as any).sounds[0].onerror())
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).complete)).toBe('function')
  await message(page,'mediaStop')
  await page.evaluate(()=>(window as any).complete({duration:5}))
  await page.clock.runFor(12000)
  expect(await page.evaluate(()=>[(window as any).closedCount,!!(window as any).staleStart])).toEqual([1,false])
  expect(await sound(page)).toMatchObject({unloaded:true,paused:true,failures:0,revoked:['blob:local-1']})
})
