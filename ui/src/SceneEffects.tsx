import { useLayoutEffect, useRef } from 'react'
import type { Effects } from './scene'

type View = {destroy:()=>void}
type Bridge = {createGameView:(canvas:HTMLCanvasElement,options:{
  fps:number; onFrame:()=>void; onError:()=>void
})=>View}

type Props = {effects?:Effects; onUnavailable?:(failed:boolean)=>void}

// Keep one capture alive while the sliders change. The source is the frame
// before NUI composition, so the editor, hints and masks keep their own colors.
export function SceneEffects({effects,onUnavailable}:Props){
  const canvas=useRef<HTMLCanvasElement>(null)
  const {saturation=100,contrast=100,brightness=100,sepia=0,glow=0,vignette=0,letterbox=false}=effects??{}
  const grade=saturation!==100||contrast!==100||brightness!==100||sepia!==0||glow>0
  useLayoutEffect(()=>{
    onUnavailable?.(false)
    const node=canvas.current
    if(!grade||!node)return
    let view:View|undefined, closed=false, last=0, timer=0
    function stop(){
      if(closed)return
      closed=true
      window.clearInterval(timer)
      node!.style.visibility='hidden'
      view?.destroy()
    }
    function failed(){
      if(closed)return
      stop()
      onUnavailable?.(true)
    }
    const api=(window as Window & {Vimp?:Bridge}).Vimp
    if(!api?.createGameView){failed();return}
    try{
      view=api.createGameView(node,{fps:30,onError:failed,onFrame(){
        if(closed)return
        last=performance.now()
        if(node.style.visibility!=='visible')node.style.visibility='visible'
      }})
      if(closed){view.destroy();return}
      // Reveal the original game instead of holding a stale frame while
      // VI:MP waits for a new frame or times out.
      timer=window.setInterval(()=>{
        if(last&&performance.now()-last>500)node.style.visibility='hidden'
      },250)
    }catch{failed();return}
    window.addEventListener('pagehide',stop)
    return ()=>{
      window.removeEventListener('pagehide',stop)
      stop()
    }
  },[grade,onUnavailable])
  if(!grade&&!vignette&&!letterbox)return null
  return <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
    {grade&&<canvas ref={canvas} className="invisible size-full" style={{
      filter:`saturate(${saturation}%) contrast(${contrast}%) brightness(${brightness}%) sepia(${sepia}%)`+
        (glow?' url(#scene-glow)':''),
    }}/>}
    {glow>0&&<svg className="absolute size-0"><defs>
      <filter id="scene-glow" colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
        {/* Blur only bright channels. Keep the original frame and all NUI text sharp. */}
        <feColorMatrix type="matrix" values="2 0 0 0 -1  0 2 0 0 -1  0 0 2 0 -1  0 0 0 1 0"/>
        <feGaussianBlur stdDeviation="8" edgeMode="duplicate"/>
        <feComponentTransfer>
          <feFuncR type="linear" slope={glow*.009}/>
          <feFuncG type="linear" slope={glow*.006}/>
          <feFuncB type="linear" slope={glow*.01}/>
        </feComponentTransfer>
        <feBlend in2="SourceGraphic" mode="screen"/>
      </filter>
    </defs></svg>}
    {vignette>0&&<div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_32%,black_100%)]"
      style={{opacity:vignette/100}}/>}
    {letterbox&&<div className="absolute inset-0 border-black" style={{
      borderBlockWidth:'max(0px, (100vh - 100vw / 2.39) / 2)',
    }}/>}
  </div>
}
