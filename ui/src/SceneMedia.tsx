import { useLayoutEffect, useRef, useState } from 'react'
import { cueLevel, fonts, logoUrl, validLogoFile, type Cue, type FontId, type LogoCue, type MusicCue, type TitleCue } from './scene'
import { soundtrack } from './soundtrack'
import { plain, runs } from './titleText'
import { useLang } from './fields'

// React escapes all text, including incomplete markup while editing.
export function RichText({text}:{text:string}){
  return <>{runs(text).map(({text:part,color},i)=>color?<span key={i} style={{color}}>{part}</span>:part)}</>
}

// The same keyframes drive live playback and the static playhead preview.
// The browser handles the transition without sending frame updates from Lua.
function appearance(effect:LogoCue['effect'],level:number){
  const opacity=level
  switch(effect){
    case 'zoom':return {opacity,transform:'scale('+(.84+.16*level)+')'}
    case 'rise':return {opacity,transform:'translateY('+(1-level)*2.8+'vh)'}
    case 'wipe':return {opacity,clipPath:'inset(-50% '+(100-150*level)+'% -50% -50%)'}
    default:return {opacity}
  }
}

function useTransition(cue:Cue,time:number,playing:boolean,effect:LogoCue['effect']='fade'){
  const ref=useRef<HTMLDivElement>(null)
  const {startMs,endMs,fadeInMs,fadeOutMs}=cue
  useLayoutEffect(()=>{
    if(!playing||!ref.current||(!fadeInMs&&!fadeOutMs))return
    const duration=endMs-startMs
    const fade=ref.current.animate([
      {...appearance(effect,fadeInMs?0:1),offset:0},
      {...appearance(effect,1),offset:fadeInMs/duration},
      {...appearance(effect,1),offset:(duration-fadeOutMs)/duration},
      {...appearance(effect,fadeOutMs?0:1),offset:1},
    ],{duration,delay:startMs-time,fill:'both'})
    return ()=>fade.cancel()
  },[playing,time,startMs,endMs,fadeInMs,fadeOutMs,effect])
  return {ref,style:appearance(effect,cueLevel(cue,time))}
}

// Keep lettering and images inside the cinematic bars, including on 4:3 screens.
const inset='max(12vh, calc((100vh - 100vw / 2.39) / 2 + 3vh))'
const anchor=(position:TitleCue['position'])=>position==='center'?{top:'50%',translate:'0 -50%'}:{[position]:inset}

function lettering(id?:FontId){
  if(!id||id==='dm'||!Object.hasOwn(fonts,id))return
  return {fontFamily:fonts[id]+', DM, sans-serif',fontWeight:id==='dafoe'?400:id==='barlow'?800:undefined,
    letterSpacing:id==='dafoe'||id==='barlow'?'normal':undefined}
}

function Caption({cue,time,playing}:{cue:TitleCue;time:number;playing:boolean}){
  const {title,subtitle,position}=cue
  const {ref,style}=useTransition(cue,time,playing)
  const compact=plain(title).length>100||plain(subtitle).length>180
  return <div ref={ref} data-scene-title={position}
    className="absolute inset-x-[5%] text-center text-balance wrap-anywhere text-white"
    style={{...anchor(position),...style,textShadow:'0 .04em .14em #000a, 0 2px 14px #0008'}}>
    {title&&<div className="font-extrabold tracking-[-.036em] leading-[1.06]" style={{
      ...lettering(cue.font),fontSize:compact?'min(3vh, 2.8cqw)':position==='center'?'min(6.4vh, 5.4cqw)':'min(5.2vh, 4.7cqw)',
    }}><RichText text={title}/></div>}
    {subtitle&&<div className="font-medium leading-tight tracking-[.012em] text-white/95" style={{
      ...lettering(cue.subtitleFont),fontSize:compact?'min(1.95vh, 1.8cqw)':'min(2.65vh, 2.4cqw)',marginTop:title?'.48em':0,
    }}><RichText text={subtitle}/></div>}
  </div>
}

