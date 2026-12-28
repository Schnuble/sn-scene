export type Vec = {x:number; y:number; z:number}
export type Pose = Vec & {heading:number; pitch:number; roll:number}
export type View = Vec & {yaw:number; pitch:number; roll:number; fov:number}
export type Ease = 'smooth' | 'linear' | 'hold'
export type TimeKey = {t:number;hour:number;minute:number;ease:Ease;direction:'forward'|'backward'|'shortest'}
export type WeatherKey = {t:number;weather:string;ease:Ease}
export type TimecycleKey = {t:number;modifier:string;strength:number;blendMs:number}
export type Timecycle = {enabled:boolean;fadeOutMs:number;keys:TimecycleKey[]}
export type Orbit = {radius:number; height:number; speed:number; angle:number}
export type Camera = View & {
  t:number; ease:Ease; shake:number
  mode:'fixed'|'attach'|'follow'|'orbit'; actor:string; offset:Vec; orbit?:Orbit
  look:'rotation'|'point'|'actor'; target:string; point:Vec
}
export type DriveMode = 'road'|'direct'|'exact'|'wander'
type DrivingStyle = 'normal'|'sport'|'aggressive'
export type Waypoint = Pose & {
  t:number; ease:Ease
  gait?:'walk'|'run'|'sprint'
  speedMode?:'auto'|'manual'|'full'; speedKmh?:number
  drivingStyle?:DrivingStyle; stop?:boolean
}
export type Animation = {startMs?:number} & ({scenario:string} | {
  dict:string; clip:string; duration:number; flags:number; blendIn:number; blendOut:number
})
export type Kind = 'player'|'ped'|'vehicle'|'prop'
export type Actor = Pose & {
  id:string; label:string; kind:Kind; model:string
  engine:boolean; drive?:boolean; driveMode?:DriveMode; route:Waypoint[]
  snapToRoad?:boolean; avoidTraffic?:boolean; avoidPeds?:boolean; slowCorners?:boolean; ignoreSignals?:boolean
  wanderSpeedKmh?:number; wanderStyle?:DrivingStyle
  vehicle:string; seat:number; weapon:string; animation?:Animation
}
export type Summary = {id:string; name:string; duration:number; revision:string}
export type Effects = Partial<{
  saturation:number; contrast:number; brightness:number; sepia:number; glow:number
  vignette:number; letterbox:boolean; motionBlur:number
}>
export type Cue = {startMs:number; endMs:number; fadeInMs:number; fadeOutMs:number}
export const fonts = {dm:'DM Sans',unbounded:'Unbounded',barlow:'Barlow Condensed',dafoe:'Mr Dafoe'} as const
export type FontId = keyof typeof fonts
type Position='top'|'center'|'bottom'
export type TitleCue = Cue & {title:string; subtitle:string; position:Position; font?:FontId; subtitleFont?:FontId}
export type LogoCue = Cue & {
  file:string; position:Position; align:'left'|'center'|'right'; size:number
  frame:'none'|'line'|'corners'|'glass'|'halo'; color:string; effect:'fade'|'zoom'|'rise'|'wipe'
}
export function validLogoFile(file:unknown):file is string {
  return typeof file==='string' && file.length<=128 && !file.includes('..') &&
    /^[A-Za-z0-9_][A-Za-z0-9 _.-]*\.(png|jpg|jpeg|webp)$/.test(file)
}
export function logoUrl(file:string){
  return validLogoFile(file)?new URL('../logos/'+encodeURIComponent(file),document.baseURI).href:undefined
}
export type MusicCue = Cue & {track:string; volume:number; offsetMs:number}
export { cueLevel } from '../vendor/sn-audio/track'
export type Track = {id:string; label:string; file:string}
export type Scene = Omit<Summary,'revision'> & {
  version:1; skippable:boolean; cameras:Camera[]; actors:Actor[]
  weather?:string; time?:{hour:number;minute:number}; effects?:Effects
  timeKeys?:TimeKey[]; weatherKeys?:WeatherKey[]; timecycle?:Timecycle
  titles?:TitleCue[]; logos?:LogoCue[]; music?:MusicCue
}
export type Capture = {camera:View; point:Vec & {heading:number}}
export type Start = Capture & {locale:string; scenes:Summary[]; canDelete?:boolean; accent?:string; tracks?:Track[]; logoFiles?:string[]}
export type Resume = Capture & {pose?:Pose; cancelled:boolean; error?:string}
export type Lang = (de:string,en:string)=>string

