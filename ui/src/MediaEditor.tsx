import { useRef, useState } from 'react'
import { Captions, Check, Clapperboard, Music2, Paintbrush, Plus, RemoveFormatting, Timer, Trash2, TriangleAlert, Volume2 } from 'lucide-react'
import { Select, Time, useLang } from './fields'
import { timecode, type Cue, type Lang, type MusicCue, type Scene, type TitleCue, type Track } from './scene'
import { editText, plain, tint } from './titleText'

export type Selection = number | 'music'

function timing(startMs:number,endMs:number,fade=600):Cue{
  const side=Math.min(fade,Math.floor((endMs-startMs)/3))
  return {startMs,endMs,fadeInMs:side,fadeOutMs:side}
}

// Pick the first free interval starting at the playhead. For the outro
// reserve the last five seconds, preferring the center of the screen.
function slot(titles:TitleCue[],duration:number,time:number,outro:boolean){
  if(titles.length>=24)return
  const length=Math.min(duration,outro?5000:4000)
  const from=outro?duration-length:Math.min(time,duration-Math.min(length,500))
  const positions=['center','bottom','top'] as const
  const ordered=[...titles].sort((a,b)=>a.startMs-b.startMs)
  for(const startMs of outro?[from]:[from,...ordered.map(c=>c.endMs).filter(v=>v>from).sort((a,b)=>a-b)]){
    for(const position of positions){
      const next=ordered.find(c=>c.position===position&&c.endMs>startMs)
      const endMs=Math.min(duration,startMs+length,next?.startMs??duration)
      if(endMs-startMs>=(outro?length:500))return {...timing(startMs,endMs,outro?900:600),position}
    }
  }
}

