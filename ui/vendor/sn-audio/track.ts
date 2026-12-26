import { createDebug } from '../sn-debug/console.mjs'
const SN = { Debug: createDebug(globalThis, 'sn-audio') }
import { createTrackOutput, watchOutput } from './output'

export type Cue = {
  startMs:number; endMs:number; offsetMs:number
  fadeInMs:number; fadeOutMs:number; volume:number
}

export function cueLevel(c:Pick<Cue,'startMs'|'endMs'|'fadeInMs'|'fadeOutMs'>,t:number){
  return Math.min(1,c.fadeInMs?(t-c.startMs)/c.fadeInMs:1,c.fadeOutMs?(c.endMs-t)/c.fadeOutMs:1)
}

// Only allocate decoded PCM when the embedded media player fails. A seek
// replaces the one-shot source, without fetching or decoding a second time.
function bufferPlayer(ended:()=>void,refresh:()=>void,failed:(reason:string)=>void){
  const ctx=createTrackOutput()
  const monitor=watchOutput(ctx,reason=>failed(reason+' · '+ctx.state+' · '+ctx.sampleRate+' Hz'))
  const gain=ctx.createGain()
  gain.connect(ctx.destination)
  let buffer:AudioBuffer|undefined, source:AudioBufferSourceNode|undefined
  let base=0, closed=false

  function pause(){
    monitor.pause()
    if(!source)return
    source.onended=null
    source.stop()
    source.disconnect()
    source=undefined
  }
  function resume(){
    if(!closed&&ctx.state==='suspended')void ctx.resume().catch(()=>{})
  }
  function listen(enabled:boolean){
    if(enabled){
      window.addEventListener('pointerdown',resume,true)
      window.addEventListener('keydown',resume,true)
    }else{
      window.removeEventListener('pointerdown',resume,true)
      window.removeEventListener('keydown',resume,true)
    }
  }
  ctx.onstatechange=()=>{
    if(closed)return
    listen(ctx.state==='suspended')
    if(ctx.state==='running'&&buffer)refresh()
  }
  if(ctx.state==='suspended'){listen(true);resume()}

  return {
    async decode(data:Blob){
      const bytes=await data.arrayBuffer()
      if(closed)return
      const result=await ctx.decodeAudioData(bytes)
      if(!closed)buffer=result
    },
    get duration(){return buffer?.duration??0},
    sync(offset:number,volume:number){
      if(!buffer)return
      if(ctx.state!=='running'){monitor.check();return}
      const now=ctx.currentTime
      if(!source||Math.abs(now-base-offset)>.25){
        pause()
        gain.gain.cancelScheduledValues(now)
        gain.gain.setValueAtTime(volume,now)
        source=ctx.createBufferSource()
        source.buffer=buffer
        source.connect(gain)
        source.onended=ended
        base=now-offset
        source.start(now,offset)
        monitor.check()
      }else{
        gain.gain.linearRampToValueAtTime(volume,now+.03)
      }
    },
    pause,
    close(){
      closed=true
      monitor.stop()
      listen(false)
      ctx.onstatechange=null
      pause()
      buffer=undefined
      gain.disconnect()
      void ctx.close().catch(()=>{})
    }
  }
}

