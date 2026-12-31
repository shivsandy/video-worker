// Absolute-time pose sampling keeps seeking, retries and previews deterministic.
const {smooth,clamp}=require('./motion.cjs')
function body(p,t,seed,emotion){
 const u=clamp(p.phase,0,1),ease=smooth(u),pulse=Math.sin(Math.PI*u)
 const action=p.action
 const seat=action==='sit'?ease:action==='stand'?1-ease:p.seated?1:0
 const fall=action==='fall'?ease:0
 // Reserve the edges for weight transfer before takeoff and after impact.
 const air=clamp((u-.14)/.70,0,1)
 const compress=action==='jump'?(u<.14?.56*Math.sin(Math.PI*u/.14)**2:u>.84?.8*Math.sin(Math.PI*(u-.84)/.16)**2:0):0
 const land=action==='land'?pulse:action==='recover'?1-ease:compress
 const rush=['sprint','dash'].includes(action)?1:action==='run'?.6:0
 const rise=action==='jump'?260*air*(1-air):action==='fly'?90*pulse+4*Math.sin(t*5)*pulse:0
 const slump=emotion==='exhausted'?1:emotion==='sad'?.45:0
 const lean=p.side*(rush*12*(p.blend??1)+land*14+slump*6+fall*24)
 const wind=3*Math.sin(t*3+seed%11)+2*Math.sin(t*5.3)+p.side*(rush*15*(p.blend??1)+rise*.12+(p.strike||0)*12)
 return {seat,fall,tuck:action==='jump'?rise/65:0,rise,lean,wind,rush,drop:seat*25+land*16+fall*36,slump,
  turn:action==='turn'?Math.cos(Math.PI*u):1,gesture:action==='gesture'?pulse:0}
}
function fabric(b,ch,shoulder,head,side,wind,cloth,hair,shade,poly,line){
 if(ch.accessory==='cape'){
  const [x,y]=shoulder
  const tail=x-side*32-wind*1.6
  poly(b,[[x-18,y],[x+18,y],[tail+20,y+83],[tail,y+76],[tail-20,y+85]],shade(cloth,-40))
  for(const d of [-1,1])line(b,[x+d*11,y+4],[tail+d*14,y+74],4,shade(cloth,-15))
 }
 if(ch.hairstyle==='long')for(const d of [-1,1]){
  const [x,y]=head
  line(b,[x+d*13,y-6],[x+d*18-wind*.55,y+32],9,hair)
 }
}
// Reserve space for the leading shoulder and hands during throw arcs.
function frameDuel(people){
 let left=360,right=0,strike=0
 for(const p of people){
  left=Math.min(left,p.x+Math.min(0,p.tilt||0)-46)
  right=Math.max(right,p.x+Math.max(0,p.tilt||0)+46)
  strike=Math.max(strike,p.strike||0)
 }
 const zoom=clamp(360/(right-left),1,1.48+.12*strike)
 return {zoom,center:clamp((left+right)/2,180/zoom,360-180/zoom)}
}
// Smooth hands and head across fitted voice boundaries without delaying lips.
function speechWeight(shot,id,index,t){
 const frames=shot.visemes
 if(!frames?.length){
  const cue=shot.dialogue?.find(d=>d.speaker===id&&t>=d.at&&t<d.at+d.duration)
  return cue?smooth(Math.min(t-cue.at,cue.at+cue.duration-t)/.18):shot.dialogue?.length?0:shot.speaker?Number(shot.speaker===id):Number(shot.action==='talk'&&index===0)
 }
 const fps=shot.visemeFps||24,center=Math.round(t*fps)
 let weight=0
 for(let j=-4;j<=4;j++){
  const f=frames[center+Math.round(j*fps/24)]
  if(f?.active&&(f.speaker?f.speaker===id:index===0))weight+=(5-Math.abs(j))/25
 }
 return Math.min(1,weight)
}
module.exports={speechWeight,body,fabric,frameDuel}
