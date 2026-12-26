import { useState } from 'react'
import { Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Select, Slider, Time, Toggle, useLang } from './fields'
import { at, nextTime, timecode, validModifier, type Lang, type TimecycleKey } from './scene'
import type { EnvironmentProps } from './EnvironmentEditor'

const presets=(t:Lang):Record<string,string>=>({
  '':t('Aus','Off'),
  ARCADE_TL_1:'Arcade',
  POSTFX_NightVision:t('Nachtsicht','Night vision'),
  PhotoMode_BloomMax:'Bloom',
  PhotoMode_VibrancyMin:t('Gedämpfte Farben','Muted colors'),
  MISSION_ClubHeli_SunSet:t('Sonnenuntergang','Sunset'),
  MISSION_BankHeistFinale_fog:t('Nebel','Fog'),
  MissionFlashback:t('Rückblende','Flashback'),
  PartyMode_01:'Party',
})

// Never apply partial names or hashes while the user is still typing.
function ModifierField({value,update}:{value:string;update:(v:string)=>void}){
  const t=useLang()
  const [draft,setDraft]=useState<string>()
  return <label className="block min-w-0">
    <span className="mb-1.5 block text-[.89rem] text-soft">{t('Name oder Hash','Name or hash')}</span>
    <input className="field aria-invalid:border-red-300" value={draft??value} placeholder="0x8074D52B"
      autoComplete="off" spellCheck={false} maxLength={80} aria-invalid={!validModifier((draft??value).trim())}
      onFocus={e=>e.currentTarget.select()} onChange={e=>setDraft(e.target.value)}
      onBlur={()=>{
        if(draft!==undefined&&draft.trim()!==value)update(draft.trim())
        setDraft(undefined)
      }}
      onKeyDown={e=>{
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
        if(e.key==='Escape'){e.stopPropagation();setDraft(undefined)}
      }}/>
  </label>
}

export function TimecycleEditor({scene,cursor,change,seek}:EnvironmentProps){
  const t=useLang(), {timecycle,duration}=scene
  const keys=timecycle?.keys??[], options=presets(t)
  const i=at(keys,cursor), point=keys[i]
  const before=keys[i-1]?.t, after=keys[i+1]?.t
  const proposed=cursor===0&&keys[0]?.t!==0?0:nextTime(keys,cursor,duration-1)
  const canAdd=keys.length<48&&proposed!==null&&proposed<duration
  const create=(ms:number):TimecycleKey=>({t:ms,modifier:point?.modifier||'ARCADE_TL_1',
    strength:point?.strength??1,blendMs:keys.length?500:0})
  const commit=(next:TimecycleKey[],ms:number)=>change({...scene,
    timecycle:next.length?{enabled:true,fadeOutMs:timecycle?.fadeOutMs??500,keys:next}:undefined},ms)
  const patch=(fields:Partial<TimecycleKey>)=>commit(keys.map(p=>p===point?{...p,...fields}:p),fields.t??cursor)
  const targets=keys.map(p=>({value:String(p.t),label:timecode(p.t)+' · '+
    (Object.hasOwn(options,p.modifier)?options[p.modifier]:p.modifier)}))
  if(keys[0]?.t>0)targets.unshift({value:'0',label:'0 s · '+options['']})
  const choices=point&&!Object.hasOwn(options,point.modifier)
    ?{...options,[point.modifier]:t('Eigener Effekt','Custom effect')}:options

  return <div className="groupbox">
    <div className="flex items-center justify-between gap-2">
      <h3 className="micro flex items-center gap-2"><SlidersHorizontal/>Timecycle</h3>
      <Toggle label={t('Native Effekte','Native effects')} value={!!timecycle?.enabled}
        update={enabled=>timecycle?change({...scene,timecycle:{...timecycle,enabled}}):commit([create(0)],0)}/>
    </div>
    {timecycle?.enabled&&<>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 [&_button]:w-full">
          <Select label={t('Effektpunkt wählen','Select effect key')} options={targets} value={String(point?.t??0)} update={ms=>seek(+ms)}>
            <span className="truncate">{targets.find(key=>key.value===String(point?.t??0))?.label}</span>
          </Select>
        </div>
        <button className="key text-signal" disabled={!canAdd}
          title={canAdd?timecode(proposed):keys.length===48?t('Maximal 48 Punkte','Up to 48 keys'):
            t('Freie Stelle vor dem Szenenende wählen','Choose a free spot before the scene ends')}
          onClick={()=>{if(canAdd)commit([...keys,create(proposed)].sort((a,b)=>a.t-b.t),proposed)}}>
          <Plus/>{t('Effektpunkt','Effect key')}
        </button>
        <button className="key icon" title={t('Effektpunkt entfernen','Remove effect key')} disabled={!point}
          onClick={()=>commit(keys.filter(p=>p!==point),before??0)}><Trash2/></button>
      </div>
      {point&&<>
        <div className="grid grid-cols-[2fr_3fr] gap-3">
          <Select label={t('Vorlage','Preset')} value={point.modifier} options={choices} update={modifier=>patch({modifier})}/>
          <ModifierField value={point.modifier} update={modifier=>patch({modifier})}/>
        </div>
        {point.modifier&&<Slider label={t('Stärke','Strength')} value={Math.round(point.strength*100)}
          update={n=>patch({strength:n/100})}/>}
        <div className="grid grid-cols-3 gap-3">
          <Time label="Start (s)" value={point.t} min={(before??-1)+1} max={(after??duration)-1}
            update={ms=>patch({t:ms})}/>
          <Time label={t('Übergang (s)','Blend (s)')} value={point.blendMs} min={0} max={180000}
            update={blendMs=>patch({blendMs})}/>
          <Time label={t('Endblende (s)','End fade (s)')} value={timecycle.fadeOutMs} min={0} max={180000}
            update={fadeOutMs=>change({...scene,timecycle:{...timecycle,fadeOutMs}})}/>
        </div>
      </>}
      <p className="text-[.88rem] text-soft">{t('Der Übergang beginnt am Punkt. Wähle „Aus“ zum Ausblenden oder 0 s für einen Schnitt.',
        'The blend starts at the key. Choose Off to fade out or set the blend to 0 s for a cut.')}</p>
    </>}
  </div>
}
