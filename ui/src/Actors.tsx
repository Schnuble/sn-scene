import { Box, Car, Crosshair, LocateFixed, Plus, Timer, Trash2, UserRound, Users } from 'lucide-react'
import {Num, Select, Text, Time, Toggle, useLang, XYZ} from './fields'
import {at, createActor, defaultSpeedKmh, defaultWanderKmh, degrees, easeLabels, labels, limits, nextTime, position,
  timecode, vehicleMode, withoutActor, type Actor, type Animation, type Capture, type DriveMode, type Kind, type Lang,
  type Scene, type Waypoint} from './scene'

const icons={vehicle:Car,player:UserRound,ped:Users,prop:Box}

export function Actors({scene,time,id,change,select,seek,place,capture}:{
  scene:Scene; time:number; id:string; change:(scene:Scene,time?:number)=>void;select:(id:string)=>void
  seek:(time:number)=>void;place:(a:Actor,point:number)=>void;capture:(cb:(data:Capture)=>void)=>void
}) {
  const t=useLang(), kinds=labels(t), items=scene.actors, a=items.find(a=>a.id===id)??items[0]
  const person=a && (a.kind==='player'||a.kind==='ped')
  const mode=a?.kind==='vehicle'?vehicleMode(a):undefined
  const routed=mode!==undefined && mode!=='wander'
  const cars=items.filter(a=>a.kind==='vehicle')
  const walking=person&&!a.vehicle
  const route=routed||walking?a.route:[]
  const index=at(route,time), wp=route[index], pose=wp??a
  const n=nextTime(route,time,scene.duration)
  const canAdd=route.length<48 && n!==null && !(walking&&a.animation&&n>=180000)
  function patch(data:Partial<Actor>,cursor=time){
    const updated={...a,...data}
    const end=updated.route.at(-1)?.t??0
    let duration=Math.max(scene.duration,end)
    if(walking && end>0 && updated.animation){
      // An arrival takes priority over an idle action. Leave time to see the action.
      if((updated.animation.startMs??0)<end)updated.animation={...updated.animation,startMs:end}
      if(end===duration)duration=Math.min(180000,end+3000)
    }
    change({...scene,duration,actors:items.map(item=>item===a?updated:item)},cursor)
  }
  const move=(data:Partial<Waypoint>)=>{
    if(!wp)patch(data,mode||route.length?0:time)
    else patch({route:route.map(p=>p===wp?{...wp,...data}:p)},data.t??wp.t)
  }
  function add(kind:Kind) {
    capture(({point})=>{
      const actor=createActor(kind,scene,point,t)
      change({...scene,actors:[...items,actor]})
      select(actor.id)
    })
  }
  function remove() {
    const next=withoutActor(scene,a.id)
    change(next)
    select(next.actors[0]?.id||'')
  }
  function waypoint(wait=false){
    if(!canAdd||n===null)return
    const p:Waypoint={...position(pose),t:n,heading:pose.heading,pitch:pose.pitch,roll:pose.roll,ease:'linear'}
    if(walking){
      p.gait=wp?.gait??'walk'
      if(wait)p.ease='hold'
      else{
        // A new leg should already move in preview, even before placing its endpoint.
        const available=(n-(wp?.t??0))/1000
        const meters=Math.max(.5,Math.min(8,(available-1.3)*pace[p.gait]))
        p.x-=Math.sin(p.heading)*meters
        p.y+=Math.cos(p.heading)*meters
      }
    }
    patch({route:[...route,p].sort((a,b)=>a.t-b.t)},n)
  }
  function seatUsed(vehicle:string,seat:number){
    return items.some(other=>other!==a && other.vehicle===vehicle && other.seat===seat)
  }
  const seats=Array.from({length:17},(_,i)=>i-1)
  return <>
    <div className="grid grid-cols-4 gap-1.5">
      {(Object.keys(icons) as Kind[]).map(kind=>{
        const Icon=icons[kind]
        return <button key={kind} className="key gap-1.5 px-0 text-[.86rem]"
          disabled={items.filter(item=>item.kind===kind).length>=limits[kind]} onClick={()=>add(kind)}>
          <Plus className="size-3 text-signal"/><Icon/>{kinds[kind]}
        </button>
      })}
    </div>
    {!a?<div className="py-10 text-center text-soft"><Box className="mx-auto mb-4 size-8"/>
      {t('Wähle oben ein Element aus und platziere es in der Szene.','Choose an element above to place it in the scene.')}</div>:<>
      <div className="flex items-center justify-between gap-2">
        <Select label={t('Element auswählen','Select element')} value={a.id} update={select}
          options={items.map((item,i)=>({label:(i+1)+' · '+(item.label||item.id)+' / '+kinds[item.kind],value:item.id}))}>
          <span className="truncate">{a.label||a.id} <span className="text-soft"> · {items.indexOf(a)+1}/{items.length}</span></span>
        </Select>
        <button className="key icon hover:text-red-300" title={t('Element entfernen','Remove element')} onClick={remove}><Trash2/></button>
      </div>
      <div className="groupbox">
        <div className={a.kind==='player'?'':'grid grid-cols-[2fr_3fr] gap-3'}>
          <Text label={t('Bezeichnung','Label')} value={a.label} max={64} update={label=>patch({label})}/>
          {a.kind!=='player' && <Text label={t('Modellname oder Hash','Model or hash')} value={a.model} update={model=>patch({model})}/>}
        </div>
        {mode && <VehicleSettings a={a} mode={mode} patch={patch} hasDriver={seatUsed(a.id,-1)}/>}
        {person && !!cars.length && <div className="grid grid-cols-2 gap-3">
          <Select label={t('Im Fahrzeug','In vehicle')} value={a.vehicle}
            update={vehicle=>patch(vehicle?{vehicle,seat:seats.find(s=>!seatUsed(vehicle,s))??-1,weapon:'',animation:undefined,route:[]}:{vehicle,seat:-1})}
            options={[{value:'',label:t('Zu Fuß','On foot')},...cars.map(c=>({value:c.id,label:c.label||c.id,disabled:seats.every(s=>seatUsed(c.id,s))}))]}/>
          <Select label={t('Sitz','Seat')} value={String(a.seat)} disabled={!a.vehicle} update={v=>patch({seat:+v})}
            options={seats.map(s=>({value:String(s),label:s<0?t('Fahrer','Driver'):s===0?t('Beifahrer','Passenger'):t('Sitz ','Seat ')+s,disabled:seatUsed(a.vehicle,s)}))}/>
        </div>}
      </div>
      {walking && !!cars.length && !!route.length && <p className="px-1 text-[.9rem] text-soft">
        {t('Beim Zuweisen eines Sitzes wird der Laufweg entfernt.','Assigning a seat removes this path.')}
      </p>}
      {(routed||walking) && <div className="groupbox">
        <div className="flex items-center justify-between gap-2">
          <Select label={t('Wegpunkt auswählen','Select waypoint')} value={String(index)} update={i=>seek(route[+i]?.t||0)}
            options={[{value:'-1',label:'Start · 0 s'},...route.map((p,j)=>({value:String(j),label:'#'+(j+1)+' · '+timecode(p.t)+(walking&&p.ease==='hold'?t(' · Warten',' · Wait'):'')}))]}>
            <span className="truncate">{wp?'#'+(index+1)+' · '+timecode(wp.t):'Start · 0 s'}</span>
          </Select>
          <button className="key ml-auto text-signal" disabled={!canAdd} onClick={()=>waypoint()}><Plus/>{t('Wegpunkt','Waypoint')}</button>
          {walking&&<button className="key" disabled={!canAdd} onClick={()=>waypoint(true)}><Timer/>{t('Warten','Wait')}</button>}
          <button className="key icon" disabled={!wp} title={t('Wegpunkt entfernen','Remove waypoint')} onClick={()=>patch({route:route.filter(p=>p!==wp)},route[index-1]?.t??0)}><Trash2/></button>
        </div>
        {walking?<WalkSettings point={wp} previous={route[index-1]??a} move={move}
          max={route[index+1]?.t?route[index+1].t-1:Math.min(scene.duration,a.animation?179999:180000)}/>
        :wp?<div className="grid grid-cols-2 gap-3">
          <Time label={t('Ankunft (s)','Arrival (s)')} value={wp.t} min={(route[index-1]?.t??0)+1}
            max={index+1<route.length?route[index+1].t-1:scene.duration} update={t=>move({t})}/>
          <Select label={t('Fahrt zum Punkt','Move to key')} value={wp.ease} options={easeLabels(t)} update={ease=>move({ease})}/>
        </div>:<p className="text-[.9rem] text-soft">{mode==='exact'
          ?t('Für Flugrouten die Höhe Z und Neigung je Wegpunkt setzen.','Set Z and pitch at each waypoint for flight paths.')
          :t('Start platzieren, Wegpunkt hinzufügen und das Ziel mit „Platzieren“ verschieben.',
            'Place the start, add a waypoint and use Place to move the destination.')}</p>}
        {(mode==='road'||mode==='direct') && wp && a.engine && wp.ease!=='hold' &&
          <DriveSettings point={wp} last={index===route.length-1} road={mode==='road'} move={move}/>}
      </div>}
      {!a.vehicle && !(walking&&wp?.ease==='hold') && <div className="groupbox">
        <div className="grid grid-cols-2 gap-3">
          <button className="key text-signal" onClick={()=>place(a,index)}><Crosshair/>{t('Platzieren','Place')}</button>
          <button className="key" onClick={()=>capture(({point})=>move({...position(point),heading:point.heading}))}><LocateFixed/>{t('Am Spieler','At player')}</button>
        </div>
        <XYZ value={pose} update={move}/>
        <div className={person?'':'grid grid-cols-3 gap-2'}>
          <Num label={t('Blickwinkel (°)','Heading (°)')} min={-360} max={360} step={1} value={degrees(pose.heading)}
            update={v=>move({heading:v*Math.PI/180})}/>
          {!person && <>
            <Num label={t('Neigung (°)','Pitch (°)')} min={-360} max={360} step={1} value={pose.pitch} update={pitch=>move({pitch})}/>
            <Num label={t('Rollen (°)','Roll (°)')} min={-360} max={360} step={1} value={pose.roll} update={roll=>move({roll})}/>
          </>}
        </div>
      </div>}
      {walking && <Actions a={a} patch={patch} time={time} duration={scene.duration}/>}
    </>}
  </>
}

