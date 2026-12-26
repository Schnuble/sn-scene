import { useLayoutEffect, useRef, useState } from 'react'
import { cueLevel, type MusicCue, type TitleCue } from './scene'
import { soundtrack } from './soundtrack'
import { plain, runs } from './titleText'

// React escapes all text, including incomplete markup while editing.
export function RichText({text}:{text:string}){
  return <>{runs(text).map(({text:part,color},i)=>color?<span key={i} style={{color}}>{part}</span>:part)}</>
}

function Caption({cue,time,playing}:{cue:TitleCue;time:number;playing:boolean}){
  const ref=useRef<HTMLDivElement>(null)
  const {startMs,endMs,fadeInMs,fadeOutMs,title,subtitle,position}=cue
  useLayoutEffect(()=>{
    if(!playing||!ref.current||(!fadeInMs&&!fadeOutMs))return
    const duration=endMs-startMs
    const fade=ref.current.animate([
      {opacity:fadeInMs?0:1,offset:0},
      {opacity:1,offset:fadeInMs/duration},
      {opacity:1,offset:(duration-fadeOutMs)/duration},
      {opacity:fadeOutMs?0:1,offset:1},
    ],{duration,delay:startMs-time,fill:'both'})
    return ()=>fade.cancel()
  },[playing,time,startMs,endMs,fadeInMs,fadeOutMs])

  // Keep the lettering inside the cinematic bars, including on 4:3 screens.
  const inset='max(12vh, calc((100vh - 100vw / 2.39) / 2 + 3vh))'
  const anchor=position==='center'?{top:'50%',translate:'0 -50%'}:{[position]:inset}
  const compact=plain(title).length>100||plain(subtitle).length>180
  return <div ref={ref} data-scene-title={position}
    className="absolute inset-x-[5%] text-center text-balance wrap-anywhere text-white"
    style={{...anchor,opacity:cueLevel(cue,time),textShadow:'0 .04em .14em #000a, 0 2px 14px #0008'}}>
    {title&&<div className="font-extrabold tracking-[-.036em] leading-[1.06]" style={{
      fontSize:compact?'min(3vh, 2.8cqw)':position==='center'?'min(6.4vh, 5.4cqw)':'min(5.2vh, 4.7cqw)',
    }}><RichText text={title}/></div>}
    {subtitle&&<div className="font-medium leading-tight tracking-[.012em] text-white/95" style={{
      fontSize:compact?'min(1.95vh, 1.8cqw)':'min(2.65vh, 2.4cqw)',marginTop:title?'.48em':0,
    }}><RichText text={subtitle}/></div>}
  </div>
}

type Frame={titles?:TitleCue[];time:number;playing?:boolean}
export function TitleLayer({titles,time,playing=false}:Frame){
  if(!Array.isArray(titles))return null
  const visible=titles.filter(c=>c.startMs<=time&&time<c.endMs)
  if(!visible.length)return null
  return <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{containerType:'inline-size'}}>
    {visible.map(c=><Caption key={c.position+c.startMs} cue={c} time={time} playing={playing}/>)}
  </div>
}

type Playback={titles?:TitleCue[];music?:MusicCue;file?:string;t:number}

// The stage clock starts after actor loading. No polling or game view is
// needed for text. Wake React only at cue boundaries or after a time jump.
export function SceneMedia(){
  const [frame,setFrame]=useState<Frame>()
  useLayoutEffect(()=>{
    let timer=0, zero=0, titles:TitleCue[]=[], audio:ReturnType<typeof soundtrack>
    const clock=()=>performance.now()-zero
    function draw(){
      window.clearTimeout(timer)
      const time=clock()
      setFrame({titles,time})
      let next=Infinity
      for(const cue of titles){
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
        if(Array.isArray(cue.titles)&&cue.titles.length){titles=cue.titles;draw()}
        if(cue.music&&cue.music.volume>0&&cue.music.endMs>cue.t)audio=soundtrack(cue.music,cue.file,clock)
      }else if(action==='mediaSync'){
        if(Math.abs(clock()-cue.t)>120){
          zero=performance.now()-cue.t
          if(titles.length)draw()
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
  return frame?<div className="pointer-events-none fixed inset-0"><TitleLayer {...frame} playing/></div>:null
}
