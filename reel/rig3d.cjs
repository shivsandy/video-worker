// Right-handed coordinates in stage units. All transforms are sampled at absolute
// scene time, including at a seek or the first frame following a cache hit.
const {clamp,smooth,interpolate,expressionAt,moveAt}=require('./motion.cjs')
const {body,speechWeight}=require('./acting.cjs')
const {joints}=require('./reference.cjs')
const {sin,cos,hypot,PI}=Math
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>mul(a,1/(hypot(...a)||1))
const mix=(a,b,u)=>add(a,mul(sub(b,a),u))
function axes(yaw,roll=0,pitch=0){
 const c=cos(yaw),s=sin(yaw),r=cos(roll),q=sin(roll)
 const x=[r*c,q,-r*s],y=[-q*c,r,q*s],z=[s,0,c]
 return [x,add(mul(y,cos(pitch)),mul(z,sin(pitch))),sub(mul(z,cos(pitch)),mul(y,sin(pitch)))]
}
function local(origin,frame,x,y,z){
 return add(origin,add(mul(frame[0],x),add(mul(frame[1],y),mul(frame[2],z))))
}
// Analytic two-link IK, with a pole for elbow or knee orientation.
function solve(root,target,pole,a,b){
 const delta=sub(target,root),length=hypot(...delta)
 const axis=length?unit(delta):[0,-1,0],d=clamp(length,Math.abs(a-b)+.001,a+b-.001)
 let normal=cross(axis,pole)
 if(hypot(...normal)<1e-5)normal=cross(axis,Math.abs(axis[0])<.9?[1,0,0]:[0,0,1])
 const bend=unit(cross(normal,axis))
 const along=(a*a+d*d-b*b)/(2*d)
 return [root,add(root,add(mul(axis,along),mul(bend,Math.sqrt(Math.max(0,a*a-along*along))))),add(root,mul(axis,d))]
}
function authored(chain,keys,t,index,weight,frame){
 if(!keys?.length)return chain
 const blend=weight*smooth(Math.min(t-keys[0].time+.15,keys.at(-1).time-t+.15)/.15)
 if(!blend)return chain
 const angles=interpolate(keys,t),out=[chain[0]]
 for(let j=0;j<2;j++){
  const v=sub(chain[j+1],chain[j]),len=hypot(...v)
  const angle=angles[index]+(j?angles[index+1]:0)
  const goal=add(mul(frame[0],sin(angle)),mul(frame[1],-cos(angle)))
  const start=unit(v),arc=Math.acos(clamp(dot(start,goal),-1,1))
  let tangent=sub(goal,mul(start,dot(start,goal)))
  if(hypot(...tangent)<1e-6)tangent=cross(start,frame[2])
  out.push(add(out[j],mul(add(mul(start,cos(arc*blend)),mul(unit(tangent),sin(arc*blend))),len)))
 }
 return out
}
function rig(shot,t,cast,people,i,seed){
 const p=people[i],c=cast[i],dir=p.side||1
 const mouth=shot.visemes?.[Math.floor(t*(shot.visemeFps||24))]
 const active=mouth?.active&&(mouth.speaker?mouth.speaker===c.id:i===0)
 const talk=speechWeight(shot,c.id,i,t)
 const emotion=expressionAt(shot,c.id,t,p.hit?'fear':p.strike?'determined':'neutral')
 const face=active&&mouth.face&&mouth.face!=='neutral'?mouth.face:emotion
 const pose=body(p,t,seed,face),track=joints(shot,c.id)
 const speaker=mouth?.speaker||shot.dialogue?.find(d=>t>=d.at&&t<d.at+d.duration)?.speaker||shot.speaker
 const other=cast.findIndex((ch,j)=>j!==i&&ch.id===speaker)
 const gaze=other>=0?Math.sign(people[other].x-p.x):cast.length>1?dir:0
 const listen=other>=0?1-talk:0
 const clock=t+(shot.start||0),phase=clock*3+seed%17
 const contact=p.pin?.weight||0,hit=p.hit||0,load=p.load||0
 const stride=p.gait?.swing||0,guard=p.action==='block'?p.blend:0
 const dodge=p.action==='dodge'?sin(PI*p.phase)**2:0
 const power=c.style==='power',swift=c.style==='swift'
 const w=c.build==='stocky'?50:c.build==='slim'?34:40
 const yaw=shot.view==='back'?PI:shot.view==='left'?-1.35:shot.view==='right'?1.35:
  (cast.length>1?dir*.63:.12)*pose.turn+stride*.12+dir*(load*.22-contact*.27)
 const move=moveAt(shot,t)
 const thrown=move.action==='throw'&&move.target===c.id&&move.landing
 const flight=thrown?clamp((500-p.y)/80,0,1):0
 const landing=thrown?smooth((t-thrown.at+.08)/.095)*(1-smooth((t-thrown.at-.015)/Math.max(.05,move.at+move.duration-thrown.at-.015))):0
 const tilt=thrown?dir*flight*.92:(p.tilt||0)*PI/180
 const roll=clamp(tilt+dir*(hit*.41+dodge*.44+load*.18+pose.fall*1.1)-pose.lean*.009,-1.3,1.3)
 const frame=axes(yaw,roll,.06*pose.slump)
 const base=500-p.y+pose.rise
 const hip=[p.x-180,base+57-pose.drop-landing*22-flight*9-(p.gait?.bob||0)-load*(power?9:5)-guard*5-dodge*9,0]
 const spine=local(hip,frame,0,46+sin(phase)*1.25,0)
 const nod=talk*sin(6*t)*.075+listen*sin(t*3+seed)*.045
 const head=local(spine,frame,0,26,1)
 const skull=axes(yaw+gaze*.19,roll+(face==='confused'?.19:0)+listen*.05*dir,nod+pose.slump*.29)
 const limbs=[],pins=[]
 for(const side of [-1,1]){
  const lead=side===dir,arm=side<0?0:1
  const [dx,dy]=p.gait?.feet[arm]||[0,0]
  const kick=lead&&p.action==='kick'?p.strike:0
  const shoulder=local(spine,frame,side*(w/2+4),-6+side*stride*2,1)
  const thigh=local(hip,axes(yaw*.45),side*10,0,0)
  const gesture=(lead?1:.32)*(pose.gesture+talk*(.43+.23*sin(t*5+seed)))
  const strength=lead&&!kick?p.strike||0:0
  const stance=shot.action==='standoff'&&!hit?(swift?.64:power?.46:.54):0
  const brace=Math.max(stance,guard,lead?0:load,lead?0:p.strike||0)
  const step=local([hip[0],base,0],axes(yaw*.35),side*(12+stance*8+landing*7)+dx+dir*(pose.seat*16+flight*25),8+dy+pose.tuck*14+flight*(lead?33:17),pose.seat*19+flight*10)
  const foot=mix(step,[hip[0]+dir*64,base+75,0],kick)
  const hand=local(shoulder,frame,side*(5+gesture*11)-stride*14-dir*load*12,-43+gesture*40+brace*53+load*19,8+gesture*24+brace*22+side*stride*9)
  const toss=move.action==='throw'&&move.actor===c.id&&move.landing
  const follow=toss?sin(PI*clamp((t-move.contact.at)/(toss.at-move.contact.at),0,1)):0
  const fist=mix(hand,[hip[0]+dir*(72-28*follow),base+100+38*follow,0],Math.max(strength,follow))
  for(const leg of [false,true]){
   const root=leg?thigh:shoulder,index=arm+(leg?2:0)
   const lock=lead&&p.pin&&p.pin.leg===leg?contact*(1-follow):0
   const anchor=lock?[p.pin.point[0]-180,500-p.pin.point[1],0]:null
   const goal=leg?foot:fist
   const pole=leg?[dir*(.43+flight),.2,1]:[side*.65,-.6,-.86]
   const a=leg?30:25,b=leg?29:24
   const chain=solve(root,anchor?mix(goal,anchor,lock):goal,pole,a,b)
   limbs[index]=authored(chain,track?.[index],t,index*2,1-lock,frame)
   if(anchor)pins.push({index,weight:lock,anchor,error:hypot(...sub(anchor,limbs[index][2]))})
  }
 }
 const wind=(shot.environment?.wind||0)*12+pose.wind*(swift?1.2:1)
 return {hip,spine,head,frame,skull,limbs,pins,w,face,gaze,talk,wind,clock,active,mouth,dir,hit}
}
// Reject planned hits if the actual hand/foot misses the oriented body
// or the defender's leading hand. The same rig is sampled during export.
function collision(s,m){
 const {hash}=require('./voxel-world.cjs')
 const people=require('./motion.cjs').staging(s,m.contact.at,s.cast.length)
 const pose=id=>rig(s,m.contact.at,s.cast,people,s.cast.findIndex(c=>c.id===id),hash(id))
 const attacker=pose(m.actor),defender=pose(m.target)
 const pin=attacker.pins[0]
 if(!pin)return null
 const end=attacker.limbs[pin.index][2]
 const radius=pin.index>=2?10:7
 let gap
 if(m.contact.blocked){
  const guard=defender.pins[0]
  if(!guard)return null
  gap=hypot(...sub(end,defender.limbs[guard.index][2]))-radius-7
 }else{
  function distance(o,axes,size){
   const offset=sub(end,o)
   return hypot(...axes.map((v,i)=>Math.max(0,Math.abs(dot(v,offset))-size[i])))
  }
  const torso=local(defender.spine,defender.frame,0,-22,0)
  gap=Math.min(distance(torso,defender.frame,[defender.w/2,23,13]),distance(defender.head,defender.skull,[19,19,18]))-radius
 }
 return {limb:['leftArm','rightArm','leftLeg','rightLeg'][pin.index],gap:+gap.toFixed(3),error:+pin.error.toFixed(3)}
}
module.exports={collision,rig,solve,axes,local,add,sub,unit,mix,cross,mul,dot}
