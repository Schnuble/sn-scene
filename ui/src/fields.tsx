import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import type { Lang, Vec } from './scene'

export const Language=createContext<Lang>((de)=>de)
export const useLang=()=>useContext(Language)

export function Text({label,value,update,max=80,disabled,placeholder}:{
  label:string;value:string;update:(s:string)=>void;max?:number;disabled?:boolean;placeholder?:string
}) {
  return <label className="block min-w-0">
    <span className="mb-1.5 block text-[.89rem] text-soft">{label}</span>
    <input className="field" disabled={disabled} value={value} maxLength={max} autoComplete="off" spellCheck={false}
      placeholder={placeholder} onChange={e=>update(e.target.value)}/>
  </label>
}

export function Num({label,value,update,min=-100000,max=100000,step=.01,disabled=false}:{
  label:string;value:number;update:(n:number)=>void;min?:number;max?:number;step?:number;disabled?:boolean
}) {
  const pretty=String(+value.toFixed(3))
  const [draft,setDraft]=useState<string>()
  function commit(value:string){
    const val=Number(value)
    if(value.trim() && Number.isFinite(val)) update(Math.min(max,Math.max(min,val)))
    setDraft(undefined)
  }
  return <label className="block min-w-0">
    <span className="mb-1.5 block truncate text-[.89rem] text-soft" title={label}>{label}</span>
    <input type="number" step={step} min={min} max={max} className="field px-2" value={draft??pretty}
      disabled={disabled} onChange={e=>setDraft(e.target.value)}
      onFocus={e=>e.currentTarget.select()} onBlur={()=>{if(draft!==undefined)commit(draft)}}
      onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
        if(e.key==='Escape'){e.stopPropagation();setDraft(undefined)}}}/>
  </label>
}

export function XYZ({value,update,limit=100000}:{value:Vec;limit?:number;update:(v:Vec)=>void}){
  return <div className="grid grid-cols-3 gap-2">
    {(['x','y','z'] as const).map(key=><Num label={key.toUpperCase()} key={key} value={value[key]} min={-limit} max={limit}
      update={n=>update({x:value.x,y:value.y,z:value.z,[key]:n})}/>)}
  </div>
}

export function Slider({label,value,update,min=0,max=100}:{
  label:string;value:number;update:(value:number)=>void;min?:number;max?:number
}) {
  return <label className="grid grid-cols-[9rem_1fr_3.4rem] items-center gap-2 text-[.9rem]">
    {label}
    <input type="range" className="h-6 w-full cursor-pointer accent-signal" aria-label={label}
      min={min} max={max} step={1} value={value} onChange={e=>update(e.currentTarget.valueAsNumber)}/>
    <span className="text-right text-soft">{value}%</span>
  </label>
}

export function Toggle({label,value,update}:{label:string;value:boolean;update:(v:boolean)=>void}){
  return <button role="switch" aria-checked={value} onClick={()=>update(!value)}
    className="flex items-center justify-between gap-3 rounded-sm py-1 text-[.96rem] font-semibold">
    {label}<span className={`flex h-5 w-9 items-center rounded-full p-0.5 ${value?'justify-end bg-signal':'bg-white/20'}`}>
      <span className={`size-4 rounded-full ${value?'bg-black':'bg-white'}`}/>
    </span>
  </button>
}

type Option = {value:string;label:string;disabled?:boolean}
export function Select<T extends string>({label,value,options,update,disabled,children}: {
  label:string;value:T;options:Record<T,string>|Option[];update:(key:T)=>void;disabled?:boolean;children?:ReactNode
}){
  const anchor=useRef<HTMLButtonElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const [open,setOpen]=useState(false)
  const choices:Option[]=Array.isArray(options)?options:Object.entries(options as Record<string,string>).map(([value,label])=>({value,label}))
  function hide(){
    setOpen(false)
    anchor.current?.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    if(!open || !list.current || !anchor.current)return
    const box=list.current, rect=anchor.current.getBoundingClientRect()
    const width=Math.min(Math.max(rect.width,158),innerWidth-24)
    const below=innerHeight-rect.bottom
    box.style.width=width+'px'
    box.style.left=Math.max(12,Math.min(innerWidth-width-12,rect.left))+'px'
    box.style.maxHeight=Math.min(272,Math.max(rect.top,below)-16)+'px'
    if(below<Math.min(box.scrollHeight,272)+12&&rect.top>below)box.style.bottom=innerHeight-rect.top+5+'px'
    else box.style.top=rect.bottom+5+'px'
    const selected=box.querySelector<HTMLElement>('[aria-selected=true]:enabled') || box.querySelector<HTMLElement>('button:enabled')
    ;(selected || box).focus()
    function outside(e:Event) {
      if(e.target instanceof Node && !box.contains(e.target) && !anchor.current?.contains(e.target))setOpen(false)
    }
    // A scroll queued just before opening can arrive after the portal mounts.
    // Close only when the trigger has actually moved away from the menu.
    function moved() {
      const current=anchor.current?.getBoundingClientRect()
      if(!current || current.top!==rect.top || current.left!==rect.left)setOpen(false)
    }
    const dismiss=()=>setOpen(false)
    window.addEventListener('pointerdown',outside,true)
    window.addEventListener('resize',dismiss)
    window.addEventListener('scroll',moved,true)
    return ()=>{
      window.removeEventListener('pointerdown',outside,true)
      window.removeEventListener('resize',dismiss)
      window.removeEventListener('scroll',moved,true)
    }
  },[open])
  return <div className="min-w-0">
    {!children && <div className="mb-1.5 truncate text-[.89rem] text-soft">{label}</div>}
    <button ref={anchor} aria-label={label} aria-haspopup="listbox" aria-expanded={open} disabled={disabled||!choices.length}
      className={`${children?'key max-w-full':'field'} flex items-center justify-between gap-1.5 text-left`}
      onClick={()=>setOpen(!open)} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setOpen(true)}}}>
      {children || <span className="truncate">{choices.find(c=>c.value===value)?.label??'–'}</span>}<ChevronDown className="size-3.5 text-soft"/>
    </button>
    {open && createPortal(<div role="listbox" aria-label={label} ref={list} tabIndex={-1}
      className="fixed z-50 overflow-y-auto overscroll-contain rounded-lg border border-white/18 bg-[#202022] p-1.5 shadow-lg"
      onKeyDown={e=>{
        if(e.key==='Escape'||e.key==='Tab'){e.stopPropagation();e.preventDefault();hide();return}
        if(e.key!=='ArrowDown' && e.key!=='ArrowUp')return
        e.preventDefault()
        const entries=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')]
        const next=entries.indexOf(document.activeElement as HTMLButtonElement)+(e.key==='ArrowUp'?-1:1)
        entries[(next+entries.length)%entries.length]?.focus()
      }}>
      {choices.map(c=><button type="button" className="flex w-full items-center gap-2 rounded-md p-2 text-left break-all hover:bg-row focus:bg-white/12 focus:outline-none aria-selected:text-signal"
        key={c.value} role="option" disabled={c.disabled} aria-selected={value===c.value}
        onClick={()=>{hide();update(c.value as T)}}><span className="flex-1">{c.label}</span>{value===c.value && <Check/>}</button>)}
    </div>,document.body)}
  </div>
}

export function Time({value,min,max,update,label}:{value:number;min:number;max:number;update:(n:number)=>void;label:string}){
  return <Num label={label} min={min/1000} max={max/1000} value={value/1000}
    disabled={max<=min} step={.1} update={n=>update(Math.round(n*1000))}/>
}
