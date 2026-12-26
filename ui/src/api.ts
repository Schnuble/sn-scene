import type {Capture, Scene, Summary} from './scene'

type Routes = {
  ready: object
  close: object
  capture: Capture
  list: {scenes:Summary[]}
  load: {scene:Scene;revision:string}
  save: {scenes:Summary[];revision:string}
  delete: {scenes:Summary[]}
  stage: object
  fly: object
  place: object
  preview: object
}

export async function post<K extends keyof Routes>(route:K,body:object={}):Promise<Routes[K]> {
  const resource=(window as Window & {GetParentResourceName?:()=>string}).GetParentResourceName?.()||'sn-scene'
  const response=await fetch('https://'+resource+'/'+route,{
    method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(route==='ready'?1200:12000),
  }).catch(()=>{throw Error('timeout')})
  const value=await response.json()
  if(value?.ok!==true)throw Error(value?.error || 'invalid')
  return value
}
