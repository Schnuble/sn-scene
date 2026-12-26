import { Aperture, Film, RotateCcw, TriangleAlert } from 'lucide-react'
import { Slider, Toggle, useLang } from './fields'
import { viceCityGlow, type Effects, type Lang } from './scene'
import { EnvironmentEditor, type EnvironmentProps } from './EnvironmentEditor'
import { TimecycleEditor } from './TimecycleEditor'

const neutral={saturation:100,contrast:100,brightness:100,sepia:0,glow:0}
const channels=Object.keys(neutral) as (keyof typeof neutral)[]
const grades=(t:Lang)=>({
  Noir:{saturation:0,contrast:119,brightness:96,sepia:0,glow:0},
  [t('Goldene Stunde','Golden hour')]:{saturation:115,contrast:106,brightness:107,sepia:23,glow:0},
  [t('Kühle Nacht','Cool night')]:{saturation:78,contrast:112,brightness:85,sepia:0,glow:0},
  'Vice City Glow':viceCityGlow,
})

export function LookEditor({scene,change,unavailable,cursor,seek}:EnvironmentProps & {unavailable:boolean}) {
  const t=useLang(), {effects={}}=scene
  const colors={...neutral,...effects}
  const labels={saturation:t('Sättigung','Saturation'),contrast:t('Kontrast','Contrast'),
    brightness:t('Helligkeit','Brightness'),sepia:'Sepia',glow:t('Leuchten','Glow')}
  const hasGrade=channels.some(key=>colors[key]!==neutral[key])

  function patch(values:Effects){
    const next={...effects,...values}
    for(const key of channels)if(next[key]===neutral[key])delete next[key]
    if(!next.vignette)delete next.vignette
    if(!next.letterbox)delete next.letterbox
    // Explicit zero turns native motion blur off. Omission leaves it to the game.
    if(next.motionBlur===undefined)delete next.motionBlur
    change({...scene,effects:Object.keys(next).length?next:undefined})
  }

  return <>
    <EnvironmentEditor scene={scene} change={change} cursor={cursor} seek={seek}/>
    <TimecycleEditor scene={scene} change={change} cursor={cursor} seek={seek}/>
    <div className="groupbox">
      <div className="flex items-center justify-between">
        <h3 className="micro flex items-center gap-2"><Aperture/>{t('Farben','Color grading')}</h3>
        <button className="flex items-center gap-1.5 text-[.87rem] text-soft enabled:hover:text-white"
          disabled={!hasGrade} onClick={()=>patch(neutral)}>
          <RotateCcw className="size-3.5"/>{t('Farben zurücksetzen','Reset colors')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {Object.entries(grades(t)).map(([name,grade])=><button key={name}
          className="key px-1 text-[.89rem] aria-pressed:bg-signal/12 aria-pressed:text-signal"
          aria-pressed={channels.every(key=>colors[key]===grade[key])} onClick={()=>patch(grade)}>{name}</button>)}
      </div>
      {channels.map(key=><Slider key={key} label={labels[key]} value={colors[key]}
        min={key==='contrast'||key==='brightness'?25:0} max={key==='sepia'||key==='glow'?100:200}
        update={value=>patch({[key]:value})}/>)}
      {unavailable?<p role="status" className="flex gap-2 text-[.88rem] text-amber-200">
        <TriangleAlert/>{t('Game View ist nicht verfügbar. Die Szene läuft ohne Farbkorrektur.',
          'Game View is unavailable. The scene will play without color grading.')}
      </p>:<p className="text-[.88rem] text-soft">
        {t('Farben und Leuchten nutzen Game View mit bis zu 720p und 30 FPS in SDR. Vice City Glow setzt zusätzlich 24 % native Bewegungsunschärfe.',
          'Colors and glow use Game View at up to 720p and 30 FPS in SDR. Vice City Glow also sets native motion blur to 24%.')}
      </p>}
    </div>
    <div className="groupbox">
      <div className="flex items-center justify-between">
        <h3 className="micro flex items-center gap-2"><Film/>{t('Bildeffekte','Visual effects')}</h3>
        <button className="flex items-center gap-1.5 text-[.87rem] text-soft enabled:hover:text-white"
          disabled={!scene.effects} onClick={()=>change({...scene,effects:undefined})}>
          <RotateCcw className="size-3.5"/>{t('Effekte zurücksetzen','Reset effects')}
        </button>
      </div>
      <Slider label="Vignette" value={effects.vignette??0} update={vignette=>patch({vignette})}/>
      <Toggle label={t('Kinobalken (2,39:1)','Letterbox (2.39:1)')} value={!!effects.letterbox}
        update={letterbox=>patch({letterbox})}/>
      <Toggle label={t('Bewegungsunschärfe anpassen','Override motion blur')} value={effects.motionBlur!==undefined}
        update={on=>patch({motionBlur:on?0:undefined})}/>
      {effects.motionBlur!==undefined && <Slider label={t('Bewegungsunschärfe','Motion blur')}
        value={effects.motionBlur} update={motionBlur=>patch({motionBlur})}/>}
    </div>
  </>
}