// Planning estimates only. Actual movement is handled by the game's navigation task.
const pace={walk:1.4,run:3,sprint:5}
function WalkSettings({point,previous,max,move}:{
  point?:Waypoint;previous:Actor|Waypoint;max:number;move:(patch:Partial<Waypoint>)=>void
}){
  const t=useLang()
  if(!point)return <p className="text-[.9rem] text-soft">{t(
    'Start platzieren, dann einen Wegpunkt hinzufügen und das Ziel setzen. Mit „Warten“ beginnt die Bewegung später.',
    'Place the start, then add a waypoint and place the destination. Add a wait to start moving later.'
  )}</p>
  const start='t' in previous?previous.t:0
  const wait=point.ease==='hold'
  const gait=point.gait??'walk'
  const distance=Math.hypot(point.x-previous.x,point.y-previous.y,point.z-previous.z)
  // Allow the ped time to begin moving. A short step can take longer to initiate.
  const leadIn=distance===0?0:Math.min(1.3,Math.max(.7,1.7-.2*distance))
  const seconds=leadIn+distance/pace[gait]
  const tooFast=seconds>(point.t-start)/1000+.1
  return <>
    <div className="grid grid-cols-2 items-end gap-3">
      <Time label={wait?t('Warten bis (s)','Wait until (s)'):t('Ankunft (s)','Arrival (s)')} value={point.t}
        min={start+1} max={max} update={t=>move({t})}/>
      {wait?<p className="pb-2 text-sm text-soft">{timecode(point.t-start)} {t('Pause','pause')}</p>:
        <Select label={t('Gangart','Gait')} value={gait} options={{walk:t('Gehen','Walk'),run:t('Laufen','Run'),sprint:t('Sprinten','Sprint')}}
          update={gait=>move({gait})}/>}
    </div>
    {!wait&&<p className={'text-[.9rem] '+(tooFast?'text-amber-200':'text-soft')}>
      {distance.toFixed(1)} m · {t('geschätzt ','about ')}{seconds.toFixed(1)} s
      {tooFast&&t(' · Mehr Zeit einplanen oder Gangart wechseln.',' · Allow more time or choose a faster gait.')}
    </p>}
  </>
}

