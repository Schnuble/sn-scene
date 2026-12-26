import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { empty, invalid, normalize, payload, validModifier, type Timecycle } from '../src/scene'

const capture={point:{x:4,y:5,z:2,heading:1},camera:{x:10,y:15,z:20,pitch:-11,yaw:110,roll:0,fov:55}}
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
async function choose(page:Page,name:string,option:string){
  await button(page,name).click()
  await page.getByRole('option',{name:option,exact:true}).click()
}
async function setNumber(page:Page,label:string,value:string){
  const field=page.getByLabel(label,{exact:true})
  await field.fill(value)
  await field.press('Enter')
}
async function editor(page:Page,locale='de'){
  const errors:string[]=[]
  const calls:Record<string,any[]>={}
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('https://cfx-nui-sn-scene/**',route=>route.fulfill({
    path:resolve('../web',new URL(route.request().url()).pathname.slice(1)),
  }))
  await page.route('https://sn-scene/**',async route=>{
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'Content-Type','access-control-allow-methods':'POST, OPTIONS'}
    if(route.request().method()==='OPTIONS')return route.fulfill({headers,status:200})
    const verb=new URL(route.request().url()).pathname.slice(1)
    calls[verb]??=[]
    calls[verb].push(route.request().postDataJSON())
    const scene=calls.save?.at(-1)?.scene
    const scenes=scene?[{...scene,revision:'r1'}]:{}
    await route.fulfill({headers,json:{ok:true,...capture,scenes,revision:'r1',scene}})
  })
  await page.goto('https://cfx-nui-sn-scene/index.html')
  await expect.poll(()=>calls.ready?.length).toBe(1)
  await page.evaluate(data=>window.postMessage({action:'open',data},'*'),{...capture,locale,scenes:{},canDelete:true,tracks:[]})
  await button(page,'Look').click()
  return {calls,errors}
}

test('Timecycle accepts a name, signed or unsigned 32-bit hash and Off, rejecting invalid keys',()=>{
  const scene=empty(capture,[],de=>de)
  const point={t:0,modifier:'ARCADE_TL_1',strength:1,blendMs:0}
  const timecycle:Timecycle={enabled:true,keys:[point],fadeOutMs:180000}
  expect(invalid({...scene,timecycle})).toBeUndefined()
  for(const name of ['','PhotoMode_BloomMax','0x8074D52B','0X1','-2147483648','4294967295']){
    expect(validModifier(name),name).toBe(true)
  }
  for(const name of ['0','0x0','0x','-2147483649','4294967296','0xBADHASH','0x100000000','a/b','a'.repeat(81)]){
    expect(validModifier(name),name).toBe(false)
  }
  for(const keys of [[point,point],[{...point,t:scene.duration}],[{...point,strength:1.1}],[{...point,blendMs:-1}],
    Array.from({length:49},(_,t)=>({...point,t}))]){
    expect(invalid({...scene,timecycle:{...timecycle,keys}})).toBe('invalid_timecycle')
  }
  const blank={...scene,timecycle:{...timecycle,keys:[]}}
  expect(payload(blank)).not.toHaveProperty('timecycle')
  expect(normalize(blank)).not.toHaveProperty('timecycle')
})

