import { useState } from 'react'
import { FilePenLine, ImagePlus, Plus, Timer, Trash2 } from 'lucide-react'
import { Select, Slider, Text, useLang } from './fields'
import { Timing, showTime, timing } from './CueTiming'
import { logoUrl, timecode, validLogoFile, type LogoCue, type Scene } from './scene'

const rows=['top','center','bottom'] as const
const columns=['left','center','right'] as const
const anchors=rows.flatMap(position=>columns.map(align=>({position,align})))
type Anchor=Pick<LogoCue,'position'|'align'>
const same=(a:Anchor,b:Anchor)=>a.position===b.position&&a.align===b.align

function slot(scene:Scene,time:number){
  const list=scene.logos??[]
  if(list.length>=24)return
  const start=Math.min(time,scene.duration-500)
  // Prefer an open band above any title already at the playhead.
  const order=[1,4,7,0,2,6,8,3,5].map(i=>anchors[i])
  for(const from of [start,...list.map(c=>c.endMs).filter(v=>v>start).sort((a,b)=>a-b)]){
    for(const place of order){
      const until=Math.min(from+4000,scene.duration,...list.filter(c=>same(place,c)&&c.endMs>from).map(c=>c.startMs))
      if(until-from>=500)return {...place,...timing(from,until)}
    }
  }
}

function ChooseFile({files,initial,apply,cancel}:{
  files:string[];initial:string;apply:(file:string)=>void;cancel?:()=>void
}){
  const t=useLang()
  const [file,setFile]=useState(initial)
  const [failed,setFailed]=useState('')
  const valid=validLogoFile(file)
  return <div className="groupbox">
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Text label={t('Dateiname in logos/','Filename in logos/')} value={file} update={setFile} max={128} placeholder="Intro.webp"/>
      </div>
      {!!files.length&&<Select label={t('Logoliste','Logo list')} value={file}
        options={files.map(value=>({value,label:value}))} update={setFile}>
        <span>{t('Auswählen','Choose')}</span>
      </Select>}
    </div>
    <p className="text-sm leading-relaxed text-soft">{t('Lege PNG, JPG oder WebP (auch animiert) in ','Place PNG, JPG or WebP (including animated images) in ')}
      <code className="text-white">sn-scene/logos/</code>{t(' ab und lade die Ressource neu.',' and restart the resource.')}</p>
    {file&&!valid&&<p className="text-sm text-amber-200">{t('Nur Dateinamen mit A–Z, a–z, 0–9, Leerzeichen, Punkt, - oder _. Endung kleinschreiben.','Use a filename with ASCII letters, digits, spaces, dots, - or _. Use a lowercase extension.')}</p>}
    {valid&&failed===file&&<p className="text-sm text-amber-200">{t('Bild nicht lesbar. Dateinamen und Großschreibung prüfen.','Image unavailable. Check the filename and capitalization.')}</p>}
    <div className="flex items-center justify-end gap-2">
      {valid&&<img key={file} className="mr-auto h-12 w-20 object-contain" src={logoUrl(file)}
        alt="" onError={()=>setFailed(file)} onLoad={()=>setFailed('')}/>}
      {cancel&&<button className="key" onClick={cancel}>{t('Zurück','Back')}</button>}
      <button className="key text-signal" disabled={!valid||failed===file} onClick={()=>apply(file)}>
        <ImagePlus/>{initial?t('Datei übernehmen','Use file'):t('Logo hinzufügen','Add logo')}
      </button>
    </div>
  </div>
}

