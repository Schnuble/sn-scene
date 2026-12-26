import { Crosshair, LocateFixed, Orbit as OrbitIcon, Plus, Trash2 } from 'lucide-react'
import { Num, Select, Time, useLang, XYZ } from './fields'
import { at, easeLabels, nextTime, origin, position, shot, timecode, type Camera, type Capture, type Scene, type View } from './scene'

export function CameraTrack({scene,time,change,seek,fly,capture}:{
  scene:Scene;time:number;change:(scene:Scene,time:number)=>void;seek:(time:number)=>void
  fly:(c?:View)=>void;capture:(cb:(data:Capture)=>void)=>void
}){
  const t=useLang(), points=scene.cameras, i=Math.max(0,at(points,time)), c=points[i]
  const n=nextTime(points,time,scene.duration)
  const actors=scene.actors.map(a=>({value:a.id,label:a.label||a.id}))
  function aim(){
    const pitch=c.pitch*Math.PI/180, yaw=c.yaw*Math.PI/180
    return {x:c.x-5*Math.sin(yaw)*Math.cos(pitch),y:c.y+5*Math.cos(yaw)*Math.cos(pitch),z:c.z+5*Math.sin(pitch)}
  }
  const orbit=c.mode==='orbit'?c.orbit:undefined
  function patch(data:Partial<Camera>){
    change({...scene,cameras:points.map(p=>p===c?{...c,...data}:p)},data.t??(orbit?time:c.t))
  }
  function setMode(mode:Camera['mode']){
    if(mode===c.mode)return
    if(mode!=='orbit'){
      patch({mode,orbit:undefined,actor:mode==='fixed'?'':c.actor||c.target||actors[0].value})
      return
    }
    // Keep an existing aim. For a free camera start on its current sight line.
    const target=c.target||(c.look==='rotation'?c.actor:'')
    const point=c.look!=='rotation'?c.point:target?{...origin,z:.7}:aim()
    const dx=c.x-point.x,dy=point.y-c.y
    const radius=Math.min(1000,Math.max(.25,Math.hypot(dx,dy)))
    patch({mode,actor:'',target,point,look:target?'actor':'point',ease:'hold',
      orbit:{speed:30,radius:target?5:radius,height:target?1:Math.max(-500,Math.min(500,c.z-point.z)),
        angle:target?c.yaw:Math.atan2(dx,dy)*180/Math.PI}})
  }
  function pivot(target:string){
    if(target){
      const person=scene.actors.find(a=>a.id===target)
      const z=person?.kind==='ped'||person?.kind==='player'?1.1:.5
      patch({look:'actor',target,point:{...origin,z}})
    }else{
      capture(({point})=>patch({look:'point',target:'',point:position(point)}))
    }
  }
  function add(){
    if(n===null)return
    capture(({camera})=>change({...scene,duration:Math.max(scene.duration,n),cameras:[...points,shot(camera,n)].sort((a,b)=>a.t-b.t)},n))
  }
  function remove(){
    const remaining=points.filter(p=>p!==c)
    remaining[0]={...remaining[0],t:0}
    change({...scene,cameras:remaining},remaining[Math.max(0,i-1)].t)
  }
  return <>
    <div className="flex items-center justify-between gap-2">
      <Select label={t('Kamerapunkt','Camera key')} value={String(i)} update={j=>seek(points[+j].t)}
        options={points.map((p,j)=>({label:'#'+(j+1)+' · '+timecode(p.t),value:String(j)}))}>
        <span className="truncate">{t('Kamera','Camera')} {i+1} <span className="text-soft">/ {points.length}</span></span>
      </Select>
      <button className="key ml-auto text-signal" onClick={add} disabled={points.length>=48 || n===null}
        title={t('Aktuelle Sicht als neuen Punkt einfügen','Insert current view as a new point')}><Plus/>{t('Punkt','Key')}</button>
      <button className="key icon hover:text-red-300" disabled={points.length===1} title={t('Punkt entfernen','Remove key')} onClick={remove}><Trash2/></button>
    </div>
    <div className="groupbox">
      <div className="grid grid-cols-3 gap-3">
        <Time label={t('Zeit (s)','Time (s)')} value={c.t} min={i?points[i-1].t+1:0}
          max={i?(points[i+1]?.t-1||scene.duration):0} update={t=>patch({t})}/>
        <Select label={t('Übergang','Transition')} value={c.ease} update={ease=>patch({ease})} options={easeLabels(t)}/>
        <Num label="FOV (°)" value={c.fov} min={10} max={110} step={1} update={fov=>patch({fov})}/>
      </div>
      <div className="flex items-center gap-3 text-[.92rem]">
        <span>{t('Kamerawackeln','Camera shake')}</span>
        <input aria-label={t('Kamerawackeln','Camera shake')} type="range" className="h-1 w-0 flex-1 cursor-pointer accent-signal" min={0} step={1} max={100}
          value={Math.round(c.shake*100)} onChange={e=>patch({shake:+e.target.value/100})}/>
        <span className="w-10 text-right text-signal">{Math.round(c.shake*100)} %</span>
      </div>
    </div>
    <div className="groupbox">
      <div className="grid grid-cols-2 gap-3">
        <Select label={t('Position','Position')} value={c.mode} update={setMode}
          options={[{value:'fixed',label:t('Fest','Fixed')},{value:'attach',label:t('Anheften','Attach'),disabled:!actors.length},
            {value:'follow',label:t('Verfolgen','Follow'),disabled:!actors.length},{value:'orbit',label:'Orbit'}]}/>
        {orbit?<Select label={t('Mittelpunkt','Center')} value={c.target} update={pivot}
          options={[{value:'',label:t('Fester Punkt','World point')},...actors]}/>
          :c.mode==='fixed' ? <button className="key self-end text-signal" onClick={()=>fly(c)}><Crosshair/>{t('Ausrichten','Frame shot')}</button>
          :<Select label={t('Befestigt an','Attached to')} value={c.actor} options={actors} update={actor=>patch({actor})}/>}
      </div>
      {orbit?<div className="grid grid-cols-2 gap-3">
        <Num label="Radius (m)" value={orbit.radius} min={.25} max={1000} step={.25} update={radius=>patch({orbit:{...orbit,radius}})}/>
        <Num label={t('Höhe über Ziel (m)','Height above target (m)')} value={orbit.height} min={-500} max={500} step={.1} update={height=>patch({orbit:{...orbit,height}})}/>
        <Num label={t('Geschwindigkeit (°/s)','Speed (°/s)')} value={orbit.speed} min={-360} max={360} step={1} update={speed=>patch({orbit:{...orbit,speed}})}/>
        <Num label={t('Startwinkel (°)','Start angle (°)')} value={orbit.angle} min={-360} max={360} step={5} update={angle=>patch({orbit:{...orbit,angle}})}/>
      </div>:c.mode==='fixed'?<XYZ value={c} update={patch}/>:<>
        <p className="text-[.88rem] text-soft">{t('Versatz nach rechts, vorne und oben (m)','Offset to right, front and up (m)')}</p>
        <XYZ limit={1000} value={c.offset} update={offset=>patch({offset})}/>
      </>}
      {orbit?<p className="flex items-center gap-2 text-sm text-soft">
        <OrbitIcon className="shrink-0 text-signal"/>
        {orbit.speed?t('Eine Runde in ','One revolution in ')+Number((360/Math.abs(orbit.speed)).toFixed(2))+' s. ':''}
        {t('Negatives Tempo kehrt die Richtung um.','Negative speed reverses the direction.')}
      </p>:!actors.length && <p className="text-[.87rem] text-soft">{t('Erst ein Element hinzufügen, um die Kamera daran zu befestigen.','Add an element to attach or follow it.')}</p>}
    </div>
    <div className="groupbox">
      {orbit?<div className="flex items-center justify-between gap-2">
        <h3 className="micro">{t('Orbitzentrum','Orbit center')}</h3>
        <button className="key" onClick={()=>pivot('')}><LocateFixed/>{t('Am Spieler','At player')}</button>
      </div>:<div className="grid grid-cols-2 gap-3">
        <Select label={t('Blickrichtung','Aim')} value={c.look}
          update={look=>patch({look,target:look==='actor'?actors[0].value:'',point:look==='actor'?{...origin,z:.7}:look==='point'?aim():c.point})}
          options={[{value:'rotation',label:t('Winkel','Angles')},{value:'point',label:t('Fester Punkt','World point')},
            {value:'actor',label:t('Element','Element'),disabled:!actors.length}]}/>
        {c.look==='actor'?<Select label={t('Ziel','Target')} value={c.target} options={actors} update={target=>patch({target})}/>
          : c.look==='point'?<button className="key self-end" onClick={()=>capture(({point})=>patch({point:position(point)}))}><LocateFixed/>{t('Am Spieler','At player')}</button>
          : <button className="key self-end" onClick={()=>capture(({camera})=>patch({...camera,mode:'fixed',actor:''}))}><LocateFixed/>{t('Sicht übernehmen','Use view')}</button>}
      </div>}
      {c.look==='rotation'?<div className="grid grid-cols-3 gap-2">
        <Num label={t('Neigung (°)','Pitch (°)')} value={c.pitch} min={-89} max={89} step={1} update={pitch=>patch({pitch})}/>
        <Num label={t('Drehung (°)','Yaw (°)')} value={c.yaw} min={-360} max={360} step={1} update={yaw=>patch({yaw})}/>
        <Num label={t('Rollen (°)','Roll (°)')} value={c.roll} min={-360} max={360} step={1} update={roll=>patch({roll})}/>
      </div>:<>
        <span className="text-[.88rem] text-soft">{c.look==='actor'?t('Zielversatz am Element (m)','Local target offset (m)'):t('Weltkoordinaten (m)','World coordinates (m)')}</span>
        <XYZ limit={c.look==='actor'?1000:100000} value={c.point} update={point=>patch({point})}/>
      </>}
    </div>
  </>
}