test('Native Effekte lassen sich mit Wetter, Vorschau, Freecam und Endblende speichern und laden',async({page},info)=>{
  await page.setViewportSize({width:1280,height:720})
  const {calls,errors}=await editor(page)
  const toggle=page.getByRole('switch',{name:'Native Effekte'})
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(page.getByLabel('Name oder Hash')).toHaveValue('ARCADE_TL_1')
  await setNumber(page,'Übergang (s)','1.2')
  await setNumber(page,'Endblende (s)','0.8')
  await button(page,'Effektpunkt').click()
  await choose(page,'Vorlage','Nachtsicht')
  await expect(page.getByLabel('Name oder Hash')).toHaveValue('POSTFX_NightVision')
  await page.getByLabel('Stärke',{exact:true}).press('ArrowLeft')
  await setNumber(page,'Start (s)','4')
  await setNumber(page,'Übergang (s)','1.5')
  await button(page,'Wetterpunkt').click()
  await expect(page.getByTitle(/Wetter · Timecycle · POSTFX_NightVision/)).toHaveCount(1)
  await button(page,'Effektpunkt').click()
  await choose(page,'Vorlage','Aus')
  await setNumber(page,'Übergang (s)','0.75')
  const expected={enabled:true,fadeOutMs:800,keys:[
    {t:0,modifier:'ARCADE_TL_1',strength:1,blendMs:1200},
    {t:4000,modifier:'POSTFX_NightVision',strength:.99,blendMs:1500},
    {t:7000,modifier:'',strength:.99,blendMs:750},
  ]}
  await expect.poll(()=>calls.stage?.at(-1)).toMatchObject({t:7000,scene:{timecycle:expected}})
  await page.getByTitle('Voriger Punkt').click()
  await expect(page.getByLabel('Start (s)')).toHaveValue('4')
  await expect(page.getByTitle(/Wetter · Timecycle · POSTFX_NightVision/)).toHaveAttribute('aria-pressed','true')
  await page.addStyleTag({content:'body::before {content:"";position:fixed;inset:0;background:linear-gradient(120deg,#1b2d37,#40414b 55%,#73554c)}'})
  await toggle.evaluate(el=>el.parentElement!.parentElement!.scrollIntoView({block:'center'}))
  await page.screenshot({path:info.outputPath('timecycle.png'),animations:'disabled'})
  await expect(page.locator('canvas')).toHaveCount(0)
  await button(page,'Freecam').click()
  await expect.poll(()=>calls.fly?.[0]).toMatchObject({timecycle:expected,duration:10000,t:4000})
  await page.evaluate(data=>window.postMessage({action:'resume',data},'*'),capture)
  await toggle.click()
  await expect.poll(()=>calls.stage?.at(-1)?.scene.timecycle).toEqual({...expected,enabled:false})
  await toggle.click()
  await button(page,'Speichern').click()
  await expect.poll(()=>calls.save?.[0]?.scene.timecycle).toEqual(expected)
  await button(page,'Neu').click()
  await button(page,'Szene öffnen').click()
  await page.getByRole('option',{name:/scene_1/}).click()
  await button(page,'Look').click()
  await choose(page,'Effektpunkt wählen','4.00 s · Nachtsicht')
  await page.getByTitle('Ab hier abspielen').click()
  await expect.poll(()=>calls.preview?.[0]).toMatchObject({t:4000,scene:{timecycle:expected}})
  expect(errors).toEqual([])
})

test('Custom timecycle edits are bounded, reversible and removable in a small window',async({page})=>{
  await page.setViewportSize({width:960,height:540})
  const {calls,errors}=await editor(page,'en')
  await page.getByRole('switch',{name:'Native effects'}).click()
  const field=page.getByLabel('Name or hash')
  await field.fill('0xFFFFFFFFFF')
  await button(page,'Save').click()
  await expect(page.getByRole('alert')).toContainText('32-bit')
  expect(calls.save).toBeUndefined()
  await field.fill(' 0x8074D52B ')
  await field.press('Enter')
  await setNumber(page,'Start (s)','12')
  await expect(page.getByLabel('Start (s)')).toHaveValue('9.999')
  await expect(button(page,'Effect key')).toBeDisabled()
  await setNumber(page,'Start (s)','6')
  await button(page,'Scene').click()
  await setNumber(page,'Duration (s)','1')
  await expect(page.getByLabel('Duration (s)')).toHaveValue('6.001')
  await button(page,'Look').click()
  await button(page,'Start · 0 s').click()
  await expect(button(page,'Remove effect key')).toBeDisabled()
  await button(page,'Effect key').click()
  await expect(page.getByLabel('Start (s)')).toHaveValue('0')
  await field.fill('-2147483648')
  await field.press('Enter')
  await button(page,'Save').click()
  await expect.poll(()=>calls.save?.[0]?.scene.timecycle.keys.map((k:any)=>k.modifier)).toEqual(['-2147483648','0x8074D52B'])
  await button(page,'Remove effect key').click()
  await page.getByTitle('Next key').click()
  await button(page,'Remove effect key').click()
  await button(page,'Save').click()
  await expect.poll(()=>calls.save?.length).toBe(2)
  expect(calls.save[1].scene).not.toHaveProperty('timecycle')
  expect(errors).toEqual([])
})

