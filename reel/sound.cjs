const {staging}=require('./motion.cjs')
// Follow the same distance-based stride as the foot poses.
function steps(shot){
 if(!shot.procedural)return []
 if(shot.marks?.length){
  const {contacts}=require('./gait.cjs')
  const times=shot.marks.flatMap(track=>track.keys.flatMap(contacts))
  return [...new Set(times.map(t=>Math.min(t,Math.max(0,shot.duration-.04))))].sort((a,b)=>a-b)
 }
 const times=[]
 let last
 for(let f=0;f<shot.duration*24;f++){
  const people=staging(shot,f/24,shot.cast?.length||2)
  const feet=people.map(p=>['walk','run','dash','sprint'].includes(p.action)?Math.floor(p.travel/20):null)
  if(last&&feet.some((v,i)=>v!=null&&last[i]!=null&&v!==last[i]))times.push(f/24)
  last=feet
 }
 return times
}
function ambience(shot){
 const effects=new Set(shot.effects),foot=steps(shot)
 const strength=shot.environment?.intensity??1
 const surf=['beach','river','waterfall','harbor'].includes(shot.location)
 const breeze=Math.abs(shot.environment?.wind||0)
 const power=shot.action==='transform'||effects.has('sparks')
 let i=0,step=-1
 return (u,noise,low)=>{
  if(u>=foot[i])step=foot[i++]
  const d=u-step
  let fx=d<.16?(.12*noise+.18*Math.sin(600*d))*Math.exp(-30*d):0
  if(surf)fx+=(.08*low+.012*noise)*(.7+.25*Math.sin((u+(shot.start||0))*1.7))
  if(breeze)fx+=breeze*low*.075
  if(effects.has('rain'))fx+=strength*(.027*noise+.09*low)
  if(effects.has('snow')||effects.has('fog'))fx+=strength*.09*low*(1+.6*Math.sin(u*2))
  if(strength&&effects.has('fire'))fx+=.15*low+(noise>.998?.14:0)
  const t=(u+(shot.start||0))%(97/24)
  if(strength&&effects.has('lightning'))fx+=(low+.13*Math.sin(290*t))*Math.exp(-3*t)
  if(power)fx+=.09*Math.sin(700*u+390*u*u)*Math.sin(Math.PI*Math.min(u/1.6,1))
  return fx
 }
}
// 10 ms look-ahead blocks, fast attack and slower release.
function duck(samples){
 const gains=new Float32Array(Math.ceil(samples.length/480))
 let gain=1
 for(let i=0;i<gains.length;i++){
  let energy=0
  for(let j=i*480;j<Math.min(samples.length,i*480+480);j++)energy+=samples[j]**2
  const target=energy>.012?.22:1
  gain+=(target-gain)*(target<gain?.55:.035)
  gains[i]=gain
 }
 return gains
}
function normalize(samples,target,ceiling){
 let sum=0,n=0,peak=0
 for(const s of samples){
  peak=Math.max(peak,Math.abs(s))
  if(Math.abs(s)>.003){sum+=s*s;n++}
 }
 if(!n)return
 const gain=Math.min(4,ceiling/peak,target/Math.sqrt(sum/n))
 for(let i=0;i<samples.length;i++)samples[i]*=gain
}
module.exports={steps,ambience,duck,normalize}
