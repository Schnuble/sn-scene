import { createDebug } from '../vendor/sn-debug/console.mjs'
const SN = { Debug: createDebug(globalThis, 'sn-scene') }
import { type MusicCue } from './scene'
import { playTrack } from '../vendor/sn-audio/track'

export function soundtrack(music:MusicCue,file:string|undefined,clock:()=>number){
  function report(code:string,reason=''){
    const info=[file||music.track,reason].filter(Boolean).join(' · ')
    SN.Debug.Warn(code,info)
    window.dispatchEvent(new CustomEvent('scene-music-error',{detail:{code,info}}))
  }
  if(typeof file!=='string'||file.length>128||file.includes('..')||!/^[a-zA-Z0-9_][a-zA-Z0-9 _.-]*\.(mp3|wav|ogg)$/.test(file)){
    report('music_catalog')
    return
  }
  const path=new URL('../music/'+encodeURIComponent(file),document.baseURI)
  return playTrack(file,path,music,clock,report)
}