function Timing({cue,duration,update}:{cue:Cue;duration:number;update:(value:Cue)=>void}){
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

const showTime=(cue:Cue)=>Math.floor(((cue.startMs+cue.fadeInMs)+(cue.endMs-cue.fadeOutMs))/2)

function Sound({track,tracks,duration,update}:{track?:MusicCue;tracks:Track[];duration:number;update:(cue?:MusicCue)=>void}){
  const t=useLang()
  const current=tracks.find(item=>item.id===track?.track)
  const missing=track&&!current
  const options=tracks.map(({id,label})=>({value:id,label}))
  function choose(id:string){
    if(!id)return update()
    update(track?{...track,track:id}:{...timing(0,duration,1000),track:id,offsetMs:0,volume:35})
  }
  return <>
    <div className="groupbox">
      <Select label={t('Musiktitel','Music track')} value={track?.track??''} update={choose}
        options={[{value:'',label:t('Keine Musik','No music')},
          ...(missing?[{value:track.track,label:track.track+' · '+t('fehlt','missing'),disabled:true}]:[]),...options]}/>
      {current&&<p className="truncate text-sm text-soft">{current.file}</p>}
      {missing&&<p className="flex items-center gap-2 text-sm text-amber-200"><TriangleAlert/>{t('Titel fehlt in der Konfiguration. Die Szene bleibt stumm.','Track missing from configuration. The scene will be silent.')}</p>}
      {track&&<>
        <div className="flex items-center gap-3">
          <Volume2 className="text-soft"/>
          <label htmlFor="volume" className="text-sm">{t('Lautstärke','Volume')}</label>
          <input type="range" id="volume" min={0} max={100} value={track.volume}
            className="h-6 flex-1 cursor-pointer accent-signal" onChange={e=>update({...track,volume:e.currentTarget.valueAsNumber})}/>
          <span className="w-12 text-right font-semibold">{track.volume}%</span>
        </div>
        <Timing cue={track} duration={duration} update={fields=>update({...track,...fields})}/>
        <div className="grid grid-cols-[1fr_1.7fr] items-end gap-3">
          <Time label={t('Im Song ab (s)','Song offset (s)')} value={track.offsetMs} min={0} max={3600000}
            update={offsetMs=>update({...track,offsetMs})}/>
          <p className="pb-0.5 text-sm text-soft">{t('Hier legst du fest, an welcher Stelle der Musik die Wiedergabe beginnt.','Choose where to start within the audio file.')}</p>
        </div>
      </>}
    </div>
    {!tracks.length?<div className="flex gap-3 px-1 text-[.92rem] leading-relaxed text-soft">
      <Music2 className="mt-1"/>
      <p>{t('Lege eine Audiodatei im Ordner ','Add an audio file to ')}<code className="text-white">sn-scene/music/</code>
        {t(' ab und trage sie in der ',' and register it in ')}<code className="text-white">config.lua</code>
        {t(' unter SceneConfig.Music ein. Danach die Ressource neu laden.',' under SceneConfig.Music. Then reload the resource.')}</p>
    </div>:track&&<p className="px-1 text-sm text-soft">{t('Musik läuft in der Vorschau und während der Szene. Beim Verschieben der Zeitleiste bleibt sie stumm.','Music plays in preview and during the scene. The timeline is silent while scrubbing.')}</p>}
  </>
}

const colors=['#86DBC1','#FFB264','#FF8989','#BDA6FF','#88CAFF']
type Line='title'|'subtitle'

function Wording({cue,patch}:{cue:TitleCue;patch:(p:Partial<TitleCue>)=>void}){
  const t=useLang()
  const title=useRef<HTMLInputElement>(null), subtitle=useRef<HTMLInputElement>(null)
  const [line,setLine]=useState<Line>('title')
  const [hex,setHex]=useState('#86DBC1')
  const [help,setHelp]=useState(false)
  function apply(color?:string){
    const input=(line==='title'?title:subtitle).current
    if(!input)return
    const a=input.selectionStart??0,b=input.selectionEnd??0
    input.focus({preventScroll:true})
    if(a===b){setHelp(true);return}
    const value=tint(cue[line],a,b,color)
    if(value!==cue[line])patch({[line]:value})
    input.setSelectionRange(a,b)
    if(color)setHex(color)
    setHelp(false)
  }
  function field(key:Line,label:string){
    return <label className="block min-w-0">
      <span className="mb-1.5 block text-[.89rem] text-soft">{label}</span>
      <input className="field select-text" ref={key==='title'?title:subtitle}
        maxLength={key==='title'?256:512} autoComplete="off" value={plain(cue[key])}
        onFocus={()=>setLine(key)} onSelect={()=>setHelp(false)}
        onChange={e=>patch({[key]:editText(cue[key],e.currentTarget.value)})}/>
    </label>
  }
  return <>
    {field('title',t('Titel','Title'))}
    {field('subtitle',t('Untertitel','Subtitle'))}
    <div className="flex flex-col gap-2">
      <span className={'text-sm '+(help?'text-amber-200':'text-soft')}>{help?
        t('Markiere zuerst Text im Titel oder Untertitel.','Select text in the title or subtitle first.'):
        t('Wörter markieren und Farbe wählen','Select words and choose a color')}</span>
      <div className="flex items-center gap-2">
        {colors.map(color=><button key={color} title={color} aria-label={t('Färben','Apply')+' '+color}
          onMouseDown={e=>e.preventDefault()} onClick={()=>apply(color)} style={{backgroundColor:color}}
          className="size-6 shrink-0 rounded-full border border-white/10 hover:ring-2 hover:ring-white/70 hover:ring-offset-2 hover:ring-offset-pane"/>)}
        <input aria-label={t('Eigene Farbe','Custom color')} value={hex} onChange={e=>setHex(e.target.value)}
          maxLength={7} spellCheck={false} className="field ml-1 h-8 w-[6.4rem] px-2 font-mono text-sm"/>
        <button className="key icon size-8" disabled={!/^#[0-9a-f]{6}$/i.test(hex)}
          onClick={()=>apply(hex)} title={t('Farbe anwenden','Apply color')}><Paintbrush/></button>
        <button className="key icon ml-auto size-8" title={t('Farbe entfernen','Remove color')}
          onMouseDown={e=>e.preventDefault()} onClick={()=>apply()}><RemoveFormatting/></button>
      </div>
    </div>
  </>
}

function sample(outro:boolean,t:Lang){
  if(outro)return {title:t('Willkommen in [Vice City](#86DBC1)','Welcome to [Vice City](#86DBC1)'),
    subtitle:t('Deine Geschichte beginnt hier.','Your story starts here.')}
  return {title:t('Neuer Titel','New title'),subtitle:''}
}

export function MediaEditor({scene,tracks,change,time,seek,sound,index,select}:{
  scene:Scene;tracks:Track[];change:(scene:Scene,time?:number)=>void;time:number;seek:(ms:number)=>void
  sound:boolean;index:number;select:(i:Selection)=>void
}){
  const t=useLang(), {titles=[],music,duration}=scene
  const cue=titles[index]
  const next=slot(titles,duration,time,false),last=slot(titles,duration,time,true)
  function add(outro:boolean){
    const range=outro?last:next
    if(!range)return
    const fresh={...range,...sample(outro,t)}
    change({...scene,titles:[...titles,fresh]},showTime(fresh))
    select(titles.length)
  }
  function patch(changes:Partial<TitleCue>){
    const updated={...cue,...changes}
    change({...scene,titles:titles.map(item=>item===cue?updated:item)},
      changes.startMs!==undefined?showTime(updated):time)
  }
  function remove(){
    const remaining=titles.filter(c=>c!==cue)
    select(Math.max(0,index-1))
    change({...scene,titles:remaining.length?remaining:undefined})
  }
  return <>
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-row p-1">
      <button className="key h-9 bg-transparent aria-pressed:bg-white/12" aria-pressed={!sound} onClick={()=>select(index)}>
        <Captions/>{t('Einblendungen','Titles')}<span className="text-soft">{titles.length}</span></button>
      <button className="key h-9 bg-transparent aria-pressed:bg-white/12" aria-pressed={sound} onClick={()=>select('music')}>
        <Music2/>{t('Musik','Music')}{music&&<Check className="size-4 text-signal"/>}</button>
    </div>
    {sound?<Sound tracks={tracks} track={music} duration={duration} update={music=>change({...scene,music})}/>:<>
      <div className="flex items-center gap-2">
        {cue&&<Select label={t('Einblendung wählen','Select title')} value={String(index)}
          options={titles.map((c,i)=>({value:String(i),label:timecode(c.startMs)+' · '+plain(c.title||c.subtitle)}))}
          update={id=>{select(+id);seek(showTime(titles[+id]))}}>
          <span className="truncate">{t('Text','Title')} {index+1} / {titles.length}</span>
        </Select>}
        <button className="key ml-auto text-signal" disabled={!next} onClick={()=>add(false)}><Plus/>{t('Text','Title')}</button>
        <button className="key" disabled={!last} onClick={()=>add(true)}
          title={t('Text am Ende der Szene einfügen','Insert a title at the end of the scene')}><Clapperboard/>{t('Abspann','Outro')}</button>
        {cue&&<button className="key icon hover:text-red-300" title={t('Text entfernen','Remove title')} onClick={remove}><Trash2/></button>}
      </div>
      {cue?<div className="groupbox" key={index}>
        <Wording cue={cue} patch={patch}/>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <Select label={t('Position','Position')} value={cue.position} options={{top:t('Oben','Top'),center:t('Mitte','Center'),bottom:t('Unten','Bottom')}}
            update={position=>patch({position})}>
            <span>{t('Position','Position')} · {{top:t('Oben','Top'),center:t('Mitte','Center'),bottom:t('Unten','Bottom')}[cue.position]}</span>
          </Select>
          <button className="key text-sm" onClick={()=>seek(showTime(cue))}><Timer/>{t('Text zeigen','Show title')}</button>
        </div>
        <Timing cue={cue} duration={duration} update={patch}/>
      </div>:<p className="px-1 text-[.95rem] leading-relaxed text-soft">{t('„Text“ fügt eine Einblendung an der Abspielposition ein. „Abspann“ setzt einen fertigen Titel in die letzten fünf Sekunden.','Add a title at the playhead or choose Outro to fill the final five seconds with an editable title.')}</p>}
      {!next&&<p className="text-sm text-soft">{titles.length===24?t('Maximal 24 Texte.','Up to 24 titles.'):t('Hier ist kein Platz mehr. Gehe auf der Zeitleiste zurück.','No space left here. Move the playhead back.')}</p>}
    </>}
  </>
}
