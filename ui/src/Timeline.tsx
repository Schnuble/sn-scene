import { ChevronFirst, ChevronLast, Play } from 'lucide-react'
import { useLang } from './fields'
import {timecode, type Cue} from './scene'

export function Timeline({points,time,duration,seek,preview,track,cues,selected}:{
  points:{t:number;label?:string}[]; time:number;duration:number;seek:(t:number)=>void;preview:()=>void;track:string
  cues?:Cue[];selected?:number
}){
  const t=useLang()
  const prior=points.filter(p=>p.t<time).at(-1)?.t
  const next=points.find(p=>p.t>time)?.t
  return <section className="shrink-0 border-t border-line px-5 pt-3 pb-2.5">
    <div className="mb-1 flex items-center justify-between gap-3">
      <b className="micro min-w-0 truncate">{track}</b>
      <span className="ml-auto shrink-0 font-semibold tabular-nums text-signal">{timecode(time)} <span className="text-soft"> / {timecode(duration)}</span></span>
      <div className="flex items-center gap-1">
        <button className="key icon size-7" disabled={prior===undefined} title={t('Voriger Punkt','Previous key')} onClick={()=>seek(prior??0)}><ChevronFirst/></button>
        <button className="key icon size-7" title={t('Ab hier abspielen','Play from here')} disabled={time===duration} onClick={preview}><Play className="size-3.5"/></button>
        <button className="key icon size-7" disabled={next===undefined} title={t('Nächster Punkt','Next key')} onClick={()=>seek(next??duration)}><ChevronLast/></button>
      </div>
    </div>
    <div className="relative mx-1 flex h-9 items-center">
      {cues?<div className="pointer-events-none absolute inset-x-0 h-4 rounded-sm bg-white/10">
        {cues.map((cue,i)=>{
          const length=cue.endMs-cue.startMs
          const color=i===selected?'var(--color-signal)':'#ffffff65'
          const lane='position' in cue?cue.position:'music'
          return <span key={i} className="absolute rounded-xs" style={{
            left:100*cue.startMs/duration+'%',width:100*length/duration+'%',
            height:lane==='music'?'100%':'33.33%',top:lane==='bottom'?'66.66%':lane==='center'?'33.33%':0,
            background:`linear-gradient(90deg, transparent, ${color} ${100*cue.fadeInMs/length}%, ${color} ${100-100*cue.fadeOutMs/length}%, transparent)`,
          }}/>
        })}
      </div>:<span className="pointer-events-none absolute inset-x-0 h-0.5 bg-white/25"><i className="block h-full bg-signal" style={{width:100*time/duration+'%'}}/></span>}
      <input type="range" min={0} max={duration} value={time} onChange={e=>seek(+e.target.value)} aria-label={t('Abspielposition','Playhead')}
        className="absolute -inset-x-1 h-full cursor-ew-resize appearance-none bg-transparent [&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:w-0.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:bg-white"/>
      {!cues&&points.map((p,i)=><button key={i} style={{left:100*p.t/duration+'%'}}
        className={`absolute size-3.5 -translate-x-1/2 rotate-45 rounded-[2px] border-2 border-pane hover:bg-white ${p.t===time?'bg-signal':'bg-neutral-500'}`}
        aria-pressed={p.t===time} title={(p.label??'#'+(i+1))+' · '+timecode(p.t)} onClick={()=>seek(p.t)}/>)}
    </div>
  </section>
}