const styles=(t:Lang)=>({normal:'Normal',sport:t('Sportlich','Sport'),aggressive:t('Aggressiv','Aggressive')})

function VehicleSettings({a,mode,patch,hasDriver}:{
  a:Actor;mode:DriveMode;patch:(data:Partial<Actor>)=>void;hasDriver:boolean
}){
  const t=useLang()
  const road=mode==='road', wander=mode==='wander'
  const hints={
    road:a.ignoreSignals
      ?t('Die KI versucht, Kreuzungen ohne Ampelstopp zu passieren. Wegpunkte und geplante Stopps bleiben aktiv.',
        'The driver tries to cross intersections without waiting for lights. Waypoints and planned stops still apply.')
      :t('Die KI nutzt das Straßennetz. Spur und Ankunftszeit können abweichen.',
        'AI follows the road network. Lane and arrival time may vary.'),
    direct:t('Die KI steuert direkt auf den nächsten Punkt zu. Setze in Kurven zusätzliche Wegpunkte.',
      'AI heads straight for each point. Add extra waypoints around bends.'),
    exact:t('Die Position folgt exakt der Zeitleiste, auch bei Flügen. Hindernisse werden ignoriert.',
      'Position follows the timeline exactly, including on flight paths. Obstacles are ignored.'),
    wander:t('Die KI fährt ab Szenenbeginn frei im Verkehr. Gespeicherte Wegpunkte bleiben inaktiv.',
      'AI drives freely in traffic from the start of the scene. Saved waypoints stay inactive.')
  }
  return <>
    <div className="grid grid-cols-2 items-end gap-x-6 gap-y-1.5">
      <Select<DriveMode> label={t('Fahrmodus','Driving mode')} value={mode}
        options={{road:t('Straßen-KI','Road AI'),direct:t('Direkte KI','Direct AI'),
          exact:t('Exakte Route','Exact route'),wander:t('Freie Fahrt','Free drive')}}
        update={driveMode=>patch({driveMode,drive:driveMode==='exact'?false:undefined})}/>
      <Toggle label={t('Motor einschalten','Engine on')} value={a.engine} update={engine=>patch({engine})}/>
      {road && <>
        <Toggle label={t('Auf Straße setzen','Snap to road')} value={a.snapToRoad??true} update={snapToRoad=>patch({snapToRoad})}/>
        <Toggle label={t('Kurventempo senken','Slow for turns')} value={a.slowCorners??true} update={slowCorners=>patch({slowCorners})}/>
      </>}
      {(road||wander) && <>
        <Toggle label={t('Verkehr meiden','Avoid traffic')} value={a.avoidTraffic??true} update={avoidTraffic=>patch({avoidTraffic})}/>
        <Toggle label={t('Fußgänger meiden','Avoid pedestrians')} value={a.avoidPeds??true} update={avoidPeds=>patch({avoidPeds})}/>
      </>}
      {road && <div className="col-span-2 grid">
        <Toggle label={t('Ampeln ignorieren','Ignore traffic lights')} value={a.ignoreSignals===true}
          update={ignoreSignals=>patch({ignoreSignals})}/>
      </div>}
      {wander && <>
        <Num label={t('Zieltempo (km/h)','Target speed (km/h)')} min={1} max={500} step={1}
          value={a.wanderSpeedKmh??defaultWanderKmh} update={wanderSpeedKmh=>patch({wanderSpeedKmh})}/>
        <Select label={t('Fahrstil','Driving style')} value={a.wanderStyle??'normal'} options={styles(t)}
          update={wanderStyle=>patch({wanderStyle})}/>
      </>}
    </div>
    <p className="text-[.9rem] text-soft">{hints[mode]}{' '}
      {mode!=='exact' && (!a.engine
        ?<span className="text-amber-200">{t('Für die KI den Motor einschalten.','Switch the engine on to use AI.')}</span>
        :<>
          {t('Die KI fährt in der Vorschau mit Straßenfahrzeugen.','Preview to see AI driving on road vehicles.')}
          {!hasDriver && t(' Ein unsichtbarer Fahrer übernimmt.',' An invisible driver takes the wheel.')}
        </>)}
    </p>
  </>
}