export const limits = {player:1,ped:16,vehicle:8,prop:32}
export const defaultSpeedKmh = 80
export const defaultWanderKmh = 40
// Old scenes use the original straight-line driver unless AI was turned off.
export const vehicleMode = ({driveMode,drive}:Pick<Actor,'driveMode'|'drive'>):DriveMode =>
  driveMode??(drive===false?'exact':'direct')
export const easeLabels = (t:Lang) => ({
  smooth:t('Sanft','Smooth'), linear:'Linear', hold:t('Halten & Schnitt','Hold & cut'),
})
export const labels = (t:Lang) => ({
  player:t('Spieler','Player'),ped:'NPC',vehicle:t('Fahrzeug','Vehicle'),prop:t('Objekt','Prop'),
})
export const origin = {x:0, y:0, z:0}
export const timecode = (ms:number) => (ms/1000).toFixed(ms%10?3:2)+' s'
export const at = (points:{t:number}[],time:number) => points.filter(p=>p.t<=time).length-1
export const list = <T>(items:T[]) => Array.isArray(items) ? items : []
export const position = ({x,y,z}:Vec) => ({x,y,z})
export const degrees = (radians:number) => radians*180/Math.PI

export function shot(camera:View, time=0):Camera {
  return {...camera,t:time,ease:'smooth',shake:0,mode:'fixed',actor:'',offset:{x:0,y:-4,z:1.6},
    look:'rotation',target:'',point:{...origin}}
}

export function nextId(items:{id:string}[],prefix:string) {
  let n=1
  while(items.some(item=>item.id===prefix+n)) n++
  return prefix+n
}

export function empty(data:Capture,scenes:Summary[],t:Lang):Scene {
  return {version:1,id:nextId(scenes,'scene_'),name:t('Neue Szene','New scene'),duration:10000,
    skippable:true,cameras:[shot(data.camera)],actors:[]}
}

function defaults() {
  return {vehicle:'',seat:-1,engine:false,route:[],weapon:'',model:'',pitch:0,roll:0}
}

// Stored actors only carry fields relevant to their kind.
type StoredActor = Pose & Pick<Actor,'id'|'kind'|'label'|'model'> & Partial<Actor>
export type StoredScene = Omit<Scene,'actors'> & {actors:StoredActor[]}
export function normalize(scene:StoredScene):Scene {
  const {titles,logos,timeKeys,weatherKeys,timecycle,...rest}=scene
  return {...rest,...(list(titles??[]).length?{titles}:{}),
    ...(list(logos??[]).length?{logos}:{}),
    ...(list(timeKeys??[]).length?{timeKeys}:{}),
    ...(list(weatherKeys??[]).length?{weatherKeys}:{}),
    ...(timecycle&&list(timecycle.keys).length?{timecycle}:{}),
    actors:list(scene.actors).map(actor=>({...defaults(),...actor,route:list(actor.route??[])}))}
}

// Keep implicit defaults out of old scenes and never send a stale manual speed.
function waypointPayload({speedMode,speedKmh,drivingStyle,...point}:Waypoint):Waypoint {
  const wp:Waypoint=point
  if(speedMode && speedMode!=='auto')wp.speedMode=speedMode
  if(speedMode==='manual')wp.speedKmh=speedKmh??defaultSpeedKmh
  if(drivingStyle && drivingStyle!=='normal')wp.drivingStyle=drivingStyle
  return wp
}

// Wait keys stay attached to the preceding position, including after a
// placement, deletion or a move of the actor's initial pose.
export function alignWaits(actor:Actor):Actor {
  if((actor.kind!=='player' && actor.kind!=='ped') || !actor.route.some(p=>p.ease==='hold'))return actor
  let prev:Pose=actor
  const route=actor.route.map(p=>{
    if(p.ease!=='hold'){ prev=p; return p }
    const {x,y,z,heading,pitch,roll}=prev
    return {...p,x,y,z,heading,pitch,roll,gait:'walk' as const}
  })
  return {...actor,route}
}

