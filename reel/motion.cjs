// Pose and staging primitives. All time values use seconds, independent of export FPS.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
const lerp=(a,b,t)=>a+(b-a)*t
const actions=['idle','walk','run','dash','talk','discover','standoff','clash','transform','finisher','punch','kick','block','dodge','jump','fall','landscape','grab','throw','airkick']
const attacks=['clash','finisher','punch','kick','grab','throw','airkick']
function interpolate(keys,t){
 if(t<=keys[0].time)return keys[0].angles
 const i=keys.findIndex(k=>k.time>=t)
 if(i<0)return keys.at(-1).angles
 const a=keys[i-1],b=keys[i],u=smooth((t-a.time)/(b.time-a.time))
 return a.angles.map((x,j)=>lerp(x,b.angles[j],u))
}
// Two-bone inverse kinematics with clamped reach.
function ik(a,b,l1,l2,bend=1){
 const dx=b[0]-a[0],dy=b[1]-a[1],dist=Math.hypot(dx,dy)
 const d=clamp(dist,Math.abs(l1-l2)+.001,l1+l2-.001)
 const ux=dist?dx/dist:0,uy=dist?dy/dist:1
 const along=(l1*l1-l2*l2+d*d)/(2*d),height=Math.sqrt(Math.max(0,l1*l1-along*along))*bend
 return [[a[0]+along*ux-height*uy,a[1]+along*uy+height*ux],[a[0]+d*ux,a[1]+d*uy]]
}
function moveAt(shot,t){
 const list=shot.moves
 if(list?.length){
  const move=list.find(m=>t>=m.at&&t<m.at+m.duration)
  if(move)return {...move,phase:clamp((t-move.at)/move.duration,0,1)}
  return {action:'standoff',phase:0}
 }
 const action=shot.action
 return {action,phase:attacks.includes(action)?(t*(action==='finisher'?.7:1.25))%1:t%1}
}
function impactTimes(shot){
 if(shot.explicitCast&&shot.cast.length<2||shot.cast?.length===1)return []
 if(shot.moves&&shot.contacts)return shot.contacts.map(e=>e.at)
 if(shot.moves)return shot.moves.filter(m=>attacks.includes(m.action)).map(m=>m.at+m.duration*.5)
 if(!attacks.includes(shot.action))return []
 const period=1/(shot.action==='finisher'?.7:1.25),out=[]
 for(let t=period*.5;t<shot.duration;t+=period)out.push(t)
 return out
}
function staging(shot,t,count){
 const move=moveAt(shot,t),p=move.phase,hit=attacks.includes(move.action)
 const strike=hit?Math.sin(Math.PI*p)**4:0
 const near=hit?Math.sin(Math.PI*p):0
 const attacker=move.actor?shot.cast?.findIndex(c=>c.id===move.actor):0
 const victim=move.target?shot.cast?.findIndex(c=>c.id===move.target):1
 const baseAt=i=>count===1?180:count===2?112+i*136:60+i*240/(count-1)
 const approach=hit&&victim>=0&&victim<count?Math.max(0,Math.abs(baseAt(victim)-baseAt(attacker))-70):0
 const people=Array.from({length:count},(_,i)=>{
  const direction=victim<0||attacker<victim?1:-1
  const side=i===attacker?direction:i===victim?-direction:i%2?-1:1
  const base=baseAt(i)
  const moving=['walk','run','dash'].includes(move.action)
  const action=hit?(i===attacker?move.action:i===victim?(p<.49?'block':'dodge'):'idle'):move.actor&&i!==attacker?'idle':move.action
  // Group travel leaves safe margins; scripted attacks close the actual actor-target gap.
  const travel=moving&&!move.actor?lerp(-1,1,smooth(t/shot.duration))*(count===1?110:count===2?66:24):moving&&i===attacker?side*Math.sin(Math.PI*p)*28:0
  const x=base+Math.round(travel*256)/256+(hit&&i===attacker?side*near*approach:hit&&i===victim?-side*strike*8:0)
  return {x,travel,y:500,side:moving&&!move.actor?1:side,action,phase:p,strike:i===attacker?strike:0,hit:i===victim&&p>=.48&&p<.75?strike:0}
 })
 if(hit&&move.actor&&move.target)return require('./contact.cjs').animate(shot,move,people)
 return people
}
function expressionAt(shot,id,t,fallback){
 return shot.expressions?.find(e=>e.actor===id&&t>=e.at&&t<e.at+e.duration)?.expression||shot.expression||fallback
}
module.exports={expressionAt,actions,attacks,clamp,smooth,lerp,interpolate,ik,moveAt,impactTimes,staging}
