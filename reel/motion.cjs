// Pose and staging primitives. All time values use seconds, independent of export FPS.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
const lerp=(a,b,t)=>a+(b-a)*t
const actions=['sprint','turn','sit','stand','gesture','land','fly','recover','knockback','idle','walk','run','dash','talk','discover','standoff','clash','transform','finisher','punch','kick','block','dodge','jump','fall','landscape','grab','throw','airkick','handshake']
const attacks=['clash','finisher','punch','kick','grab','throw','airkick']
function interpolate(keys,t){
 if(t<=keys[0].time)return keys[0].angles
 const i=keys.findIndex(k=>k.time>=t)
 if(i<0)return keys.at(-1).angles
 const a=keys[i-1],b=keys[i],phase=(t-a.time)/(b.time-a.time)
 if(t===b.time)return b.angles
 const u=a.easing==='hold'?0:a.easing==='linear'?phase:smooth(phase)
 return a.angles.map((x,j)=>{
  const delta=b.angles[j]-x
  return x+(Math.abs(delta)>Math.PI?Math.atan2(Math.sin(delta),Math.cos(delta)):delta)*u
 })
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
  return {action:shot.action==='standoff'||shot.contacts?.length||attacks.includes(shot.action)?'standoff':'idle',phase:0}
 }
 const action=shot.action
 return {action,phase:clamp(t/shot.duration,0,1)}
}
function impactTimes(shot){
 if(shot.explicitCast&&shot.cast.length<2||shot.cast?.length===1)return []
 if(shot.moves&&shot.contacts)return (shot.impacts||shot.contacts).map(e=>e.at)
 if(shot.moves)return shot.moves.filter(m=>attacks.includes(m.action)).map(m=>m.at+m.duration*.5)
 if(!attacks.includes(shot.action))return []
 return [shot.duration/2]
}
// Preserve settled poses through pauses. Use a short blend on either side
// of a scripted action so limbs do not snap between rest and guard.
function state(shot,move,t,i){
 const id=shot.cast?.[i]?.id
 const elapsed=t-(move.at||0),duration=move.duration||shot.duration
 const blend=smooth(Math.min(elapsed,duration-elapsed)/Math.min(.18,duration*.28))
 let seated=shot.marks?.[i]?.seated||false
 for(const prior of shot.moves||[]){
  if(prior.at+prior.duration>t)break
  if(prior.actor!==id)continue
  if(prior.action==='sit')seated=true
  if(['stand','walk','run','sprint','jump','fly'].includes(prior.action)||attacks.includes(prior.action))seated=false
 }
 return {blend,seated}
}
function staging(shot,t,count){
 const move=moveAt(shot,t),p=move.phase,hit=attacks.includes(move.action)
 const strike=hit?Math.sin(Math.PI*p)**4:0
 const near=hit?Math.sin(Math.PI*p):0
 const attacker=move.actor?shot.cast?.findIndex(c=>c.id===move.actor):0
 const victim=move.target?shot.cast?.findIndex(c=>c.id===move.target):1
 const lookup=shot.marks&&require('./blocking.cjs').position
 const positions=shot.marks?.map(track=>lookup(track,t))
 const baseAt=i=>positions?.[i]!=null?positions[i]:count===1?180:count===2?112+i*136:60+i*240/(count-1)
 const approach=hit&&victim>=0&&victim<count?Math.max(0,Math.abs(baseAt(victim)-baseAt(attacker))-70):0
 const people=Array.from({length:count},(_,i)=>{
  const direction=victim<0||attacker<victim?1:-1
  const side=count===2?Math.sign(baseAt(1-i)-baseAt(i)):i===attacker?direction:i===victim?-direction:i%2?-1:1
  const base=baseAt(i)
  const moving=['walk','run','dash','sprint'].includes(move.action)
  const passive=move.action==='gesture'&&!move.actor&&i!==Math.max(0,shot.cast?.findIndex(c=>c.id===shot.speaker)??0)
  const action=passive?'idle':hit?(i===attacker?move.action:i===victim?(p<.49?'block':'dodge'):'idle'):move.actor&&i!==attacker?'idle':move.action
  // Group travel leaves safe margins; scripted attacks close the actual actor-target gap.
  let travel=action==='knockback'?-side*34*Math.sin(Math.PI*p):moving&&!move.actor?lerp(-1,1,smooth(t/shot.duration))*(count===1?110:count===2?66:24):moving&&i===attacker?side*Math.sin(Math.PI*p)*28:0
  const track=shot.marks?.[i]
  const routed=track&&moving&&(!move.actor||i===attacker)
  if(routed)travel=0
  const x=base+Math.round(travel*256)/256+(hit&&i===attacker?side*near*approach:hit&&i===victim?-side*strike*8:0)
  const key=routed&&track.keys.find(k=>k.at===(move.at??0))
  if(key)travel=x-key.from
  return {...state(shot,move,t,i),gait:key?require("./gait.cjs").sample(key,x):null,x,travel,y:500,side:key?Math.sign(key.to-key.from)||side:moving&&!move.actor?1:side,action,phase:p,strike:i===attacker?strike:0,hit:action==='knockback'?Math.sin(Math.PI*p):i===victim&&p>=.48&&p<.75?strike:0}
 })
 if(shot.action==='handshake'&&people.length===2){
  const u=t/shot.duration,reach=smooth(Math.min(u,1-u)*4)
  for(const [i,a] of people.entries()){
   a.side=i?-1:1
   a.x=180-a.side*(68-12*reach)
   a.gait=require('./gait.cjs').sample({from:180-a.side*68,to:180-a.side*56},a.x)
   a.hand=[180,422+3*Math.sin(t*8),reach]
  }
 }
 if(hit&&move.actor&&move.target){
  require('./contact.cjs').animate(shot,move,people)
  // Sample the same planted steps in reverse on withdrawal. Grip and
  // airborne poses keep their own constraints.
  if(!['grab','throw','airkick'].includes(move.action)&&move.origin!=null){
   const a=people[attacker]
   const end=move.opponent-a.side*(move.action==='kick'?67:72)
   a.gait=require('./gait.cjs').sample({from:move.origin,to:end,stride:'long'},a.x)
  }
 }
 return people
}
function expressionAt(shot,id,t,fallback){
 return shot.expressions?.find(e=>e.actor===id&&t>=e.at&&t<e.at+e.duration)?.expression||shot.expression||fallback
}
module.exports={expressionAt,actions,attacks,clamp,smooth,lerp,interpolate,ik,moveAt,impactTimes,staging}
