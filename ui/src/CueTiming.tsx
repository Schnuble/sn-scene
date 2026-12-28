import { Time, useLang } from './fields'
import type { Cue } from './scene'

export function timing(startMs:number,endMs:number,fade=600):Cue{
  const side=Math.min(fade,Math.floor((endMs-startMs)/3))
  return {startMs,endMs,fadeInMs:side,fadeOutMs:side}
}

export function Timing({cue,duration,update}:{cue:Cue;duration:number;update:(value:Cue)=>void}){
  const t=useLang()
  const {startMs,endMs,fadeInMs,fadeOutMs}=cue
  const span=endMs-startMs
  function range(startMs:number,endMs:number){
    const ratio=(endMs-startMs)/Math.max(endMs-startMs,fadeInMs+fadeOutMs)
    update({startMs,endMs,fadeInMs:Math.floor(fadeInMs*ratio),fadeOutMs:Math.floor(fadeOutMs*ratio)})
  }
  return <div className="grid grid-cols-4 gap-2">
    <Time label={t('Start (s)','Start (s)')} value={startMs} min={0} max={endMs-1} update={n=>range(n,endMs)}/>
    <Time label={t('Ende (s)','End (s)')} value={endMs} min={startMs+1} max={duration} update={n=>range(startMs,n)}/>
    <Time label={t('Einblenden (s)','Fade in (s)')} value={fadeInMs} min={0} max={span-fadeOutMs}
      update={fadeInMs=>update({startMs,endMs,fadeInMs,fadeOutMs})}/>
    <Time label={t('Ausblenden (s)','Fade out (s)')} value={fadeOutMs} min={0} max={span-fadeInMs}
      update={fadeOutMs=>update({startMs,endMs,fadeInMs,fadeOutMs})}/>
  </div>
}

export const showTime=(cue:Cue)=>Math.floor(((cue.startMs+cue.fadeInMs)+(cue.endMs-cue.fadeOutMs))/2)
