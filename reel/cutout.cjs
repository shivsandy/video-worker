// Extract a front-facing rest pose. All geometry is measured relative to
// the opaque bounds. Keep the source PNG in job JSON, never a decoded bitmap.
const {PNG}=require('pngjs')
const cache=new WeakMap()
function extract(ch){
 if(cache.has(ch))return cache.get(ch)
 const src=ch.sprite
 if(typeof src!=='string'||src.length>65536||!/^[A-Za-z0-9+/]+={0,2}$/.test(src))throw Error('Use a base64 PNG up to 48 KiB.')
 const bytes=Buffer.from(src,'base64')
 if(bytes.length<33||bytes.readUInt32BE(16)>512||bytes.readUInt32BE(20)>1024||bytes[24]!==8||bytes[28]!==0)throw Error('Use an 8-bit non-interlaced PNG up to 512 × 1024.')
 const {width:w,height:h,data}=PNG.sync.read(bytes)
 const opaque=(x,y)=>data[4*(y*w+x)+3]>=128
 let left=w,right=-1,top=h,bottom=-1
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(opaque(x,y)){
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
 }
 const W=right-left+1,H=bottom-top+1
 if(H<48||W<16||W>H*.95||W<H*.18)throw Error('Expected one upright full-body figure, at least 16 × 48 visible pixels.')
 // Normalize once with nearest-neighbour sampling, retaining alpha holes.
 const pixels=new Int32Array(64*128).fill(-1),spans=[]
 for(let y=0;y<128;y++){
  let lo=64,hi=-1
  for(let x=0;x<64;x++){
   const sx=left+Math.floor((x+.5)*W/64),sy=top+Math.floor((y+.5)*H/128)
   if(!opaque(sx,sy))continue
   lo=Math.min(lo,x);hi=Math.max(hi,x)
   pixels[y*64+x]=data.readUIntBE(4*(sy*w+sx),3)
  }
  spans.push(hi-lo+1)
 }
 if(spans.filter(s=>s>0).length<115||spans.every(s=>s>59)||spans.slice(0,14).every(s=>s>59))throw Error('Use transparent surroundings and a continuous head-to-foot silhouette.')
 let neck=30,best=-Infinity
 for(let y=18;y<=40;y++){
  const score=spans[y]+spans[y+1]-spans[y-1]-spans[y-2]-.6*Math.abs(y-30)
  if(score>best){neck=y;best=score}
 }
 const hip=Math.round(neck+(128-neck)*.46)
 // Look for the gaps between relaxed arms and torso.
 function edge(side){
  const votes=[]
  for(let y=neck+5;y<hip-3;y++){
   for(let d=8;d<26;d++)if(pixels[y*64+32+side*d]<0){
    votes.push(d);break
   }
  }
  return votes.length?votes.sort((a,b)=>a-b)[votes.length>>1]:18
 }
 const a=32-edge(-1),b=32+edge(1)
 function region(x0,x1,y0,y1,width,height){
  const runs=[],counts=new Map()
  let common=null,max=0
  for(let y=0;y<height;y++){
   const sy=y0+Math.floor((y+.5)*(y1-y0)/height)
   let last
   for(let x=0;x<width;x++){
    const color=pixels[sy*64+x0+Math.floor((x+.5)*(x1-x0)/width)]
    if(color<0){last=null;continue}
    const n=(counts.get(color)||0)+1;counts.set(color,n)
    if(n>max){max=n;common='#'+color.toString(16).padStart(6,'0')}
    if(last&&last[3]===color)last[2]++
    else{last=[x-width/2,y,1,color];runs.push(last)}
   }
  }
  return {runs,common}
 }
 const crown=region(6,58,0,Math.round(neck*.44),40,16)
 const face=region(22,42,Math.round(neck*.45),neck,16,16)
 const chest=region(a,b,neck,hip,32,32)
 if(!face.common||!chest.common)throw Error('Center the face and torso in the rest pose.')
 const limbs=[]
 for(const [x0,x1,y0,y1,width] of [[0,a,neck,hip,11],[b,64,neck,hip,11],[0,32,hip,120,13],[32,64,hip,120,13]]){
  const mid=Math.round((y0+y1)/2)
  limbs.push([region(x0,x1,y0,mid,width,24).runs,region(x0,x1,mid,y1,width,24).runs])
 }
 const gloves=[[0,a],[b,64]].map(([lo,hi])=>region(lo,hi,hip-6,hip,10,8).runs)
 const boots=[0,32].map(x=>region(x,x+32,120,128,18,7).runs)
 const art={crown:crown.runs,chest:chest.runs,limbs,boots,gloves,hair:crown.common,skin:face.common,outfit:chest.common}
 cache.set(ch,art)
 return art
}
function rig(ch){
 const art=extract(ch),actor={...ch}
 for(const key of ['hair','skin','outfit'])if(!actor[key]&&art[key])actor[key]=art[key]
 if(!actor.hairstyle)actor.hairstyle='short'
 cache.set(actor,art)
 return actor
}
// Orient each scanline perpendicular to its own bone. Horizontal bones
// cannot use the vertical-only strip painter.
function bone(buffer,runs,start,end,rect){
 const dx=(end[0]-start[0])/24,dy=(end[1]-start[1])/24
 const length=Math.hypot(dx,dy)
 if(!length)return
 const nx=dy/length,ny=-dx/length
 for(const [x,y,n,c] of runs){
  const cx=start[0]+dx*y,cy=start[1]+dy*y
  for(let i=x;i<x+n;i++)rect(buffer,cx+nx*i,cy+ny*i,1.25,1.25,c)
 }
}
module.exports={rig,extract,bone}