// Only send fields used by that actor. Arbitrary empty Lua lists can return as objects.
export function payload(scene:Scene) {
  const {timecycle,...rest}=scene
  return {...rest,...(timecycle?.keys.length?{timecycle}:{}),actors:scene.actors.map(actor=>{
    const {engine,drive,driveMode,snapToRoad,slowCorners,avoidTraffic,avoidPeds,ignoreSignals,wanderSpeedKmh,wanderStyle,
      route,seat,vehicle,weapon,animation,...p}=actor
    if(p.kind==='vehicle'){
      const mode=vehicleMode({driveMode,drive})
      return {...p,engine,route:route.map(waypointPayload),
        ...(driveMode?{driveMode}:{}),...(mode==='exact'?{drive:false}:{}),
        ...(mode==='road'||mode==='wander'?{avoidTraffic:avoidTraffic??true,avoidPeds:avoidPeds??true}:{}),
        ...(mode==='road'?{snapToRoad:snapToRoad??true,slowCorners:slowCorners??true}:{}),
        ...(mode==='road'&&ignoreSignals?{ignoreSignals:true}:{}),
        ...(mode==='wander'?{wanderSpeedKmh:wanderSpeedKmh??defaultWanderKmh,wanderStyle:wanderStyle??'normal'}:{})}
    }
    if(p.kind==='prop') return p
    if(vehicle) return {...p,seat,vehicle}
    return {...p,weapon,animation,...(route.length?{route}:{})}
  })}
}

export function createActor(kind:Kind,scene:Scene,point:Capture['point'],t:Lang):Actor {
  const count=scene.actors.filter(a=>a.kind===kind).length
  const model={player:'',vehicle:'thrax',ped:'0xF383E91505DB5484',prop:'prop_am_roadcone_01a'}
  return {...defaults(),...point,kind,id:nextId(scene.actors,'a'),model:model[kind],engine:kind==='vehicle',
    ...(kind==='vehicle'?{driveMode:'road' as const}:{}),
    label:labels(t)[kind]+(kind==='player'?'':' '+(count+1))}
}

export const viceCityGlow={saturation:128,contrast:108,brightness:104,sepia:6,glow:50,motionBlur:24}

export function walkOrbit(data:Capture,used:{id:string}[],t:Lang):Scene {
  const {x,y,z,heading}=data.point
  const ahead=(meters:number)=>({
    x:x-Math.sin(heading)*meters,y:y+Math.cos(heading)*meters,z,heading,pitch:0,roll:0,
  })
  const scene:Scene={version:1,id:nextId(used,'orbit_'),name:t('Orbit · Spaziergang','Orbit · Walk'),
    duration:12000,skippable:true,actors:[],cameras:[],effects:{...viceCityGlow}}
  const walker=createActor('player',scene,ahead(3),t)
  walker.route=[
    {...ahead(3),t:1000,ease:'hold',gait:'walk'},
    {...ahead(8),t:7500,ease:'linear',gait:'walk'},
  ]
  scene.actors.push(walker)
  scene.cameras.push({...shot(data.camera),mode:'orbit',ease:'hold',roll:0,fov:50,
    look:'actor',target:walker.id,point:{...origin,z:1},
    orbit:{angle:degrees(heading)%360,speed:30,radius:3.8,height:.55}})
  return scene
}

// The first camera passes the helicopter on its right. Both moving keys stay behind it.
export function helicopter(data:Capture,used:{id:string}[],t:Lang):Scene {
  const {x,y,z,heading}=data.point
  const sin=Math.sin(heading), cos=Math.cos(heading)
  const locate=(right:number,forward:number,up:number)=>({
    x:x+cos*right-sin*forward, y:y+sin*right+cos*forward, z:z+45+up,
  })
  const start={...locate(0,0,0),heading}
  const scene=empty(data,[],t)
  const heli=createActor('vehicle',scene,start,t)
  heli.model='buzzard'
  heli.driveMode='exact'
  heli.drive=false
  heli.label='Buzzard'
  heli.route=[6000,12000].map(time=>({...locate(0,time*.008,0),heading,t:time,pitch:0,roll:0,ease:'linear'}))
  scene.actors.push(heli)
  const pilot=createActor('player',scene,start,t)
  pilot.vehicle=heli.id
  scene.actors.push(pilot)
  function key(time:number,mode:Camera['mode'],right:number,forward:number,up:number,fov:number):Camera{
    const camera=shot({...locate(right,time*.008+forward,up),yaw:degrees(heading),pitch:-12,roll:0,fov},time)
    return {...camera,mode,actor:mode==='fixed'?'':heli.id,offset:{x:right,y:forward,z:up},
      look:'actor',target:heli.id,point:{x:0,y:0,z:.6},shake:.08}
  }
  return {...scene,id:nextId(used,'heli_'),name:t('Helikopterflug','Helicopter flight'),duration:12000,
    cameras:[key(0,'fixed',20,12,5,39),key(5000,'follow',12,-14,5,40),key(10000,'attach',2,-16,3,46)]}
}

