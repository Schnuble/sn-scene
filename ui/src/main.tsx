import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Aperture, ArrowLeft, Camera as CameraIcon, Check, Clapperboard, Copy, FolderOpen, Layers3, LoaderCircle, PlaneLanding,
  Move3D, Music2, Orbit, Play, Plus, Redo2, RotateCw, Save, SlidersHorizontal, Trash2, Undo2, X,
} from 'lucide-react'
import { post } from './api'
import { Actors } from './Actors'
import { CameraTrack } from './CameraTrack'
import { LookEditor } from './LookEditor'
import { SceneEffects } from './SceneEffects'
import { MediaEditor, type MediaTab } from './MediaEditor'
import { SceneMedia, MediaLayer } from './SceneMedia'
import { Language, Select, Text, Time, Toggle, useLang } from './fields'
import { Timeline } from './Timeline'
import { arrival } from './arrival'
import { alignWaits, at, empty, errorText, helicopter, invalid, list, nextId, normalize, payload, timecode, validTimecycle, walkOrbit,
  type Actor, type Capture, type Effects, type Lang, type Resume, type Scene, type Start, type View } from './scene'
import './theme.css'

type Tab='camera'|'actors'|'look'|'media'|'scene'
type Question={message:string;confirm:()=>void}

// Coincident look changes have one reachable marker.
function environmentPoints(scene:Scene,t:Lang){
  const keys=new Map([[0,t('Szenenstart','Scene start')]])
  for(const key of scene.timeKeys??[])keys.set(key.t,t('Uhrzeit','Time'))
  for(const key of scene.weatherKeys??[])keys.set(key.t,keys.has(key.t)?t('Zeit & Wetter','Time & weather'):t('Wetter','Weather'))
  for(const key of scene.timecycle?.keys??[]){
    const effect=key.modifier||t('Aus','Off')
    keys.set(key.t,[keys.get(key.t),'Timecycle',effect].filter(Boolean).join(' · '))
  }
  return [...keys].sort(([a],[b])=>a-b).map(([t,label])=>({t,label}))
}

