// Extract a stable costume palette from the rest cell of an upright sprite strip.
// Ignore transparent pixels. Explicit author colors take priority.
const {PNG}=require('pngjs')
function rig(ch){
 if(ch.spriteMode!=='rig')return ch
 const {data}=PNG.sync.read(Buffer.from(ch.sprite,'base64'))
 const out={...ch}
 /** @type {Array<[string,number,number]>} */
 const regions=[['hair',0,15],['skin',16,33],['outfit',39,78]]
 delete out.sprite
 delete out.spriteMode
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
module.exports={rig}