export function withoutActor(scene:Scene,id:string):Scene {
  return {...scene,actors:scene.actors.filter(a=>a.id!==id).map(a=>a.vehicle===id?{...a,vehicle:'',seat:-1}:a),
    cameras:scene.cameras.map(c=>({...c,
      ...(c.actor===id?{actor:'',mode:'fixed' as const}:{}),
      ...(c.target===id?{target:'',look:'rotation' as const,
        ...(c.mode==='orbit'?{mode:'fixed' as const,orbit:undefined}:{})}:{})}))}
}

// Insert at the playhead. On an existing key, use a gap before its successor or extend the take.
export function nextTime(points:{t:number}[],cursor:number,duration:number) {
  const last=points.at(-1)?.t ?? 0
  if (cursor>0 && points.every(p=>p.t!==cursor)) return cursor
  if (cursor>=last && last<180000) return Math.min(180000,last+3000,duration>last?duration:180000)
  const next=points.find(p=>p.t>cursor)
  if (next && next.t>cursor+1) return Math.floor((cursor+next.t)/2)
  return null
}

function validCue({startMs,endMs,fadeInMs,fadeOutMs}:Cue,duration:number){
  return [startMs,endMs,fadeInMs,fadeOutMs].every(n=>Number.isInteger(n)&&n>=0)
    && endMs>startMs && endMs<=duration && fadeInMs+fadeOutMs<=endMs-startMs
}

export function validModifier(value:string) {
  if(value==='')return true // Dedicated Off key.
  if(/^0x/i.test(value))return /^0x[\da-f]{1,8}$/i.test(value)&&Number(value)!==0
  if(/^-?\d+$/.test(value)){
    const hash=Number(value)
    return hash!==0&&hash>=-2147483648&&hash<=4294967295
  }
  return /^[a-z0-9_ .-]{1,80}$/i.test(value)&&/[a-z0-9]/i.test(value)
}

export function validTimecycle({timecycle,duration}:Scene){
  if(!timecycle)return true
  const ms=(n:number)=>Number.isInteger(n)&&n>=0&&n<=180000
  const {enabled,fadeOutMs,keys}=timecycle
  return typeof enabled==='boolean'&&ms(fadeOutMs)&&keys.length<=48&&keys.every((key,i)=>
    ms(key.t)&&key.t<duration&&key.t>(keys[i-1]?.t??-1)&&ms(key.blendMs)&&
    typeof key.modifier==='string'&&validModifier(key.modifier)&&
    Number.isFinite(key.strength)&&key.strength>=0&&key.strength<=1)
}