function Logo({cue,time,playing}:{cue:LogoCue;time:number;playing:boolean}){
  const {ref,style}=useTransition(cue,time,playing,cue.effect)
  const [aspect,setAspect]=useState<number>()
  const t=useLang()
  const width=aspect?'min('+cue.size+'cqw, '+aspect*54+'vh)':0
  return <div data-scene-logo={cue.file} className="absolute inset-x-[5%] flex"
    style={{...anchor(cue.position),justifyContent:cue.align==='center'?'center':cue.align==='left'?'flex-start':'flex-end'}}>
    <div ref={ref} style={style}>
      {aspect===0?!playing&&<span className="rounded bg-black/80 px-3 py-1 text-sm text-amber-200">
        {t('Logo nicht lesbar','Logo unavailable')} · {cue.file}
      </span>:<div data-logo-frame={cue.frame} className="scene-logo" style={{color:cue.color,visibility:aspect?'visible':'hidden'}}>
        <img style={{width}} className="block max-w-none" alt="" draggable={false} src={logoUrl(cue.file)}
          onLoad={e=>setAspect(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight)}
          onError={()=>setAspect(0)}/>
      </div>}
    </div>
  </div>
}

type Frame={titles?:TitleCue[];logos?:LogoCue[];time:number;playing?:boolean}
export function MediaLayer({titles,logos,time,playing=false}:Frame){
  const active=(c:Cue)=>c.startMs<=time&&time<c.endMs
  const labels=titles?.filter(active)??[]
  const images=logos?.filter(c=>active(c)&&validLogoFile(c.file))??[]
  if(!labels.length&&!images.length)return null
  return <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{containerType:'inline-size'}}>
    {images.map(c=><Logo key={JSON.stringify([c.file,c.position,c.align,c.startMs])} cue={c} time={time} playing={playing}/>)}
    {labels.map(c=><Caption key={c.position+c.startMs} cue={c} time={time} playing={playing}/>)}
  </div>
}

type Playback={titles?:TitleCue[];logos?:LogoCue[];music?:MusicCue;file?:string;t:number}

// The stage clock starts after actor loading. No polling or game view is
// needed for titles or images. Wake React only at cue boundaries or after a time jump.
export function SceneMedia(){
  const [frame,setFrame]=useState<Frame>()
  useLayoutEffect(()=>{
    let timer=0, zero=0, titles:TitleCue[]=[], logos:LogoCue[]=[], audio:ReturnType<typeof soundtrack>
    const clock=()=>performance.now()-zero
    function draw(){
      window.clearTimeout(timer)
      const time=clock()
      setFrame({titles,logos,time})
      let next=Infinity
      for(const cue of [...titles,...logos]){
        if(cue.startMs>time)next=Math.min(next,cue.startMs)
        if(cue.endMs>time)next=Math.min(next,cue.endMs)
      }
      if(Number.isFinite(next))timer=window.setTimeout(draw,Math.ceil(next-time))
    }
    function stop(){
      window.clearTimeout(timer)
      audio?.stop()
      audio=undefined
      titles=[]
      logos=[]
      setFrame(undefined)
    }
    function receive({data}:MessageEvent){
      const action=data?.action
      if(['mediaStop','open','close','resume'].includes(action))return stop()
      if(action==='mediaError'){
        const code=typeof data.data?.code==='string'&&/^music_[a-z_]+$/.test(data.data.code)?data.data.code:'music_error'
        window.dispatchEvent(new CustomEvent('scene-music-error',{detail:{code,info:'sn-audio'}}))
        return
      }
      const cue=data?.data as Playback
      if(!Number.isFinite(cue?.t))return
      if(action==='media'){
        stop()
        zero=performance.now()-cue.t
        if(Array.isArray(cue.titles))titles=cue.titles
        if(Array.isArray(cue.logos))logos=cue.logos.filter(c=>validLogoFile(c.file))
        if(titles.length||logos.length)draw()
        if(cue.music&&cue.music.volume>0&&cue.music.endMs>cue.t)audio=soundtrack(cue.music,cue.file,clock)
      }else if(action==='mediaSync'){
        if(Math.abs(clock()-cue.t)>120){
          zero=performance.now()-cue.t
          if(titles.length||logos.length)draw()
        }
        audio?.update()
      }
    }
    window.addEventListener('message',receive)
    window.addEventListener('pagehide',stop)
    return ()=>{
      window.removeEventListener('message',receive)
      window.removeEventListener('pagehide',stop)
      stop()
    }
  },[])
  return frame?<div className="pointer-events-none fixed inset-0"><MediaLayer {...frame} playing/></div>:null
}