function DriveSettings({point,last,road,move}:{point:Waypoint;last:boolean;road:boolean;move:(patch:Partial<Waypoint>)=>void}){
  const t=useLang(), mode=point.speedMode??'auto'
  const stop=point.stop===undefined?'auto':point.stop?'stop':'pass'
  return <>
    <div className={mode==='manual'?'grid grid-cols-2 gap-3':'grid grid-cols-3 gap-2'}>
      <Select label={t('Tempo','Speed')} value={mode}
        options={{auto:t('Automatisch','Automatic'),manual:t('Manuell','Manual'),full:t('Vollgas','Full throttle')}}
        update={speedMode=>move({speedMode})}/>
      {mode==='manual' && <Num label={t('Zieltempo (km/h)','Target speed (km/h)')} min={1} max={500} step={1}
        value={point.speedKmh??defaultSpeedKmh} update={speedKmh=>move({speedKmh})}/>}
      <Select label={t('Fahrstil','Driving style')} value={point.drivingStyle??'normal'}
        options={styles(t)}
        update={drivingStyle=>move({drivingStyle})}/>
      <Select label={t('Am Ziel','On arrival')} value={stop}
        options={{auto:last?t('Auto · Stopp','Auto · Stop'):t('Auto · Weiter','Auto · Pass'),stop:t('Anhalten','Stop'),pass:t('Durchfahren','Pass through')}}
        update={v=>move({stop:v==='auto'?undefined:v==='stop'})}/>
    </div>
    <p className="text-[.9rem] text-soft">
      {mode==='auto'?t('Das Tempo ergibt sich aus Strecke und Ankunftszeit.','Speed depends on distance and arrival time.')
        :mode==='manual'?t('Auf freien Geraden beschleunigt der Wagen bis zum Zieltempo. Es gilt für die Fahrt zu diesem Punkt.','On clear straights the vehicle accelerates towards the target speed for this leg.')
        :t('Auf freien Geraden beschleunigt der Wagen bis zum Höchsttempo. Plane Platz zum Bremsen ein.','On clear straights the vehicle accelerates towards its top speed. Allow room for braking.')}
      {road && last && stop==='pass' && t(' Nach dem letzten Wegpunkt fährt die KI frei im Verkehr weiter.',
        ' After the last waypoint, AI continues driving freely in traffic.')}
    </p>
  </>
}

