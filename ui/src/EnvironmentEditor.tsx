import type { ReactNode } from 'react'
import { CloudSun, Plus, Trash2 } from 'lucide-react'
import { Num, Select, Time, useLang } from './fields'
import { at, easeLabels, nextTime, timecode, type Lang, type Scene, type TimeKey, type WeatherKey } from './scene'

export type EnvironmentProps={
  scene:Scene;cursor:number;seek:(t:number)=>void;change:(scene:Scene,cursor?:number)=>void
}

const weatherOptions=(t:Lang):Record<string,string>=>({
  am_clear:t('Klar','Clear'),
  am_sunny:t('Sonnig','Sunny'),
  am_scattered_clouds:t('Leicht bewölkt','Scattered clouds'),
  am_clouds:t('Bewölkt','Cloudy'),
  am_overcast:t('Bedeckt','Overcast'),
  am_misty:t('Dunst','Mist'),
  am_fog:t('Nebel','Fog'),
  am_veryfoggy:t('Dichter Nebel','Dense fog'),
  am_drizzle:t('Nieselregen','Drizzle'),
  am_shower:t('Schauer','Showers'),
  am_rain:t('Regen','Rain'),
  am_heavyrain:t('Starkregen','Heavy rain'),
  am_thunder:t('Donner','Thunder'),
  am_thunder_lightning:t('Blitz und Donner','Thunder and lightning'),
  am_thunder_storm:t('Gewitter','Thunderstorm'),
})

const noon={hour:12,minute:0}
const clock=(time:typeof noon)=>[time.hour,time.minute].map(n=>String(n).padStart(2,'0')).join(':')

type TrackProps<K extends TimeKey|WeatherKey>=Pick<EnvironmentProps,'seek'|'cursor'> & {
  points:K[];duration:number;start:string;title:string;kind:string;remove:string
  describe:(key:K)=>string;create:(ms:number,previous?:K)=>K;commit:(keys:K[]|undefined,ms:number)=>void
  children:(point:K,patch:(fields:Partial<K>)=>void)=>ReactNode
}

function Track<K extends TimeKey|WeatherKey>({points,duration,cursor,seek,start,title,kind,remove,create,describe,commit,children}:TrackProps<K>){
  const t=useLang()
  const i=at(points,cursor), point=points[i]
  const before=points[i-1]?.t??0, after=points[i+1]?.t
  const proposed=nextTime(points,cursor,duration)
  const canAdd=points.length<48 && proposed!==null && proposed<=duration
  const options=[{value:'0',label:'0 s · '+start},...points.map(p=>({value:String(p.t),label:timecode(p.t)+' · '+describe(p)}))]
  const replace=(next:K)=>commit(points.map(p=>p===point?next:p),next.t)
  return <div className="flex flex-col gap-2.5 border-t border-line pt-3">
    <div className="flex items-center justify-between gap-2">
      {points.length?<Select label={kind} value={String(point?.t??0)} options={options} update={ms=>seek(+ms)}>
        <span className="truncate">{options[i+1].label}</span>
      </Select>:<span className="text-sm text-soft">{start}</span>}
      <button className="key ml-auto px-2.5 text-signal" disabled={!canAdd}
        title={canAdd?title+' · '+timecode(proposed):points.length===48?t('Maximal 48 Punkte','Up to 48 keys'):
          t('Freie Stelle auf der Zeitleiste wählen','Choose a free spot on the timeline')}
        onClick={()=>{if(canAdd)commit([...points,create(proposed,point)].sort((a,b)=>a.t-b.t),proposed)}}>
        <Plus/>{title}
      </button>
      {points.length>0&&<button className="key icon" title={remove} disabled={!point}
        onClick={()=>commit(points.length===1?undefined:points.filter(p=>p!==point),before)}><Trash2/></button>}
    </div>
    {point&&<>
      <div className="grid grid-cols-2 gap-3">
        <Time label={kind+' (s)'} value={point.t} min={before+1} max={after?after-1:duration} update={ms=>replace({...point,t:ms})}/>
        <Select label={t('Übergang','Transition')+' · '+title} value={point.ease} options={easeLabels(t)}
          update={ease=>replace({...point,ease})}/>
      </div>
      {children(point,fields=>replace({...point,...fields}))}
    </>}
  </div>
}