// Timed playback for scenes or other synchronized UIs. Callers resolve their
// file catalog first. A late decode catches up to the supplied clock.
export function playTrack(file:string,path:URL,music:Cue,clock:()=>number,
  report:(code:string,reason:string)=>void, ended?:()=>void){
  if(path.origin!==location.origin&&!/^https:\/\/cfx-nui-[a-z0-9_-]+$/.test(path.origin)){
    report('music_catalog','invalid_url')
    return
  }
  const audio=new Audio()
  const request=new AbortController()
  let closed=false, ready=false, started=false, timer=0, url=''
  let watchdog=0, data:Blob|undefined, player:ReturnType<typeof bufferPlayer>|undefined
  function disarm(){
    window.removeEventListener('pointerdown',retry,true)
    window.removeEventListener('keydown',retry,true)
  }
  function releaseMedia(){
    disarm()
    audio.onended=audio.onerror=audio.onplaying=audio.onloadedmetadata=audio.oncanplay=null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    if(url)URL.revokeObjectURL(url)
    url=''
  }
  function stop(){
    if(closed)return
    closed=true
    request.abort()
    window.clearTimeout(timer)
    window.clearTimeout(watchdog)
    if(player)player.close()
    else releaseMedia()
    data=undefined
  }
  function finish(){
    if(closed)return
    stop()
    ended?.()
  }
  function fail(code:string,reason=''){
    if(closed)return
    stop()
    report(code,reason)
  }
  async function recover(reason:string){
    if(closed||player)return
    if(!data||typeof AudioContext==='undefined')return fail('music_decode',reason)
    SN.Debug.Warn('music_media',file,data.size,reason,audio.error?.message??'', 'at',audio.currentTime)
    ready=started=false
    window.clearTimeout(watchdog)
    watchdog=window.setTimeout(()=>fail('music_timeout',reason),10000)
    try{
      try{player=bufferPlayer(finish,update,detail=>fail('music_output',detail))}
      catch{return fail('music_output','AudioContext')}
      releaseMedia()
      update()
      if(closed)return
      await player.decode(data)
      if(closed)return
      data=undefined
      window.clearTimeout(watchdog)
      SN.Debug.Info('music_web_audio',file,player.duration,'decoded')
      ready=true
      update()
    }catch(error){
      const detail=error instanceof Error?error.name:'Web Audio'
      fail('music_decode',reason+' · '+detail)
    }
  }
  function retry(){
    disarm()
    started=false
    update()
  }
  function update(){
    if(closed)return
    const t=clock()
    window.clearTimeout(timer)
    if(t>=music.endMs)return finish()
    if(!ready){
      timer=window.setTimeout(update,music.endMs-t)
      return
    }
    if(t<music.startMs){
      player?.pause()
      if(started){audio.pause();started=false;disarm()}
      timer=window.setTimeout(update,music.startMs-t)
      return
    }
    const offset=(music.offsetMs+t-music.startMs)/1000
    const duration=player?.duration??audio.duration
    if(music.offsetMs>=duration*1000)
      return fail('music_offset',music.offsetMs/1000+' s ≥ '+duration.toFixed(2)+' s')
    if(offset>=duration)return finish()
    const volume=music.volume*.01*cueLevel(music,t)
    if(player){
      try{player.sync(offset,volume)}
      catch{return fail('music_error','Web Audio')}
    }else{
      audio.volume=volume
      if(!audio.seeking&&Math.abs(audio.currentTime-offset)>(started ? .25 : .05)){
        try{audio.currentTime=offset}
        catch{void recover('Seek');return}
      }
      if(!started){
        started=true
        audio.play().catch(err=>{
          if(closed||!started||player)return
          if(err.name!=='NotAllowedError')return recover(err.name)
          SN.Debug.Warn('music_autoplay',file,err.name)
          window.addEventListener('pointerdown',retry,true)
          window.addEventListener('keydown',retry,true)
        })
        if(closed||player)return
      }
    }
    // Audio has its own clock. Only sample volume while a fade is in progress.
    const fadeAt=music.endMs-music.fadeOutMs
    const step=t<music.startMs+music.fadeInMs||t>=fadeAt?32:fadeAt-t
    timer=window.setTimeout(update,Math.min(step,music.endMs-t))
  }
  watchdog=window.setTimeout(()=>{
    if(data)void recover('Metadata timeout')
    else fail('music_timeout')
  },10000)
  audio.onended=finish
  audio.onerror=()=>void recover('MediaError '+(audio.error?.code??'?'))
  audio.onloadedmetadata=audio.oncanplay=()=>{
    if(closed||ready||!(audio.duration>0))return
    window.clearTimeout(watchdog)
    ready=true
    update()
  }
  audio.onplaying=update
  audio.preload='auto'
  // Fetch one packaged asset. Seeking in a local blob does not require the
  // NUI host to service range requests, including when previewing mid-song.
  fetch(path.href,{signal:request.signal,cache:'no-store',redirect:'error'}).then(async response=>{
    if(closed)return
    if(!response.ok)return fail('music_fetch','HTTP '+response.status)
    const asset=await response.blob()
    if(closed)return
    if(!asset.size)return fail('music_empty')
    if(asset.size>4194304)return fail('music_fetch','>4 MiB')
    data=asset
    const type=file.endsWith('.mp3')?'audio/mpeg':file.endsWith('.ogg')?'audio/ogg':'audio/wav'
    url=URL.createObjectURL(data.slice(0,data.size,type))
    audio.src=url
  }).catch(err=>fail('music_fetch',err.name))
  update()
  return {update,stop}
}