export function LogoEditor({scene,files,change,time,seek,index,select}:{
  scene:Scene;files:string[];change:(scene:Scene,time?:number)=>void;time:number;seek:(ms:number)=>void
  index:number;select:(index:number)=>void
}){
  const t=useLang(), {logos=[],duration}=scene
  const [picker,setPicker]=useState<'new'|'replace'>()
  const cue=logos[index], next=slot(scene,time)
  const suggestions=[...new Set([...files,...logos.map(l=>l.file)].filter(validLogoFile))]
  function patch(changes:Partial<LogoCue>){
    const updated={...cue,...changes}
    change({...scene,logos:logos.map(c=>c===cue?updated:c)},changes.startMs!==undefined?showTime(updated):time)
  }
  function apply(file:string){
    if(cue&&picker==='replace')patch({file})
    else if(next){
      const fresh:LogoCue={...next,file,size:18,frame:'none',color:'#FFFFFF',effect:'fade'}
      change({...scene,logos:[...logos,fresh]},showTime(fresh))
      select(logos.length)
    }
    setPicker(undefined)
  }
  function remove(){
    const remaining=logos.filter(c=>c!==cue)
    select(Math.max(0,index-1))
    change({...scene,logos:remaining.length?remaining:undefined})
  }
  if(!cue||picker)return <ChooseFile files={suggestions} initial={cue&&picker==='replace'?cue.file:''}
    apply={apply} cancel={cue?()=>setPicker(undefined):undefined}/>
  const rowNames={top:t('Oben','Top'),center:t('Mitte','Middle'),bottom:t('Unten','Bottom')}
  const colNames={left:t('links','left'),center:t('mittig','center'),right:t('rechts','right')}
  return <>
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <Select label={t('Logo wählen','Select logo')} value={String(index)}
          options={logos.map((c,i)=>({value:String(i),label:timecode(c.startMs)+' · '+c.file}))}
          update={id=>{select(+id);seek(showTime(logos[+id]))}}>
          <span className="truncate">{index+1} / {logos.length} · {cue.file}</span>
        </Select>
      </div>
      <button className="key icon" title={t('Datei ändern','Change file')} onClick={()=>setPicker('replace')}><FilePenLine/></button>
      <button className="key text-signal" disabled={!next} onClick={()=>setPicker('new')}><Plus/>Logo</button>
      <button className="key icon hover:text-red-300" title={t('Logo entfernen','Remove logo')} onClick={remove}><Trash2/></button>
    </div>
    <div className="groupbox" key={index}>
      <div className="grid grid-cols-[7rem_1fr] items-center gap-4">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-black/25 p-1.5" role="group" aria-label="Position">
          {anchors.map(a=>{
            const name=rowNames[a.position]+' '+colNames[a.align]
            const used=logos.some(c=>c!==cue&&same(c,a)&&c.startMs<cue.endMs&&cue.startMs<c.endMs)
            return <button key={name} title={name} aria-label={name} disabled={used} aria-pressed={same(cue,a)}
              className="h-5 rounded-xs bg-white/12 enabled:hover:bg-white/30 aria-pressed:bg-signal" onClick={()=>patch(a)}/>
          })}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-soft">{rowNames[cue.position]} {colNames[cue.align]}</span>
            <button className="key h-8 text-sm" onClick={()=>seek(showTime(cue))}><Timer/>{t('Logo zeigen','Show logo')}</button>
          </div>
          <div className="[&>label]:grid-cols-[auto_1fr_3rem] [&_input]:min-w-0 [&_input]:w-full">
            <Slider label={t('Größe','Size')} value={cue.size} min={4} max={70} update={size=>patch({size})}/>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select label={t('Rahmen','Frame')} value={cue.frame} update={frame=>patch({frame})}
          options={{none:t('Ohne','None'),line:t('Kontur','Outline'),corners:t('Ecken','Corners'),glass:t('Glas','Glass'),halo:t('Leuchten','Glow')}}/>
        <Select label={t('Übergang','Transition')} value={cue.effect} update={effect=>patch({effect})}
          options={{fade:t('Blende','Fade'),zoom:'Zoom',rise:t('Aufsteigen','Rise'),wipe:t('Wischen','Wipe')}}/>
      </div>
      {cue.frame!=='none'&&<FrameColor value={cue.color} update={color=>patch({color})}/>}
      <div className="border-t border-line pt-3"><Timing cue={cue} duration={duration} update={patch}/></div>
    </div>
    {!next&&<p className="text-sm text-soft">{t('Kein weiterer Platz für ein Logo an dieser Stelle.','No room for another logo here.')}</p>}
  </>
}

function FrameColor({value,update}:{value:string;update:(color:string)=>void}){
  const t=useLang()
  const [draft,setDraft]=useState<string>()
  return <div className="flex items-center gap-2 text-sm">
    <span className="mr-auto text-soft">{t('Rahmenfarbe','Frame color')}</span>
    {['#FFFFFF','#86DBC1','#FFB264','#FF8989','#BDA6FF','#88CAFF'].map(color=><button key={color} title={color}
      className="size-5 rounded-full ring-offset-2 ring-offset-pane aria-pressed:ring-1" style={{backgroundColor:color}}
      aria-pressed={color===value} onClick={()=>update(color)}/>)}
    <input aria-label={t('Eigene Rahmenfarbe','Custom frame color')} value={draft??value} maxLength={7}
      className="field ml-1 h-8 w-[6.4rem] px-2 font-mono text-sm" spellCheck={false}
      onChange={e=>{const hex=e.target.value;setDraft(hex);if(/^#[a-f0-9]{6}$/i.test(hex))update(hex)}}
      onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={()=>setDraft(undefined)}/>
  </div>
}
