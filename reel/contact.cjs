// Logical 360x640 coordinates. Sample active attack windows before rendering
// so the audio pass and random-access previews use identical contact events.
const {ik,smooth,clamp,attacks}=require('./motion.cjs')
const aerial=m=>m.action==='airkick'
const leg=m=>aerial(m)||m.action==='kick'
const grip=m=>['grab','throw'].includes(m.action)
const base=(i,n)=>n===2?112+136*i:60+i*240/(n-1)
function pose(m,p,cast){
 const a=cast.findIndex(c=>c.id===m.actor),b=cast.findIndex(c=>c.id===m.target)
 const ax=m.origin??base(a,cast.length),bx=m.opponent??base(b,cast.length),side=Math.sign(bx-ax)
 const style=cast[a].style||'balanced'
 const load=m.fromGrip?0:Math.sin(Math.PI*clamp(p/.25,0,1))
 const reach=leg(m)?67:grip(m)?77:72
 const step=(Math.abs(bx-ax)-reach)*smooth((p-.16)/.32)*(1-smooth((p-.57)/.43))
 const stance=ax+side*(step-load*(style==='power'?17:8))
 const link=m.fromGrip?1-smooth((p-.2)/.28):m.toThrow?smooth((p-.5)/.3):0
 const x=stance+(bx-side*68-stance)*link
 const strike=smooth((p-(style==='swift'?.28:.34))/(style==='swift'?.22:.16))*(1-smooth((p-.55)/.28))
 const rise=aerial(m)?51*Math.sin(Math.PI*p):0
 const avoid=m.defense==='dodge'?smooth((p-.2)/.22)*(1-smooth((p-.63)/.37)):0
 const target=clamp(bx+side*avoid*42,36,324)
 const width=({slim:18,athletic:24,stocky:29})[cast[a].build]||22
 const root=leg(m)?[x+side*9,446-rise]:[x+side*(width+13*strike),401-rise]
 const aim=leg(m)?[root[0]+side*58*strike,500-rise-74*strike]:[root[0]+side*(8+55*strike),405-4*strike]
 const len=leg(m)?29:24
 // Aim at the leading guard or the near side of the torso.
 const goal=target-side*(m.defense==='block'?26:13)
 const lock=smooth((strike-.55)/.4)
 aim[0]+=(goal-aim[0])*lock
 const tip=ik(root,aim,len,len,side)[1]
 return {a,b,x,target,side,rise,strike:Math.max(strike,link*.7),tip,load,style,link}
}
function resolve(m,cast){
 if(!attacks.includes(m.action)||m.defense==='dodge')return null
 const block=m.defense==='block'
 // Active frames start at extension. Sweep the end effector over the hold.
 for(let i=0;i<=8;i++){
  const phase=.5+i/100
  const {tip,target,side,style}=pose(m,phase,cast)
  const center=target-(block?26:0)*side
  if(Math.abs(tip[0]-center)>25||tip[1]<354||tip[1]>454)continue
  return {at:m.at+m.duration*phase,phase,point:tip,blocked:block,target:m.target,
   force:block?3:m.action==='throw'?48:m.action==='finisher'?36:style==='power'?27:16,
   breaks:!block&&['throw','finisher'].includes(m.action)}
 }
 return null
}
// Pose time pauses at contact, then catches up before recovery. Invert
// that same clock to put the ground cue on the first grounded sample.
const flight=.34
function holdTime(m,e){
 return e?Math.min(.09,(e.blocked?.035:.065)/m.duration):0
}
function throwX(target,side,dt,force){
 const travel=smooth(dt/flight)*(1-smooth((dt-flight)/(.5-flight)))
 return clamp(target+side*force*travel,38,322)
}
function impact(m,e){
 if(e.blocked)return e
 if(m.action==='grab')return null
 if(m.action!=='throw')return e
 const hold=holdTime(m,e)
 const at=e.at+m.duration*(hold+flight*(.5-hold)/.5)
 const x=throwX(m.opponent,Math.sign(m.opponent-m.origin),flight,e.force)
 return {at,point:[x,500],target:e.target,blocked:false,breaks:true,landing:true}
}
function prepare(shots,spatial=false){
 const damage=Object.create(null),broken=new Map(),destroyed=new Set()
 let previous
 for(const shot of shots){
  require('./choreography.cjs').compile(shot)
  require('./blocking.cjs').compile(shot,previous)
  previous=shot
  shot.wear={...damage};shot.ruins=broken.has(shot.location)
  if(shot.ruins)shot.cracks=[...broken.get(shot.location)]
  for(const [i,prop] of (shot.props||[]).entries()){
   prop.x??=180+(i-(shot.props.length-1)/2)*42
   prop.y??=['kitchen','bakery'].includes(shot.location)?443:540
   if(destroyed.has(JSON.stringify([shot.location,prop.id,prop.x,prop.y])))prop.brokenAt=0
  }
  shot.contacts=[];shot.impacts=[]
  for(const [i,m] of (shot.moves||[]).entries()){
   const prior=shot.moves[i-1]
   if(m.action==='throw'&&prior?.action==='grab'&&prior.contact&&!prior.contact.blocked&&
    prior.actor===m.actor&&prior.target===m.target&&Math.abs(prior.at+prior.duration-m.at)<1e-8){
    prior.toThrow=true
    m.fromGrip=true
   }
   const event=resolve(m,shot.cast)
   if(!event)continue
   if(m.action==='finisher')event.ability=shot.cast.find(c=>c.id===m.actor).ability
   m.contact=event
   if(spatial){
    const sample=require('./rig3d.cjs').collision(shot,m)
    if(!sample||sample.gap>0){
     delete m.contact
     if(m.fromGrip){delete prior.toThrow;delete m.fromGrip}
     continue
    }
    event.spatial=sample
   }
   shot.contacts.push(event)
   if(!event.blocked)damage[m.target]=Math.min(3,(damage[m.target]||0)+1)
   const hit=impact(m,event)
   if(!hit)continue
   shot.impacts.push(hit)
   if(hit.landing)m.landing=hit
   if(hit.breaks){
    const marks=broken.get(shot.location)||[]
    if(!marks.some(x=>Math.abs(x-hit.point[0])<20))marks.push(hit.point[0])
    broken.set(shot.location,marks)
    for(const prop of shot.props||[]){
     if(prop.brokenAt!=null||Math.abs(prop.x-hit.point[0])>60||Math.abs(prop.y-500)>48)continue
     prop.brokenAt=hit.at
     destroyed.add(JSON.stringify([shot.location,prop.id,prop.x,prop.y]))
    }
   }
  }
 }
}
function animate(shot,m,people){
 const e=m.contact,hold=holdTime(m,e)
 const p=e&&m.phase>e.phase?e.phase+Math.max(0,m.phase-e.phase-hold)*(.5/(.5-hold)):m.phase
 const v=pose(m,p,shot.cast),a=people[v.a],b=people[v.b]
 const dt=p-(e?.phase??.5),reaction=dt<0?0:smooth(dt/.15)*(1-smooth((dt-.19)/.31))
 Object.assign(a,{x:v.x,travel:v.x-(m.origin??base(v.a,shot.cast.length)),y:500-v.rise,action:leg(m)?'kick':m.action,strike:v.strike,load:v.load,side:v.side})
 const held=m.action==='grab'&&e&&!e.blocked
 Object.assign(b,{x:clamp(v.target+v.side*reaction*(held?-14:e?.force||0),38,322),action:m.defense||'idle',hit:e&&!e.blocked?reaction:0,side:-v.side})
 if(e&&!e.blocked&&grip(m)){
  if(m.action==='throw'){
   const u=clamp(dt/flight,0,1),arc=4*u*(1-u)
   b.x=throwX(v.target,v.side,dt,e.force)
   b.hit=smooth(dt/flight)*(1-smooth((dt-flight)/(.5-flight)))
   b.y-=80*arc;b.tilt=v.side*arc*33
  }else{b.y-=14*reaction;b.tilt=-v.side*12*reaction}
 }
 if(e||v.link){
  const lock=Math.max(v.link,smooth((p-.36)/.14)*(1-smooth((p-(held?.74:.55))/.12)))
  const anchor=held||v.link?[b.x-v.side*14,b.y-98]:e.point
  a.pin={point:anchor,weight:lock,leg:leg(m)}
  if(e?.blocked)b.pin={point:anchor,weight:lock,leg:false}
  if(held){
   // Keep the attacker's planted shoulder within reach while pulling.
   a.x+=(b.x-v.side*68-a.x)*smooth(dt/.11)*lock
   a.travel=a.x-(m.origin??base(v.a,shot.cast.length))
  }
 }
 return people
}
module.exports={prepare,animate,resolve,pose}