function Editor({start}:{start:Start}){
  const t=useLang()
  const [library,setLibrary]=useState(list(start.scenes))
  const [scene,setScene]=useState(()=>empty(start,library,t))
  const [revision,setRevision]=useState('')
  const saved=useRef(scene)
  const [time,setTime]=useState(0)
  const [tab,setTab]=useState<Tab>('camera')
  const [mediaTab,setMediaTab]=useState<MediaTab>('titles')
  const [mediaIndices,setMediaIndices]=useState({titles:0,logos:0})
  function chooseMedia(track:MediaTab,index?:number){
    if(index!==undefined&&track!=='music')setMediaIndices(old=>({...old,[track]:index}))
    setMediaTab(track)
  }
  const [id,select]=useState('')
  const actor=scene.actors.find(a=>a.id===id)??scene.actors[0]
  const routed=tab==='actors' && (actor?.kind==='vehicle'||actor?.route.length)?actor:undefined
  const wandering=routed?.driveMode==='wander'
  const cursor=at(scene.cameras,time)
  const dirty=scene!==saved.current
  const [error,setError]=useState('')
  const [pending,setPending]=useState(false)
  const [question,ask]=useState<Question>()
  const [suspended,suspend]=useState(false)
  const [unavailable,setUnavailable]=useState(false)
  const resume=useRef<((result:Resume)=>void)|null>(null)
  const stack=useRef({back:[] as Scene[],forward:[] as Scene[],last:0})
  const body=useRef<HTMLDivElement>(null)
  const view=useRef(true)
  const stage=useRef(0)
  const [tick,refresh]=useState(0)
  const action=tab==='actors' && actor?.animation
  const actionStart=action?{t:action.startMs??0,label:t('Aktionsstart','Action start')}:undefined
  const cues=tab!=='media'?undefined:mediaTab==='music'?(scene.music?[scene.music]:[]):scene[mediaTab]??[]
  const selectedMedia=mediaTab==='music'?0:Math.min(mediaIndices[mediaTab],Math.max(0,(cues?.length??0)-1))
  const mediaLabel=mediaTab==='music'?t('Musik','Music'):mediaTab==='logos'?'Logos':t('Einblendungen','Titles')
  const climate=scene.timeKeys?.length||scene.weatherKeys?.length
  const environment=tab==='look'&&(climate||scene.timecycle)
  const lookLabel=!scene.timecycle?t('Zeit & Wetter','Time & weather'):climate?t('Umgebung & Timecycle','Environment & timecycle'):'Timecycle'
  const track=environment?environmentPoints(scene,t)
    :cues?[...new Set([0,...cues.flatMap(c=>[c.startMs,c.endMs])])].sort((a,b)=>a-b).map(t=>({t}))
    :wandering?[{t:0}]
    :routed?[{t:0},...routed.route,...(actionStart&&actionStart.t>(routed.route.at(-1)?.t??0)?[actionStart]:[])]
    :actionStart?(actionStart.t?[{t:0,label:t('Szenenstart','Scene start')},actionStart]:[actionStart])
    :scene.cameras
  const problems=errorText(t)
  const resetError=()=>setError('')

  function redraw(camera:boolean){
    view.current=camera
    refresh(n=>n+1)
  }

  useLayoutEffect(()=>{
    function receive({data}:MessageEvent){
      if(data?.action==='error')setError(data.data?.error||'invalid')
      if(data?.action!=='resume'||!resume.current)return
      const finish=resume.current
      resume.current=null
      suspend(false)

      const result=data.data as Resume
      if(result.error)setError(result.error)
      else if(!result.cancelled)finish(result)
    }
    const failed=(event:Event)=>{
      const {code,info}=(event as CustomEvent).detail??{}
      setError([problems[code]??problems.music_error,info].filter(Boolean).join(' · '))
    }
    window.addEventListener('scene-music-error',failed)
    window.addEventListener('message',receive)
    return ()=>{
      window.removeEventListener('scene-music-error',failed)
      window.removeEventListener('message',receive)
    }
  },[])

  // Captions and volume edits must not respawn all vehicles and actors.
  const draft=useMemo(()=>{
    const {music,titles,logos,...world}=scene
    return world
  },[scene.id,scene.name,scene.duration,scene.skippable,scene.actors,scene.cameras,scene.effects,scene.time,scene.weather,scene.timeKeys,scene.weatherKeys,scene.timecycle])

  // Scrubbing and fields share one debounced local stage. Never send stale work during playback.
  useLayoutEffect(()=>{
    const seq=++stage.current
    if(pending||suspended||invalid(draft))return
    const handle=setTimeout(()=>{
      post('stage',{scene:payload(draft),t:time,view:view.current})
        .catch(e=>{if(stage.current===seq)setError(e.message)})
    },145)
    return ()=>clearTimeout(handle)
  },[draft,time,tick,pending,suspended])

  useLayoutEffect(()=>{body.current?.scrollTo(0,0)},[tab,actor?.id])

  async function run(fn:()=>Promise<void>){
    if(pending||suspended)return
    setPending(true)
    resetError()
    try{await fn()}catch(err){setError(err instanceof Error?err.message:'invalid')}
    finally{setPending(false)}
  }
  function change(updated:Scene,cursor=time,camera=tab==='camera'||(tab==='look'&&cursor!==time)){
    if(updated===scene)return
    const h=stack.current
    const now=performance.now()
    const typing=document.activeElement instanceof HTMLInputElement
    if(!typing||!h.last||now-h.last>450||scene===saved.current){
      if(h.back.length>=60)h.back.shift()
      h.back.push(scene)
    }
    h.last=typing?now:0
    h.forward=[]
    resetError()
    setTime(Math.min(cursor,updated.duration))
    setScene(updated.actors===scene.actors?updated:{...updated,actors:updated.actors.map(alignWaits)})
    if(tab==='media')view.current=true
    else redraw(camera)
  }
  function undo(redo=false){
    const h=stack.current
    const item=(redo?h.forward:h.back).pop()
    if(!item)return
    const target=redo?h.back:h.forward
    target.push(scene)
    h.last=0
    setScene(item)
    setTime(Math.min(item.duration,time))
    resetError()
    redraw(true)
  }
  function enter(next:Scene,version='',copy=false){
    if(!copy)saved.current=next
    setScene(next)
    stack.current={back:[],forward:[],last:0}
    setRevision(version)
    select('')
    setMediaIndices({titles:0,logos:0})
    setMediaTab('titles')
    setTab(version?'camera':'scene')
    setTime(0)
    resetError()
    redraw(true)
  }
  function protect(fn:()=>void){
    if(dirty)ask({message:t('Ungespeicherte Änderungen verwerfen?','Discard unsaved changes?'),confirm:fn})
    else fn()
  }
  function starter(){
    protect(()=>capture(data=>enter(helicopter(data,[...library,scene],t),'',true)))
  }
  function close(){
    protect(()=>run(async()=>{await post('close')}))
  }
  function load(id:string){
    protect(()=>run(async()=>{
      const reply=await post('load',{id})
      enter(normalize(reply.scene),reply.revision)
    }))
  }
  function valid(){
    const error=invalid(scene)
    if(error)setError(error)
    return !error
  }
  function save(){
    if(!valid())return
    run(async()=>{
      const result=await post('save',{scene:payload(scene),revision})
      saved.current=scene
      setRevision(result.revision)
      setLibrary(list(result.scenes))
    })
  }
  function remove(){
    ask({message:t('Szene dauerhaft löschen?','Permanently delete scene?')+' “'+scene.name+'”',
      confirm:()=>run(async()=>{
        const capture=await post('capture')
        const result=await post('delete',{id:scene.id,revision})
        setLibrary(list(result.scenes))
        enter(empty(capture,list(result.scenes),t))
      })})
  }
  function capture(fn:(state:Capture)=>void){
    run(async()=>fn(await post('capture')))
  }
  function free(action:'fly'|'place'|'preview',data:object,finish:(state:Resume)=>void){
    if(action!=='fly'&&!valid())return
    run(async()=>{
      resume.current=finish
      try{
        await post(action,data)
        if(resume.current===finish)suspend(true)
      }catch(err){
        resume.current=null

        throw err
      }
    })
  }
  function preview(from:number){
    free('preview',{scene:payload(scene),t:from},()=>{})
  }
  function fly(camera?:View){
    const c=scene.cameras[cursor]
    if(!validTimecycle(scene)){setError('invalid_timecycle');return}
    const timeline=climate||scene.timecycle
      ?{t:time,duration:scene.duration,timeKeys:scene.timeKeys,weatherKeys:scene.weatherKeys,timecycle:scene.timecycle}:undefined
    free('fly',{camera,...timeline,time:scene.time,weather:scene.weather,effects:scene.effects},data=>{
      if(!camera){
        redraw(false)
        return
      }
      const updated={...c,...data.camera,mode:'fixed' as const,actor:'',orbit:undefined}
      change({...scene,cameras:scene.cameras.map(item=>item===c?updated:item)},c.t,true)
    })
  }
  function place(actor:Actor,index:number){
    const target=actor.route[index]
    const instant=target?.t??(actor.kind==='vehicle'||actor.route.length?0:time)
    free('place',{scene:payload(scene),id:actor.id,t:instant},data=>{
      if(!data.pose)return
      const updated=target?{...actor,route:actor.route.map(w=>w===target?{...w,...data.pose}:w)}:{...actor,...data.pose}
      change({...scene,actors:scene.actors.map(a=>a===actor?updated:a)},instant,false)
    })
  }
  function seek(t:number){
    setTime(t)
    redraw(true)
  }
  useLayoutEffect(()=>{
    function key(e:KeyboardEvent){
      if(suspended||pending||e.defaultPrevented||e.repeat)return
      if(e.key==='Escape'){
        if(question)ask(undefined)
        else close()
        return
      }
      if(!e.ctrlKey || question || e.target instanceof HTMLInputElement)return
      if(e.key==='Enter')preview(0)
      else if(e.key==='s')save()
      else if(e.key==='z'||e.key==='y')undo(e.key==='y')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  const overlay=<SceneEffects effects={scene.effects} onUnavailable={setUnavailable}/>
  if(suspended)return <>{overlay}</>
  const tabs=[
    {key:'camera',icon:CameraIcon,title:t('Kamera','Camera')},
    {key:'actors',icon:Layers3,title:t('Elemente','Elements')},
    {key:'look',icon:Aperture,title:'Look'},
    {key:'media',icon:Music2,title:t('Medien','Media')},
    {key:'scene',icon:SlidersHorizontal,title:t('Szene','Scene')},
  ] as const
  const minDuration=Math.max(500,scene.cameras.at(-1)?.t||0,
    scene.timeKeys?.at(-1)?.t??0,scene.weatherKeys?.at(-1)?.t??0,
    (scene.timecycle?.keys.at(-1)?.t??-1)+1,
    scene.music?.endMs??0,...(scene.titles??[]).map(c=>c.endMs),...(scene.logos??[]).map(c=>c.endMs),
    ...scene.actors.map(a=>Math.max(a.route.at(-1)?.t??0,(a.animation?.startMs??0)+1)))
  return <>{overlay}
  {tab==='media'&&!!(scene.titles?.length||scene.logos?.length)&&<div className="pointer-events-none fixed inset-y-0 left-0 right-[calc(36rem+1.5vw)]">
    <MediaLayer titles={scene.titles} logos={scene.logos} time={time}/>
  </div>}
  <main className="fixed inset-y-[2.4vh] right-[1.5vw] flex w-[36rem] max-w-[97vw] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#101011f5] shadow-xl">
    <div inert={pending||!!question} className="flex min-h-0 flex-1 flex-col">
      <header className="shrink-0 px-5 pt-4">
        <div className="flex items-center gap-2">
          <Clapperboard className="mr-1 size-[1.7rem] text-signal"/>
          <h1 className="mr-auto text-[1.38rem] font-bold tracking-tight">Scene Creator</h1>
          <button className="key icon size-8" disabled={!stack.current.back.length} title={t('Rückgängig','Undo')} onClick={()=>undo()}><Undo2/></button>
          <button className="key icon size-8" disabled={!stack.current.forward.length} title={t('Wiederholen','Redo')} onClick={()=>undo(true)}><Redo2/></button>
          <button className="key icon ml-1 size-8 hover:text-red-300" title={t('Schließen','Close')} onClick={close}><X/></button>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <div className="min-w-0 flex-1 [&>div>button]:w-full [&>div>button:disabled]:opacity-80">
            <Select label={t('Szene öffnen','Open scene')} options={library.map(row=>({value:row.id,label:row.name+' · '+row.id}))}
              value={revision?scene.id:''} update={load}>
              <FolderOpen/><span className="mr-auto truncate">{scene.name||scene.id}</span>
            </Select>
          </div>
          <button className="key icon" title={t('Liste neu laden','Refresh list')} onClick={()=>run(async()=>setLibrary(list((await post('list')).scenes)))}><RotateCw/></button>
          <button className="key" onClick={()=>protect(()=>capture(data=>enter(empty(data,library,t))))}><Plus/>{t('Neu','New')}</button>
          <button className="key text-signal" onClick={()=>fly()}><Move3D/>Freecam</button>
        </div>
        <nav className="mt-3.5 flex justify-between border-b border-line">
          {tabs.map(({key,icon:Icon,title})=><button key={key} onClick={()=>setTab(key)}
            aria-pressed={tab===key} className="flex h-11 items-center justify-center gap-1 border-b-2 border-transparent text-[.93rem] font-semibold text-soft hover:text-white aria-pressed:border-signal aria-pressed:text-white [&>svg]:size-[1.12rem]">
            <Icon/>{title}{(key==='camera'||key==='actors')&&<small className="text-soft">{key==='actors'?scene.actors.length:scene.cameras.length}</small>}
          </button>)}
        </nav>
      </header>
      <section ref={body} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-5 py-4 [&>*]:shrink-0">
        {tab==='camera' ? <CameraTrack scene={scene} time={time} change={change} seek={seek} fly={fly} capture={capture}/>
        :tab==='actors'?<Actors scene={scene} time={time} id={id} change={change} select={select} seek={seek} place={place} capture={capture}/>
        :tab==='look'?<LookEditor scene={scene} cursor={time} change={change} seek={seek} unavailable={unavailable}/>
        :tab==='media'?<MediaEditor scene={scene} tracks={list(start.tracks??[])} change={change} time={time} seek={seek}
          logoFiles={list(start.logoFiles??[])} tab={mediaTab} index={selectedMedia} select={chooseMedia}/>
        :<>
          <div className="groupbox">
            <Text label={t('Name der Szene','Scene name')} value={scene.name} update={name=>change({...scene,name})}/>
            <div className="grid grid-cols-[2fr_1fr] gap-3">
              <Text label={t('Szenen-ID für Aufrufe','Scene ID for playback')} value={scene.id} disabled={!!revision}
                update={id=>change({...scene,id})} max={40}/>
              <Time label={t('Dauer (s)','Duration (s)')} value={scene.duration} update={duration=>change({...scene,duration})} min={minDuration} max={180000}/>
            </div>
            <Toggle label={t('Überspringen erlauben','Allow skipping')} value={scene.skippable} update={skippable=>change({...scene,skippable})}/>
          </div>
          <p className="text-sm leading-relaxed text-soft">{t('Alle Spuren einschließlich Wetter und Uhrzeit bestimmen das früheste Ende','All tracks including weather and time determine the earliest end')} · {timecode(minDuration)}</p>
          <div className="flex gap-2">
            <button className="key" onClick={()=>enter({...scene,id:nextId([...library,scene],'scene_'),name:t('Kopie','Copy')+' '+scene.name.slice(0,35)},'',true)}>
              <Copy/>{t('Kopie erstellen','Make a copy')}</button>
            {start.canDelete && <button className="key text-red-300" disabled={!revision} onClick={remove}><Trash2/>{t('Löschen','Delete')}</button>}
          </div>
          <div className="mt-1 flex flex-col gap-2 border-t border-line pt-4">
            <button className="key justify-start text-signal" onClick={()=>protect(()=>enter(arrival([...library,scene],t),'',true))}>
              <PlaneLanding/>{t('Vorlage · Ankunft in Vice City','Template · Arrival in Vice City')}<span className="ml-auto text-soft">30 s</span>
            </button>
            <p className="mb-1 text-sm leading-relaxed text-soft">{t('Anflug, Empfang und Abfahrt in der Banshee. Fester Drehort am Flughafen von Vice City.',
              'Fly in, meet the crew and leave in a Banshee. Set at Vice City International Airport.')}</p>
            <button className="key justify-start text-signal" onClick={starter}>
              <Clapperboard/>{t('Vorlage · Helikopterflug','Template · Helicopter flight')}<span className="ml-auto text-soft">12 s</span>
            </button>
            <p className="text-sm leading-relaxed text-soft">{t('Erstellt einen lokalen Entwurf 45 m über dir. Im Freien mit Platz in Blickrichtung starten.',
              'Creates a local draft 45 m above you. Start outdoors with a clear path ahead.')}</p>
            <button className="key justify-start text-signal" onClick={()=>protect(()=>capture(data=>enter(walkOrbit(data,[...library,scene],t),'',true)))}>
              <Orbit/>{t('Vorlage · Orbit & Laufweg','Template · Orbit & walk')}<span className="ml-auto text-soft">12 s</span>
            </button>
            <p className="text-sm leading-relaxed text-soft">{t('Die Kamera umrundet dein Double. Lass vor dir 8 m Weg und seitlich 4 m Platz.',
              'The camera circles your double. Allow 8 m ahead and 4 m on each side.')}</p>
          </div>
        </>}
      </section>
      <Timeline time={time} duration={scene.duration} points={track} seek={seek} preview={()=>preview(time)}
        cues={cues} selected={selectedMedia}
        track={environment?lookLabel:cues?mediaLabel:routed?(wandering?t('Freie Fahrt','Free drive'):routed.kind==='vehicle'?'Route':t('Laufweg','Path'))+' · '+routed.label:action?t('Aktion','Action')+' · '+actor.label:t('Kamerafahrt','Camera track')}/>
      {error && <button className="mx-5 mb-2 flex shrink-0 items-center justify-between gap-2 rounded-md bg-red-300/10 px-3 py-2 text-left text-red-200"
        role="alert" onClick={resetError}><span className="min-w-0 break-words">{Object.hasOwn(problems,error)?problems[error]:error}</span><X/></button>}
      <footer className="flex shrink-0 items-center gap-2 border-t border-line px-5 py-3">
        <span className="mr-auto flex min-w-0 items-center gap-2 text-[.9rem] text-soft">
          {revision&&!dirty?<Check className="size-4 text-signal"/>:<span className="size-1.5 rounded-full bg-amber-300"/>}
          {pending?'…':dirty?t('Geändert','Edited'):revision?t('Gespeichert','Saved'):t('Entwurf','Draft')}
        </span>
        <button className="key" title="Ctrl + Enter" onClick={()=>preview(0)}><Play/>{t('Vorschau','Preview')}</button>
        <button className="key bg-neutral-100 font-bold text-black enabled:hover:bg-white" title="Ctrl + S" onClick={save}><Save/>{t('Speichern','Save')}</button>
      </footer>
    </div>
    {question&&<div role="dialog" aria-modal="true" className="absolute inset-0 grid place-items-center bg-black/70 p-6">
      <div className="rounded-xl border border-line bg-pane p-5">
        <p className="mb-5 text-lg font-bold break-all">{question.message}</p>
        <div className="flex justify-end gap-3">
          <button className="key" autoFocus onClick={()=>ask(undefined)}><ArrowLeft/>{t('Abbrechen','Cancel')}</button>
          <button className="key text-red-200" onClick={()=>{ask(undefined);question.confirm()}}>{t('Bestätigen','Confirm')}</button>
        </div>
      </div>
    </div>}
  </main></>
}

function LoadingMask({locale}:{locale:string|null}){
  const [showSpinner,setSpinner]=useState(false)
  useLayoutEffect(()=>{
    if(!locale){
      setSpinner(false)
      return
    }
    const timer=window.setTimeout(()=>setSpinner(true),500)
    return ()=>window.clearTimeout(timer)
  },[locale])
  return <div aria-hidden={!locale} data-loading={!!locale}
    className="pointer-events-none fixed inset-0 z-50 bg-black opacity-0 transition-opacity duration-[180ms] data-[loading=true]:opacity-100 data-[loading=true]:duration-0">
    {showSpinner&&<div role="status" className="absolute right-8 bottom-7 flex items-center gap-2 text-sm text-neutral-300">
      <LoaderCircle className="animate-spin"/>{locale==='en'?'Loading scene…':'Szene wird geladen…'}
    </div>}
  </div>
}

function App(){
  const [loading,setLoading]=useState<string|null>(null)
  const [effects,setEffects]=useState<Effects>()
  const [hint,showHint]=useState('')
  const [session,setSession]=useState<{data:Start;id:number}>()
  useLayoutEffect(()=>{
    let seq=0
    function receive({data}:MessageEvent){
      if(data?.action==='loading')setLoading(data.data?.visible===true?(data.data.locale||document.documentElement.lang):null)
      if(data?.action==='effects')setEffects(data.data)
      if(data?.action==='open'||data?.action==='close'){setLoading(null);setEffects(undefined)}
      if(data?.action==='open'&&data.data?.camera&&data.data?.point){
        document.documentElement.lang=data.data.locale==='en'?'en':'de'
        const accent=data.data.accent
        document.documentElement.style.setProperty('--color-signal',/^#[0-9a-f]{6}$/i.test(accent)?accent:'')
        setSession({data:data.data,id:++seq})
      }
      if(data?.action==='close')setSession(undefined)
      if(data?.action==='hint')showHint(data.data?.text||'')
      if(['open','close','resume'].includes(data?.action))showHint('')
    }
    window.addEventListener('message',receive)
    // The browser can finish loading before Lua registers its callbacks.
    let stopped=false, retry=0
    function announce(){
      post('ready').catch(()=>{if(!stopped)retry=window.setTimeout(announce,750)})
    }
    announce()
    return ()=>{
      stopped=true
      window.clearTimeout(retry)
      window.removeEventListener('message',receive)
    }
  },[])
  return <>
    {!session&&<SceneEffects effects={effects}/>}
    {!session&&<LoadingMask locale={loading}/>}
    {hint&&<div role="status" className="pointer-events-none fixed bottom-[5vh] left-1/2 w-max max-w-[94vw] -translate-x-1/2 rounded-lg border border-line bg-pane/95 px-5 py-3 text-center text-base">{hint}</div>}
    {session&&<Language.Provider value={(de,en)=>session.data.locale==='en'?en:de}>
    <Editor key={session.id} start={session.data}/>
    </Language.Provider>}
    <SceneMedia/>
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
