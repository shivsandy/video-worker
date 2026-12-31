// Palette lookup per scanline avoids per-pixel floating point lighting.
const {clamp}=require('./motion.cjs')
function palette(shot){
 const grade=shot.lighting==='night'?[-6,1,12]:shot.lighting==='fire'?[14,2,-8]:shot.lighting==='day'?[4,5,2]:[7,0,3]
 return grade.map(offset=>Uint8Array.from({length:256},(_,i)=>clamp(Math.round((i-80)*1.04+80+offset),0,255)))
}
function practical(b,shot,pan,t,rect,ellipse,segment){
 if(!['street','city','station','rooftop','harbor'].includes(shot.location))return
 const night=shot.lighting!=='day'
 for(const x of [44-pan*.75,326-pan*.75]){
  rect(b,x,243,5,222,0x22243b)
  rect(b,x-14,239,33,7,0x272b40)
  rect(b,x-11,246,27,4,night?0xffdc9a:0x9da1ae)
  if(night){
   for(let j=0;j<35;j++){
    const w=10+j*1.5,y=251+j*6
    for(let k=0;k<5;k++){
     const a=-w+k*w*.4
     const v=(35-j)*(1-Math.abs(k-2)*.17)
     // Dither the light cone on the stage grid.
     if((j+k)%2===0)rect(b,x+a,y,Math.ceil(w*.4),1,0x505064+Math.floor(v)*0x010100)
    }
   }
   ellipse(b,x,468,43,4,0x7a635b)
   if(shot.effects?.includes('rain'))for(let j=0;j<15;j++)
    segment(b,[x-7+4*Math.sin(t*3+j),475+j*7],[x+7+(j%3)*4,475+j*7],2,0xd09d64)
  }
 }
}
module.exports={palette,practical}
