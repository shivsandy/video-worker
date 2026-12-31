// Extract a stable costume palette from the rest cell of an upright sprite strip.
// Ignore transparent pixels. Explicit author colors take priority.
const {PNG}=require('pngjs')
function rig(ch){
 if(!['rig','layered'].includes(ch.spriteMode))return ch
 const {data}=PNG.sync.read(Buffer.from(ch.sprite,'base64'))
 const out={...ch}
 /** @type {Array<[string,number,number]>} */
 const regions=[['hair',0,15],['skin',16,33],['outfit',39,78]]
 if(ch.spriteMode==='rig'){delete out.sprite;delete out.spriteMode}
 for(const [key,top,end] of regions){
  if(ch[key])continue
  const counts=new Map()
  let best=0
  for(let y=top;y<end;y++)for(let x=18;x<46;x++){
   const offset=(y*256+x)*4
   if(data[offset+3]<128)continue
   const rgb=data.readUIntBE(offset,3),n=(counts.get(rgb)||0)+1
   counts.set(rgb,n)
   if(n>best){best=n;out[key]='#'+rgb.toString(16).padStart(6,'0')}
  }
 }
 return out
}
// Sample horizontal runs once per actor. Retain the source strip in job JSON
// so repeated shots and resumed jobs can reconstruct the same layers.
const cache=new WeakMap()
function layers(ch){
 if(cache.has(ch))return cache.get(ch)
 const {data}=PNG.sync.read(Buffer.from(ch.sprite,'base64'))
 function rows(x0,y0,w,h){
  const runs=[]
  for(let y=0;y<h;y++){
   for(let x=0;x<w;){
    const offset=((y+y0)*256+x+x0)*4
    if(data[offset+3]<128){x++;continue}
    const color=data.readUIntBE(offset,3)
    let end=x+1
    while(end<w&&data[offset+4*(end-x)+3]>=128&&data.readUIntBE(offset+4*(end-x),3)===color)end++
    runs.push([x-w/2,y,end-x,color])
    x=end
   }
  }
  return runs
 }
 const result={crown:rows(12,0,40,16),chest:rows(19,40,26,32)}
 cache.set(ch,result)
 return result
}
function paint(b,runs,top,bottom,height,side,rect){
 for(const [x,y,len,color] of runs){
  const u=y/height,cx=top[0]+(bottom[0]-top[0])*u
  rect(b,cx+(side<0?-x-len:x),top[1]+(bottom[1]-top[1])*u,len,Math.max(1,(bottom[1]-top[1])/height),color)
 }
}
module.exports={rig,layers,paint}
