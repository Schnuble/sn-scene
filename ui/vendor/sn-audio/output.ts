import { createDebug } from '../sn-debug/console.mjs'
const SN = { Debug: createDebug(globalThis, 'sn-audio') }
/** Shared client audio for Sixnature. Each NUI document owns one output.
 * The standalone Lua mixer can also play files from other packaged NUIs. */
export type SoundStop = (() => void) & {
  pause(): void
  resume(): void
  setVolume(level: number): void
  seek(seconds: number): void
}
export type FileOptions = {
  volume: number
  offset?: number
  loop?: boolean
  onError?: (reason:string) => void
  onEnded?: () => void
}

let shared: AudioContext | undefined
let retryAfter=0
const broken = new WeakSet<AudioContext>()
const active = new Set<SoundStop>()
const limit = (v:number) => Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0

export function getAudioContext(): AudioContext | undefined {
  if(typeof AudioContext==='undefined')return
  if(shared && shared.state!=='closed' && !broken.has(shared))return shared
  if(Date.now()<retryAfter)return
  try {
    const ctx = new AudioContext()
    shared=ctx
    ctx.addEventListener?.('error',()=>{
      if(ctx.state==='closed'||broken.has(ctx))return
      broken.add(ctx)
      SN.Debug.Warn('output_error',ctx.state,ctx.sampleRate,ctx.currentTime)
      if(shared===ctx){
        shared=undefined
        retryAfter=Date.now()+2500
      }
      void ctx.close?.().catch(()=>{})
    })
    return ctx
  }catch{retryAfter=Date.now()+2500;return}
}

export function unlockAudio(){
  const ctx=getAudioContext()
  if(ctx?.state==='suspended')void ctx.resume().catch(()=>{})
}

if(typeof window!=='undefined'){
  window.addEventListener('pagehide',()=>{
    for(const stop of active)stop()
    const ctx=shared
    shared=undefined
    if(ctx&&ctx.state!=='closed')void ctx.close?.().catch(()=>{})
  })
  const retry=()=>{if(shared?.state==='suspended')unlockAudio()}
  window.addEventListener('pointerdown',retry,true)
  window.addEventListener('keydown',retry,true)
  if(typeof navigator!=='undefined')navigator.mediaDevices?.addEventListener?.('devicechange',()=>{
    retryAfter=0
    retry()
  })
}

// A dedicated context for seekable long tracks. Close when their scene exits.
export function createTrackOutput(){
  return new AudioContext({latencyHint:'playback'})
}

// A successful decode only proves that the input was readable. Check the
// destination separately, including a context that never leaves "suspended".
export function watchOutput(ctx:AudioContext, failed:(reason:string)=>void){
  let timer=0, stopped=false
  function stop(){
    stopped=true
    window.clearTimeout(timer)
    ctx.removeEventListener?.('error',error)
  }
  function error(){
    if(stopped)return
    stop()
    failed('output_error')
  }
  ctx.addEventListener?.('error',error)
  return {
    check(){
      if(stopped||timer)return
      const start=ctx.currentTime
      timer=window.setTimeout(()=>{
        timer=0
        if(stopped)return
        if(ctx.state!=='running'||ctx.currentTime<=start){
          stop()
          failed(ctx.state==='suspended'?'output_suspended':'output_stalled')
        }
      },2500)
    },
    pause(){window.clearTimeout(timer);timer=0},
    stop
  }
}

export function playFile(url:string, options:FileOptions):SoundStop {
  const request=new AbortController()
  let ctx:AudioContext|undefined, buffer:AudioBuffer|undefined, source:AudioBufferSourceNode|undefined
  let gain:GainNode|undefined, base=0, paused=false, closed=false, level=limit(options.volume)
  let position=Math.max(0,options.offset??0), watchdog=0
  let monitor:ReturnType<typeof watchOutput>|undefined
  function disconnect(){
    if(!source)return
    source.onended=null
    source.stop()
    source.disconnect()
    source=undefined
  }
  function stop(){
    if(closed)return
    closed=true
    active.delete(handle)
    window.clearTimeout(watchdog)
    monitor?.stop()
    request.abort()
    ctx?.removeEventListener?.('statechange',changed)
    disconnect()
    gain?.disconnect()
    buffer=undefined
  }
  function fail(reason:string){
    if(closed)return
    stop()
    options.onError?.(reason)
  }
  function ended(){
    if(closed)return
    stop()
    options.onEnded?.()
  }
  function outputError(){fail('output_error')}
  function changed(){
    if(!ctx||closed)return
    if(ctx.state==='closed')return outputError()
    if(ctx.state==='running'&&!source)start()
  }
  function start(){
    if(!ctx||!buffer||!gain||closed||paused||source)return
    monitor?.check()
    if(ctx.state!=='running'){
      if(ctx.state==='closed')return outputError()
      void ctx.resume().catch(()=>{})
      return
    }
    if(options.loop)position%=buffer.duration
    if(position>=buffer.duration)return ended()
    try{
      source=ctx.createBufferSource()
      source.buffer=buffer
      source.loop=!!options.loop
      source.onended=ended
      source.connect(gain)
      base=ctx.currentTime-position
      source.start(0,position)
    }catch{fail('play_error')}
  }
  const handle:SoundStop=Object.assign(stop,{
    setVolume(value:number){
      level=limit(value)
      if(gain&&ctx&&!closed)gain.gain.setTargetAtTime(level,ctx.currentTime,.008)
    },
    pause(){
      if(paused||closed)return
      paused=true
      monitor?.pause()
      if(source&&ctx)position=ctx.currentTime-base
      disconnect()
    },
    resume(){
      if(closed)return
      paused=false
      start()
    },
    seek(seconds:number){
      if(closed||!Number.isFinite(seconds)||seconds<0)return
      position=seconds
      disconnect()
      start()
    }
  })
  async function load(){
    if(closed)return
    let phase='load_error'
    try{
      const path=new URL(url,document.baseURI)
      if(path.origin!==location.origin && !/^https:\/\/cfx-nui-[a-z0-9_-]+$/.test(path.origin))return fail('invalid_url')
      const response=await fetch(path.href,{signal:request.signal,cache:'no-store',redirect:'error'})
      if(!response.ok)return fail('http_'+response.status)
      const bytes=await response.arrayBuffer()
      if(closed)return
      if(!bytes.byteLength||bytes.byteLength>4194304)return fail('invalid_size')
      phase='output_error'
      ctx=getAudioContext()
      if(!ctx)return outputError()
      monitor=watchOutput(ctx,fail)
      ctx.addEventListener?.('statechange',changed)
      gain=ctx.createGain()
      gain.gain.value=level
      gain.connect(ctx.destination)
      phase='decode_error'
      const decoded=await ctx.decodeAudioData(bytes)
      if(closed)return
      window.clearTimeout(watchdog)
      buffer=decoded
      start()
    }catch{fail(phase)}
  }
  active.add(handle)
  watchdog=window.setTimeout(()=>fail('timeout'),12000)
  void Promise.resolve().then(load)
  return handle
}
