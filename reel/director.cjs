// All camera coordinates are in 360 x 640 stage units. Seek without history.
const {smooth,clamp}=require('./motion.cjs')
const {frameDuel}=require('./acting.cjs')
const modes=['directed','wide','shoulder','reaction','low','high','detail']
function coverage(shot,t,people,cast){
 const u=clamp(t/shot.duration,0,1)
 const active=shot.dialogue?.find(d=>t>=d.at&&t<d.at+d.duration)
 const spoken=shot.spans||shot.dialogue||[]
 const last=spoken.findLast(d=>d.at<=t)
 const current=last&&t<last.at+last.duration?last:null
 const speaker=current?.speaker||last?.speaker||active?.speaker||shot.speaker
 const who=Math.max(0,cast.findIndex(c=>c.id===speaker))
 // Favor the actual conversation partner over cast array order.
 const partner=spoken.find(d=>d.at>t&&d.speaker&&d.speaker!==speaker)
  ||spoken.findLast(d=>d.at<t&&d.speaker&&d.speaker!==speaker)
 const index=partner?cast.findIndex(c=>c.id===partner.speaker):-1
 const other=index>=0&&index!==who?index:people.length>1?(who+1)%people.length:who
 let mode=shot.camera
 if(mode==='directed'){
  const move=shot.moves?.find(m=>t>=m.at&&t<m.at+m.duration)
  if(shot.diagram||!people.length)mode='wide'
  else if(move?.target||shot.action==='standoff')mode='duel'
  else if(shot.start===0&&t<Math.min(1.2,shot.duration*.18))mode='wide'
  else if(!current&&last&&people.length>1&&t-last.at-last.duration<3.5)mode='reaction'
  else if(current||!shot.spans&&(shot.speaker||active))mode=['sad','fear','whisper','hesitant'].includes(current?.delivery||shot.delivery||shot.expression)?'detail':'shoulder'
  else if(shot.action==='recover'||shot.action==='fall')mode='high'
  else if(['jump','fly','transform'].includes(shot.action))mode='low'
  else mode='wide'
 }
 const subject=mode==='reaction'?other:who
 const p=people[subject],listener=people[other]
 const side=listener&&p?Math.sign(listener.x-p.x):0
 let zoom=1,center=180,anchor=440,angle=0,roll=0
 if(mode==='duel'&&people.length){
  const frame=frameDuel(people)
  zoom=frame.zoom;center=frame.center
  const hit=(shot.impacts||shot.contacts)?.find(e=>t>=e.at&&t<e.at+.24&&!e.blocked)
  if(hit)roll=.017*Math.sin((t-hit.at)*26)*(1-(t-hit.at)/.24)
 }else if(['reaction','shoulder','detail'].includes(mode)&&p){
  zoom=(mode==='detail'?4.2:mode==='reaction'?3.25:2.6)+smooth(u)*.15
  center=p.x+(mode==='shoulder'?side*18:0)
  anchor=p.y-112+(p.seated?22:0)
 }else if(mode==='high'||mode==='low'){
  angle=mode==='low'?1:-1
  zoom=1.24;anchor=410
  center=people.length===1?people[0].x:180
 }else zoom=shot.camera==='wide'||shot.diagram?1:1+.14*smooth(u)
 return {mode,subject,side,other,zoom,center:clamp(center,180/zoom,360-180/zoom),anchor,angle,roll}
}
// A stepped shoulder silhouette at the lens, separate from the stage sprites.
function foreground(b,view,cast,rect,ellipse,shade){
 if(view?.mode!=='shoulder'||!view.side)return
 const back=cast[view.other],right=view.side>0
 const x=right?368:-8
 const color=back.outfit?parseInt(back.outfit.slice(1),16):0x374356
 const hair=back.hair?parseInt(back.hair.slice(1),16):0x272536
 ellipse(b,x,265,57,78,shade(hair,-12))
 ellipse(b,x,439,81,120,shade(color,-54))
 rect(b,right?298:0,446,62,194,shade(color,-62))
}
module.exports={coverage,foreground,modes}
