import { expect, test, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const source=resolve('../music/arrival.mp3')
const origin='https://cfx-nui-sn-scene'
const music={track:'arrival',startMs:1000,endMs:30000,volume:35,offsetMs:3000,fadeInMs:100,fadeOutMs:100}

test.use({headless:true,launchOptions:{args:['--mute-audio','--autoplay-policy=no-user-gesture-required']}})

async function openScene(page:Page){
  test.skip(!existsSync(source),'Optionale lokale music/arrival.mp3 ist nicht installiert.')
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  let ready=false
  await page.route('**/*',route=>{
    const request=route.request()
    const url=new URL(request.url())
    if(url.origin===origin&&url.pathname.startsWith('/web/')){
      return route.fulfill({path:resolve('../web',url.pathname.slice(5))})
    }
    if(url.origin===origin&&url.pathname==='/music/arrival.mp3'){
      return route.fulfill({path:source,contentType:'audio/mpeg'})
    }
    if(url.href==='https://sn-scene/ready'){
      if(request.method()==='POST')ready=true
      return route.fulfill({json:{ok:true},headers:{
        'access-control-allow-origin':origin,
        'access-control-allow-methods':'POST, OPTIONS',
        'access-control-allow-headers':'Content-Type',
      }})
    }
    return route.abort()
  })
  await page.addInitScript(()=>{
    // Observe real playback, including seeks and decoding. Do not replace the media engine.
    const w=window as any
    w.failures=[]
    window.addEventListener('scene-music-error',e=>w.failures.push((e as CustomEvent).detail))
    const play=HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play=function(){
      w.audio=this
      return play.call(this)
    }
  })
  await page.goto(origin+'/web/index.html')
  await expect.poll(()=>ready).toBe(true)
  const send=(action:string,data:object={})=>page.evaluate(payload=>{
    window.dispatchEvent(new MessageEvent('message',{data:payload}))
  },{action,data})
  const state=()=>page.evaluate(()=>{
    const a:HTMLAudioElement|undefined=(window as any).audio
    return {
      playing:a instanceof HTMLAudioElement&&!a.paused&&!a.seeking&&a.readyState>=2,
      released:a?.paused&&!a.hasAttribute('src'),
      position:a?.currentTime??0, volume:a?.volume,
      failures:(window as any).failures, error:a?.error?.message,
    }
  })
  const check=async(second:number)=>{
    await expect.poll(state).toMatchObject({playing:true,failures:[],error:undefined})
    expect((await state()).volume).toBeCloseTo(.35)
    await expect.poll(async()=>Math.abs((await state()).position-second)).toBeLessThan(2)
    const initial=(await state()).position
    await expect.poll(async()=>(await state()).position).toBeGreaterThan(initial+.1)
  }
  return {send,state,check,errors}
}

test('Eigene MP3 im echten Audioplayer starten, synchronisieren, freigeben und erneut starten',async({page})=>{
  const {send,state,check,errors}=await openScene(page)
  await send('media',{t:2500,file:'arrival.mp3',music})
  await check(4.5)
  await send('mediaSync',{t:11000})
  await check(13)
  await send('mediaStop')
  await expect.poll(state).toMatchObject({released:true,failures:[]})
  await send('media',{t:1500,file:'arrival.mp3',music:{...music,offsetMs:500}})
  await check(1)
  await send('mediaStop')
  await expect.poll(state).toMatchObject({released:true,failures:[]})
  expect(errors).toEqual([])
})

test('Nach MediaError 3 dieselbe MP3 mit Web Audio dekodieren, springen und sauber neu starten',async({page})=>{
  const {send,state,check,errors}=await openScene(page)
  await page.evaluate(()=>{
    // Fail the first HTML player only. Leave decoding, gain and the audio clock to Edge.
    const w=window as any
    const trace=w.trace={attempts:0,decodes:0,starts:[] as object[],stops:[] as AudioBufferSourceNode[]}
    const play=HTMLAudioElement.prototype.play
    HTMLAudioElement.prototype.play=function(){
      const playing=play.call(this)
      if(++trace.attempts===1){
        Object.defineProperty(this,'error',{value:{code:MediaError.MEDIA_ERR_DECODE}})
        this.dispatchEvent(new Event('error'))
      }
      return playing
    }
    const decode=AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData=function(...args){
      trace.decodes++
      w.ctx=this
      return decode.apply(this,args).then(buffer=>{w.decoded=buffer;return buffer})
    }
    const createGain=AudioContext.prototype.createGain
    AudioContext.prototype.createGain=function(){
      w.gain=createGain.call(this)
      w.meter=this.createAnalyser()
      w.gain.connect(w.meter)
      return w.gain
    }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      start.apply(this,args)
      trace.starts.push({node:this,offset:args[1],when:args[0]})
    }
    const stop=AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop=function(...args){
      stop.apply(this,args)
      trace.stops.push(this)
    }
  })
  const snapshot=()=>page.evaluate(()=>{
    const {ctx,gain,decoded,trace,failures}=window as any
    const latest=trace.starts.at(-1)
    return {
      attempts:trace.attempts,decodes:trace.decodes,starts:trace.starts.length,stops:trace.stops.length,
      ordered:trace.stops.every((node:AudioBufferSourceNode,i:number)=>node===trace.starts[i]?.node),
      decoded:decoded instanceof AudioBuffer&&latest?.node.buffer===decoded,
      volume:gain instanceof GainNode?gain.gain.value:null,
      offset:latest?.offset,elapsed:ctx?.currentTime-latest?.when,context:ctx?.state,failures,
    }
  })
  await send('media',{t:2500,file:'arrival.mp3',music})
  await expect.poll(snapshot).toMatchObject({
    attempts:1,decodes:1,starts:1,stops:0,decoded:true,context:'running',failures:[],
  })
  await expect.poll(async()=>(await snapshot()).elapsed).toBeGreaterThan(.1)
  // Measure the signal after the gain node, without recording or unmuting the browser.
  await expect.poll(()=>page.evaluate(()=>{
    const meter:AnalyserNode=(window as any).meter
    const samples=new Float32Array(meter.fftSize)
    meter.getFloatTimeDomainData(samples)
    return samples.some(value=>Math.abs(value)>.0001)
  })).toBe(true)
  const first=await snapshot()
  expect(first.volume).toBeCloseTo(.35)
  expect(Math.abs(first.offset-4.5)).toBeLessThan(2)
  expect((await state()).released).toBe(true)
  await send('mediaSync',{t:11000})
  await expect.poll(snapshot).toMatchObject({decodes:1,starts:2,stops:1,ordered:true,decoded:true})
  expect((await snapshot()).offset).toBeCloseTo(13,1)
  await send('mediaStop')
  await expect.poll(snapshot).toMatchObject({context:'closed',stops:2,ordered:true,failures:[]})
  await send('media',{t:1500,file:'arrival.mp3',music:{...music,offsetMs:500}})
  await check(1)
  await send('mediaStop')
  await expect.poll(state).toMatchObject({released:true,failures:[]})
  expect(await snapshot()).toMatchObject({attempts:2,starts:2,decodes:1,context:'closed',failures:[]})
  expect(errors).toEqual([])
})
