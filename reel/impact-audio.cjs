const {staging,clamp}=require('./motion.cjs')
const rate=48000
function pan(shot,time,x){
 if(!Number.isFinite(x))return 0
 const orientation=shot.camera==='reverse'?-1:shot.camera==='orbit'&&shot.renderer==='3d'?Math.cos(2*Math.PI*time/shot.duration):1
 return clamp((x-180)/240*orientation,-.6,.6)
}
function voicePan(shot,line,t){
 const i=shot.cast?.findIndex(c=>c.id===line.speaker)??-1
 if(i<0)return line.pan
 const people=staging(shot,t,shot.cast.length)
 return pan(shot,t,people[i].x)*.78
}
function events(shot){
 if(!shot.procedural)return require('./battle.cjs').cues(shot).map(f=>({at:f/24,kind:'punch',pan:0}))
 return (shot.impacts||[]).map(hit=>{
  const move=shot.moves?.find(m=>m.contact===hit||m.landing===hit||m.contact?.at===hit.at||m.landing?.at===hit.at)
  return {at:hit.at,kind:hit.blocked?'block':hit.landing?'landing':hit.ability||move?.action||'punch',pan:pan(shot,hit.at,hit.point[0])}
 })
}
function impact(kind,t,noise,low){
 if(t<0||t>.65)return 0
 const {exp,sin,PI}=Math
 const bass=(f,decay)=>sin(2*PI*(f*t+1.35*(1-exp(-44*t))))*exp(-decay*t)
 const crack=noise*exp(-92*t),body=low*exp(-13*t)
 switch(kind){
 case 'block':return .32*crack+.15*bass(185,25)+.11*sin(3780*t)*exp(-24*t)
 case 'kick':case 'airkick':return .18*crack+.4*bass(62,15)+.18*body
 case 'landing':return .43*bass(47,10)+.52*body+.14*noise*exp(-11*t)*sin(61*t)**4
 case 'electric':return .3*bass(87,12)+.31*noise*exp(-7*t)*sin(t*75)**6+.14*sin(6800*t+38*sin(t*82))*exp(-10*t)
 case 'flame':return .32*bass(65,10)+.85*low*exp(-5*t)+.13*noise*exp(-12*t)
 case 'shockwave':case 'finisher':return .44*bass(48,7)+.19*crack+.18*sin(860*t-310*t*t)*exp(-8*t)
 default:return .26*crack+.34*bass(95,21)+.13*body
 }
}
function bus(shot,custom=[]){
 const list=events(shot).map(e=>({...e,start:Math.round(e.at*rate),replace:custom.some(f=>f.kind==='sound'&&f.subject===e.kind&&Math.abs(f.at-shot.start-e.at)<.04)}))
 let next=0,first=0
 return {list,left:0,right:0,tick(k,noise,low){
  this.left=this.right=0
  while(next<list.length&&list[next].start<=k)next++
  while(first<next&&k-list[first].start>.65*rate)first++
  for(let i=first;i<next;i++){
   const e=list[i]
   if(e.replace)continue
   const v=impact(e.kind,(k-e.start)/rate,noise,low)
   this.left+=v*(1-e.pan);this.right+=v*(1+e.pan)
  }
 }}
}
module.exports={bus,events,impact,voicePan}