export function invalid(scene:Scene):string|undefined {
  const bytes = (s:string) => new TextEncoder().encode(s).length
  if(!/^[a-z0-9_-]{1,40}$/.test(scene.id)) return 'invalid_id'
  if(!scene.name.trim() || bytes(scene.name)>80) return 'invalid_name'
  const {titles=[],logos=[],music,timeKeys=[],weatherKeys=[]}=scene
  if(!validTimecycle(scene))return 'invalid_timecycle'
  if((timeKeys.length&&!scene.time)||(weatherKeys.length&&!scene.weather))return 'invalid_look'
  for(const keys of [timeKeys,weatherKeys]){
    if(keys.length>48||keys.some((key,i)=>!Number.isInteger(key.t)||key.t<=(keys[i-1]?.t??0)||key.t>scene.duration))
      return 'invalid_look'
  }
  if(titles.length>24)return 'invalid_title'
  for(const cue of titles){
    if(!validCue(cue,scene.duration) || !['top','center','bottom'].includes(cue.position) ||
      (cue.font!==undefined&&!Object.hasOwn(fonts,cue.font)) ||
      (cue.subtitleFont!==undefined&&!Object.hasOwn(fonts,cue.subtitleFont)) ||
      (!cue.title.trim()&&!cue.subtitle.trim()) || bytes(cue.title)>256 || bytes(cue.subtitle)>512 ||
      /[\x00-\x1F\x7F]/.test(cue.title+cue.subtitle))return 'invalid_title'
    if(titles.some(c=>c!==cue&&c.position===cue.position&&c.startMs<cue.endMs&&cue.startMs<c.endMs))
      return 'title_overlap'
  }
  if(logos.length>24)return 'invalid_logo'
  for(const cue of logos){
    if(!validCue(cue,scene.duration) || !validLogoFile(cue.file) ||
      !['top','center','bottom'].includes(cue.position) || !['left','center','right'].includes(cue.align) ||
      !Number.isInteger(cue.size) || cue.size<4 || cue.size>70 || !/^#[a-fA-F0-9]{6}$/.test(cue.color) ||
      !['none','line','corners','glass','halo'].includes(cue.frame) || !['fade','zoom','rise','wipe'].includes(cue.effect))
      return 'invalid_logo'
    if(logos.some(c=>c!==cue&&c.position===cue.position&&c.align===cue.align&&c.startMs<cue.endMs&&cue.startMs<c.endMs))
      return 'logo_overlap'
  }
  if(music && (!validCue(music,scene.duration) || !/^[a-z0-9_-]{1,40}$/.test(music.track) ||
    !Number.isInteger(music.volume) || music.volume<0 || music.volume>100 ||
    !Number.isInteger(music.offsetMs) || music.offsetMs<0 || music.offsetMs>3600000))return 'invalid_music'
  const model=(s:string)=>/^0x/i.test(s) ? /^0x[0-9a-f]{1,16}$/i.test(s)&&!/^0x0+$/i.test(s) : /^[\w-]+$/.test(s)&&bytes(s)<=80
  const seats=new Set<string>()
  for(const a of scene.actors){
    if(a.kind!=='player' && !model(a.model))return 'invalid_actor'
    if(bytes(a.label)>64 || (a.weapon&&!model(a.weapon)))return 'invalid_actor'
    if(a.vehicle){
      const key=a.vehicle+'/'+a.seat
      if(seats.has(key)) return 'duplicate_seat'
      seats.add(key)
    }
    const anim=a.animation
    const start=anim?.startMs??0
    if((a.kind==='ped'||a.kind==='player')&&a.route.length){
      if(a.vehicle||a.route.length>48)return 'invalid_route'
      let prev=0
      for(const wp of a.route){
        if(!Number.isInteger(wp.t)||wp.t<=prev||wp.t>scene.duration||
          !['linear','hold'].includes(wp.ease)||!['walk','run','sprint'].includes(wp.gait??'walk'))return 'invalid_route'
        prev=wp.t
      }
      if(anim&&start<prev)return 'walk_overlap'
    }
    if(!Number.isInteger(start) || start<0 || start>=scene.duration)return 'invalid_start'
    if(anim && ('scenario' in anim? !anim.scenario || /\s/.test(anim.scenario) || bytes(anim.scenario)>128
        : !anim.dict.trim() || !anim.clip.trim() || bytes(anim.dict)>128 || bytes(anim.clip)>128))return 'invalid_animation'
  }
  if(!scene.cameras.length)return 'invalid_camera'
  for(const c of scene.cameras) {
    if(c.mode==='orbit'){
      const o=c.orbit
      if(!o || c.look==='rotation' || ![o.radius,o.height,o.speed,o.angle].every(Number.isFinite)
        || o.radius<.25 || o.radius>1000 || Math.abs(o.height)>500 || Math.abs(o.speed)>360 || Math.abs(o.angle)>360)return 'invalid_camera'
    }else if(c.mode!=='fixed'&&!c.actor)return 'invalid_camera'
    if(c.look==='actor' && !scene.actors.some(a=>a.id===c.target))return 'invalid_camera'
  }
}