test('Uhrzeit und Wetter erhalten unabhängige Übergänge und gemeinsame Zielzeiten',async({page},info)=>{
  const {calls,errors}=await editor(page)
  await choose(page,'Tageszeit','Feste Uhrzeit')
  await setNumber(page,'Stunde','23')
  await setNumber(page,'Minute','45')
  await choose(page,'Wetter','Sonnig')
  await button(page,'Uhrzeitpunkt').click()
  await setNumber(page,'Uhrzeit-Ziel (s)','5')
  await setNumber(page,'Zielstunde','0')
  await setNumber(page,'Zielminute','15')
  await choose(page,'Übergang · Uhrzeitpunkt','Sanft')
  await choose(page,'Zeitrichtung','Kürzester Weg')
  await button(page,'Wetterpunkt').click()
  await expect(page.getByLabel('Wetter-Ziel (s)')).toHaveValue('5')
  await choose(page,'Zielwetter','Gewitter')
  const expected={
    time:{hour:23,minute:45},weather:'am_sunny',
    timeKeys:[{t:5000,hour:0,minute:15,ease:'smooth',direction:'shortest'}],
    weatherKeys:[{t:5000,weather:'am_thunder_storm',ease:'linear'}],
  }
  await expect.poll(()=>calls.stage?.at(-1)).toMatchObject({t:5000,scene:expected})
  await page.addStyleTag({content:'body::before {content:"";position:fixed;inset:0;background:linear-gradient(120deg,#1b2d37,#40414b 55%,#73554c)}'})
  await page.locator('section').filter({hasText:'Umgebung'}).evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:info.outputPath('environment.png')})
  await button(page,'Freecam').click()
  await expect.poll(()=>calls.fly?.at(-1)).toMatchObject({...expected,t:5000,duration:10000})
  await page.evaluate(data=>window.postMessage({action:'resume',data},'*'),capture)
  await button(page,'Speichern').click()
  await expect.poll(()=>calls.save?.[0]?.scene).toMatchObject(expected)
  await button(page,'Vorschau').click()
  await expect.poll(()=>calls.preview?.[0]?.scene).toMatchObject(expected)
  expect(errors).toEqual([])
})

test('Environment keys use the playhead, can be inserted, bounded, selected and removed',async({page})=>{
  await page.setViewportSize({width:1280,height:720})
  const {calls,errors}=await editor(page,'en')
  await page.getByLabel('Playhead',{exact:true}).press('End')
  await button(page,'Weather key').click()
  await expect(page.getByLabel('Weather target (s)')).toHaveValue('10')
  await expect(button(page,'Weather key')).toBeDisabled()
  await button(page,'Start · 0 s').click()
  await button(page,'Weather key').click()
  await expect(page.getByLabel('Weather target (s)')).toHaveValue('5')
  await choose(page,'Target weather','Fog')
  await choose(page,'Transition · Weather key','Hold & cut')
  await setNumber(page,'Weather target (s)','11')
  await expect(page.getByLabel('Weather target (s)')).toHaveValue('9.999')
  await setNumber(page,'Weather target (s)','2')
  await button(page,'Time key').click()
  await choose(page,'Time direction','Backward')
  await expect.poll(()=>calls.stage?.at(-1)?.scene).toMatchObject({
    weather:'am_clear',time:{hour:12,minute:0},
    timeKeys:[{t:2000,hour:18,minute:0,ease:'linear',direction:'backward'}],
    weatherKeys:[{t:2000,weather:'am_fog',ease:'hold'},{t:10000,weather:'am_rain',ease:'linear'}],
  })
  await choose(page,'Weather target','10.00 s · Rain')
  await expect(page.getByLabel('Playhead',{exact:true})).toHaveValue('10000')
  await button(page,'Remove weather key').click()
  await expect(page.getByLabel('Playhead',{exact:true})).toHaveValue('2000')
  await choose(page,'Time of day','World time')
  await expect(button(page,'Time target')).toHaveCount(0)
  await button(page,'Remove weather key').click()
  await button(page,'Save').click()
  await expect.poll(()=>calls.save?.[0]?.scene).toMatchObject({weather:'am_clear'})
  for(const field of ['weatherKeys','timeKeys','time'])expect(calls.save[0].scene[field]).toBeUndefined()
  expect(errors).toEqual([])
})