export function EnvironmentEditor({scene,cursor,seek,change}:EnvironmentProps) {
  const t=useLang(), {time,weather,timeKeys=[],weatherKeys=[],duration}=scene
  const options=weatherOptions(t)
  const world=t('Weltwetter','World weather')
  const common={duration,cursor,seek}
  return <div className="groupbox">
    <div className="flex items-center justify-between">
      <h3 className="micro flex items-center gap-2"><CloudSun/>{t('Umgebung','Environment')}</h3>
      <button className="text-sm text-soft hover:text-signal" onClick={()=>seek(0)}>Start · 0 s</button>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <Select label={t('Tageszeit','Time of day')} value={time?'fixed':'world'}
        options={{world:t('Weltzeit','World time'),fixed:t('Feste Uhrzeit','Fixed time')}}
        update={mode=>change(mode==='fixed'?{...scene,time:time??noon}:{...scene,time:undefined,timeKeys:undefined})}/>
      <Select label={t('Wetter','Weather')} value={weather??''} options={{'':world,...options}}
        update={next=>change({...scene,weather:next||undefined,weatherKeys:next?scene.weatherKeys:undefined},weatherKeys.length&&next?0:cursor)}/>
      {time && <>
        <Num label={t('Stunde','Hour')} value={time.hour} min={0} max={23} step={1}
          update={hour=>change({...scene,time:{...time,hour:Math.round(hour)}},timeKeys.length?0:cursor)}/>
        <Num label="Minute" value={time.minute} min={0} max={59} step={1}
          update={minute=>change({...scene,time:{...time,minute:Math.round(minute)}},timeKeys.length?0:cursor)}/>
      </>}
    </div>
    <p className="text-[.88rem] text-soft">{timeKeys.length||weatherKeys.length?
      t('Der Übergang endet am gewählten Punkt. Weltzeit oder Weltwetter entfernt die Punkte der jeweiligen Spur.',
        'Each transition ends at the selected key. World time or weather clears its respective track.'):
      t('Zeit auf der Leiste wählen und Ziel hinzufügen. Ohne Startwerte beginnt die jeweilige Spur um 12 Uhr oder bei klarem Wetter.',
        'Choose a time on the timeline and add a target. Without a starting value, the track starts at noon or with clear skies.')}</p>
    <Track<TimeKey> {...common} points={timeKeys} start={time?clock(time):t('Weltzeit','World time')}
      title={t('Uhrzeitpunkt','Time key')} kind={t('Uhrzeit-Ziel','Time target')} remove={t('Uhrzeitpunkt entfernen','Remove time key')}
      describe={clock} create={(ms,p)=>({t:ms,hour:((p??time??noon).hour+6)%24,minute:(p??time??noon).minute,ease:'linear',direction:'forward'})}
      commit={(timeKeys,ms)=>change({...scene,time:time??noon,timeKeys},ms)}>
      {(key,patch)=><div className="grid grid-cols-[1fr_1fr_2fr] gap-3">
        <Num label={t('Zielstunde','Target hour')} value={key.hour} min={0} max={23} step={1}
          update={hour=>patch({hour:Math.round(hour)})}/>
        <Num label={t('Zielminute','Target minute')} value={key.minute} min={0} max={59} step={1}
          update={minute=>patch({minute:Math.round(minute)})}/>
        <Select label={t('Zeitrichtung','Time direction')} value={key.direction} disabled={key.ease==='hold'}
          options={{forward:t('Vorwärts','Forward'),backward:t('Rückwärts','Backward'),shortest:t('Kürzester Weg','Shortest arc')}}
          update={direction=>patch({direction})}/>
      </div>}
    </Track>
    <Track<WeatherKey> {...common} points={weatherKeys} start={weather?options[weather]:world}
      title={t('Wetterpunkt','Weather key')} kind={t('Wetter-Ziel','Weather target')} remove={t('Wetterpunkt entfernen','Remove weather key')}
      describe={key=>options[key.weather]} create={(ms,p)=>({t:ms,weather:(p?.weather??weather)==='am_rain'?'am_clear':'am_rain',ease:'linear'})}
      commit={(weatherKeys,ms)=>change({...scene,weather:weather??'am_clear',weatherKeys},ms)}>
      {(key,patch)=><Select label={t('Zielwetter','Target weather')} value={key.weather} options={options} update={weather=>patch({weather})}/>}
    </Track>
  </div>
}
