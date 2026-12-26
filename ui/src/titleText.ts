// Color markup stays in the scene JSON. The text fields always show plain text.
// Only a six-digit RGB value is ever used as a CSS color.
export function runs(text:string){
  const parts:{text:string;color?:string}[]=[]
  let cursor=0
  for(const match of text.matchAll(/\[([^\[\]\r\n]+)\]\((#[0-9a-fA-F]{6})\)/g)){
    if(match.index>cursor)parts.push({text:text.slice(cursor,match.index)})
    parts.push({text:match[1],color:match[2]})
    cursor=match.index+match[0].length
  }
  if(cursor<text.length)parts.push({text:text.slice(cursor)})
  return parts
}

export const plain=(value:string)=>runs(value).map(r=>r.text).join('')

// DOM selection offsets use UTF-16 indices. Keep one color per code unit
// while editing, then coalesce adjacent spans when serializing.
function palette(value:string){
  return runs(value).flatMap(r=>Array<string|undefined>(r.text.length).fill(r.color))
}
function format(text:string,colors:(string|undefined)[]){
  let result=''
  for(let i=0;i<text.length;){
    const color=colors[i]
    let end=i+1
    while(end<text.length && colors[end]===color)end++
    const part=text.slice(i,end)
    result+=color?part.replace(/[^\[\]]+/g,word=>'['+word+']('+color+')'):part
    i=end
  }
  return result
}
export function tint(value:string,start:number,end:number,color?:string){
  const colors=palette(value)
  colors.fill(color,start,end)
  return format(plain(value),colors)
}

export function editText(value:string,next:string){
  const previous=plain(value)
  if(previous===next)return value
  const colors=palette(value)
  let prefix=0,suffix=0
  while(prefix<previous.length && previous[prefix]===next[prefix])prefix++
  while(suffix<Math.min(previous.length,next.length)-prefix &&
    previous.at(-1-suffix)===next.at(-1-suffix))suffix++
  const removed=previous.length-prefix-suffix
  const color=removed>0 || colors[prefix-1]===colors[prefix]?colors[prefix]:undefined
  colors.splice(prefix,removed,...Array(next.length-prefix-suffix).fill(color))
  return format(next,colors)
}