function Actions({a,patch,time,duration}:{a:Actor;patch:(p:Partial<Actor>)=>void;time:number;duration:number}){
  const t=useLang(), action=a.animation
  const update=(animation?:Animation)=>patch({animation})
  const clip=action && 'clip' in action ? action : undefined
  const arrival=a.route.at(-1)?.t??0
  const startMs=action ? action.startMs??0 : Math.max(arrival,time<duration?time:0)
  return <div className="groupbox">
    <Select label={t('Aktion','Action')} value={clip?'clip':action?'scenario':'none'} disabled={arrival>=180000}
      options={{none:t('Keine','None'),scenario:t('Szenario','Scenario'),clip:'Animation'}}
      update={kind=>update(kind==='clip'?{startMs,dict:'',clip:'',flags:1,duration:-1,blendIn:8,blendOut:-8}
        :kind==='scenario'?{startMs,scenario:'stand_cellphone_camera'}:undefined)}/>
    {arrival>0&&<p className="text-[.9rem] text-soft">{arrival>=180000?
      t('Für eine Aktion muss der Laufweg vor 180 s enden.','End the path before 180 s to add an action.'):
      t('Die Aktion beginnt frühestens am letzten Wegpunkt.','The action can start at or after the last waypoint.')}</p>}
    {action && <div className="grid grid-cols-2 items-end gap-3">
      <Time label={t('Startzeit (s)','Start time (s)')} value={startMs} min={arrival} max={duration-1}
        update={startMs=>update({...action,startMs})}/>
      <button className="key text-signal" disabled={time>=duration||time<arrival}
        title={t('Abspielposition als Startzeit setzen','Set start time to playhead')}
        onClick={()=>update({...action,startMs:time})}>
        <Timer/>{t('Zeit übernehmen','Use playhead')}
      </button>
    </div>}
    {clip && <>
      <div className="grid grid-cols-2 gap-3">
        <Text label="Animation Dictionary" value={clip.dict} max={128} update={dict=>update({...clip,dict})}/>
        <Text label="Clip" value={clip.clip} max={128} update={name=>update({...clip,clip:name})}/>
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Num label="Flags" value={clip.flags} min={0} max={2147483647} step={1} update={v=>update({...clip,flags:Math.round(v)})}/>
        <Num label={t('Dauer (ms)','Time (ms)')} value={clip.duration} min={-1} max={180000} step={1}
          update={v=>update({...clip,duration:Math.round(v)})}/>
        <Num label="Blend in" value={clip.blendIn} min={-1000} max={1000} update={blendIn=>update({...clip,blendIn})}/>
        <Num label="Blend out" value={clip.blendOut} min={-1000} max={1000} update={blendOut=>update({...clip,blendOut})}/>
      </div>
    </>}
    {action && 'scenario' in action && <Text label={t('Szenario','Scenario')} value={action.scenario} update={scenario=>update({...action,scenario})} max={128}/>}
    <Text label={t('Waffenmodell · nur für die Darstellung','Weapon model · cosmetic only')}
      value={a.weapon} placeholder="w_me_baseballbat_01" update={weapon=>patch({weapon})}/>
  </div>
}
