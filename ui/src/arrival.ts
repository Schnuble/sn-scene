import template from '../../templates/ankunft.json'
import { nextId, normalize, type Lang, type Scene, type StoredScene } from './scene'

const english:Record<string,string> = {
  arrival:'New arrival', driver:'Driver', crew:'Ground crew', photo:'Traveller · Photo',
  welcome:'Welcome · Cheer', cart:'Luggage trolley', case_a:'Suitcase 1', case_b:'Suitcase 2',
  cone_1:'Cone 1', cone_2:'Cone 2', cone_3:'Cone 3',
}

// Each edit starts from the original world coordinates, even after a previous save.
export function arrival(used:{id:string}[],t:Lang):Scene {
  const scene=normalize(structuredClone(template) as StoredScene)
  scene.id=nextId(used,'ankunft_')
  scene.name=t(scene.name,'Arrival in Vice City')
  for(const cue of scene.titles??[]){
    cue.title=t(cue.title,'Welcome to [Vice City](#86DBC1)')
    cue.subtitle=t(cue.subtitle,'Your story starts here.')
  }
  for(const a of scene.actors) a.label=t(a.label,english[a.id]??a.label)
  return scene
}
