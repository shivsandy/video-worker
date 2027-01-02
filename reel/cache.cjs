// Cache raw procedural pixels before transitions, subtitles and audio muxing.
// Bump the namespace whenever rasterization or staging changes.
const {digest}=require('./jobs.cjs')
const {deflateRawSync,inflateRawSync}=require('node:zlib')
function cache(store,stats,blob=require('@vercel/blob')){
 let remaining=8000000
 stats.scene_hits=stats.scene_writes=stats.cache_bytes=0
 return async(shot,w,h,fps)=>{
  const frames=Math.round(shot.duration*fps)
  if(!shot.procedural||frames>180)return null
  const timed=shot.renderer||shot.diagram==='orbits'||shot.effects?.length||shot.environment||
   ['harbor','beach','river','waterfall','station','garden','meadow','forest','snow'].includes(shot.location)
  // Static scenes can move. Directed opening shots and time-dependent
  // environments need the same clock context as a fresh render.
  const start=timed?shot.start:shot.camera==='directed'&&shot.start===0?1:0
  const key=(shot.renderer?'frames/v14/':'frames/v13/')+digest([{...shot,start,transition:null},w,h,fps])+'.bin'
  const limit=3000000
  try{
   const row=await blob.get(key,{...store,useCache:false})
   if(row){
    const data=Buffer.from(await new Response(row.stream).arrayBuffer())
    let pos=0
    const parts=[]
    while(pos<data.length&&parts.length<frames){
     const n=data.readUInt32LE(pos);pos+=4
     if(!n||pos+n>data.length)throw Error('Invalid scene')
     parts.push(data.subarray(pos,pos+n));pos+=n
    }
    if(parts.length!==frames||pos!==data.length)throw Error('Incomplete scene')
    stats.scene_hits++
    return {read(i,out){
     try{
      const frame=inflateRawSync(parts[i],{maxOutputLength:w*h*3})
      if(frame.length===w*h*3){frame.copy(out);return out}
     }catch{}
    }}
   }
  }catch{return null}
  if(!remaining)return null
  let size=0,chunks=[]
  return {
   append(frame){
    if(!chunks)return
    const compressed=deflateRawSync(frame,{level:1})
    size+=4+compressed.length
    if(size>Math.min(remaining,limit)){chunks=null;return}
    const header=Buffer.alloc(4);header.writeUInt32LE(compressed.length)
    chunks.push(header,compressed)
   },
   async save(){
    if(!chunks)return
    remaining-=size
    try{
     await blob.put(key,Buffer.concat(chunks),{...store,ttlDays:1,contentType:'application/octet-stream',allowOverwrite:false,addRandomSuffix:false})
     stats.scene_writes++;stats.cache_bytes+=size
    }catch{/* Cache contention or quota must not prevent export. */}
   }
  }
 }
}
module.exports={cache}