export const errorText = (t:Lang):Record<string,string>=>({
  busy:t('Gerade beschäftigt.','Busy, try again.'),
  invalid:t('Prüfe deine Eingaben.','Check your inputs.'),
  invalid_name:t('Name fehlt oder ist zu lang.','Name missing or too long.'),
  invalid_id:t('ID mit a–z, 0–9, _ oder - angeben.','Use a–z, 0–9, _ or - in ID.'),
  invalid_actor:t('Modell und Bezeichnung prüfen.','Check model and label.'),
  invalid_camera:t('Kamerapunkt und Ziel prüfen.','Check shot and target.'),
  invalid_look:t('Wetter, Uhrzeit und Effekte prüfen.','Check weather, time and effects.'),
  invalid_timecycle:t('Timecycle prüfen. Gib einen Effektnamen oder einen gültigen 32-Bit-Hash an und prüfe die Zeiten.',
    'Check the timecycle name or 32-bit hash and key timings.'),
  timecycle_unknown:t('Das Spiel kennt diesen Effekt nicht. Prüfe den Namen oder Hash.',
    'The game could not find this effect. Check its name or hash.'),
  timecycle_busy:t('Ein anderer Effekt ist aktiv. Schalte ihn für die Vorschau aus.',
    'Another effect is active. Turn it off to preview this track.'),
  timecycle_unavailable:t('Timecycle-Effekte sind auf diesem Client nicht verfügbar.',
    'Timecycle effects are unavailable on this client.'),
  invalid_title:t('Text und Zeiten prüfen. Maximal 256 Byte im Titel und 512 im Untertitel.','Check text and timing. Up to 256 bytes for titles and 512 for subtitles.'),
  title_overlap:t('Texte an derselben Position dürfen sich zeitlich nicht überschneiden.','Titles in the same position cannot overlap.'),
  invalid_logo:t('Logodatei, Rahmen, Größe und Zeiten prüfen.','Check the logo file, frame, size and timing.'),
  logo_overlap:t('Gleichzeitige Logos brauchen unterschiedliche Positionen.','Overlapping logos need different positions.'),
  invalid_music:t('Musiktitel, Lautstärke und Zeiten prüfen.','Check music track, volume and timing.'),
  music_catalog:t('Titel fehlt in config.lua oder der Dateiname ist ungültig.','Track missing in config.lua or invalid filename.'),
  music_fetch:t('Musikdatei nicht abrufbar. Pfad im Serverpaket prüfen.','Cannot load track. Check the path in the server package.'),
  music_empty:t('Musikdatei ist leer.','Music file is empty.'),
  music_decode:t('Audiodaten konnten nicht dekodiert werden.','Cannot decode the audio data.'),
  music_output:t('Audioausgabe in der WebView gestoppt. Ausgabegerät prüfen.','WebView audio stopped. Check the output device.'),
  music_timeout:t('Musik nach 10 Sekunden noch nicht geladen.','Music did not load within 10 seconds.'),
  music_offset:t('Songstart liegt außerhalb des Titels.','Song offset is outside the track.'),
  music_error:t('Musikwiedergabe fehlgeschlagen.','Music playback failed.'),
  invalid_route:t('Wegpunkte prüfen.','Check waypoints.'),
  walk_overlap:t('Die Aktion kann erst am letzten Wegpunkt beginnen.','Start the action at or after the last waypoint.'),
  walk_failed:t('Laufweg konnte nicht gestartet werden.','Could not start walking route.'),
  drive_failed:t('Fahrbefehl fehlgeschlagen. Prüfe Startpunkt und Fahrmodus.','Driving task failed. Check the starting position and driving mode.'),
  invalid_start:t('Die Aktion muss vor dem Szenenende beginnen.','The action must start before the scene ends.'),
  invalid_animation:t('Animation oder Szenario vervollständigen.','Complete the animation or scenario.'),
  duplicate_seat:t('Dieser Sitz ist bereits belegt.','This seat is already occupied.'),
  stale:t('Szene wurde geändert. Als Kopie sichern oder neu laden.','Scene changed. Save as a copy or reload.'),
  forbidden:t('Berechtigung fehlt.','Permission denied.'),
  storage:t('Speicher nicht verfügbar.','Storage unavailable.'),
  missing:t('Szene nicht gefunden.','Scene not found.'),
  timeout:t('Keine Antwort.','Request timed out.'),
  limit:t('Maximale Szenenzahl erreicht.','Scene limit reached.'),
  too_large:t('Szene ist zu groß.','Scene is too large.'),
  actor_failed:t('Objekt konnte nicht platziert werden.','Could not place object.'),
  actor_lost:t('Objekt fehlt.','Missing object.'),
  model_failed:t('Modell konnte nicht geladen werden.','Could not load model.'),
  seat_failed:t('Sitz nicht verfügbar.','Seat unavailable.'),
  animation_failed:t('Animation nicht verfügbar.','Animation unavailable.'),
  weapon_failed:t('Waffenmodell nicht verfügbar.','Weapon model unavailable.'),
  raycast_unavailable:t('Platzierung für diesen Client nicht verfügbar.','Placement unavailable on this client.'),
  camera_lost:t('Kamera nicht mehr verfügbar.','Camera lost.'),
  no_space:t('Anderen Zeitpunkt wählen.','Choose another time.'),
})
