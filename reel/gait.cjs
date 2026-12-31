// A route starts and finishes in double support. Sample in distance space
// so that the planted ankle stays fixed even during acceleration.
const {smooth,clamp}=require('./motion.cjs')
const lengths={short:10,regular:14,long:18}
function count(key){
 const length=lengths[key.stride]||14
 return key.from===key.to?0:Math.max(2,Math.ceil(Math.abs(key.to-key.from)/length))
}
function sample(key,x){
 const n=count(key)
 if(!n)return {feet:[[0,0],[0,0]],swing:0,bob:0}
 const step=(key.to-key.from)/n
 const d=clamp((x-key.from)/step,0,n)
 const k=Math.min(n-1,Math.floor(d)),u=d-k
 const lift=u===1?0:Math.sin(Math.PI*u)**2
 const anchor=j=>j<=0?0:j>=n-1?n:j+.5
 const feet=[0,1].map(i=>{
  if(i!==k%2)return [(anchor(k)-d)*step,0]
  const from=anchor(k-1),to=anchor(k+1)
  return [(from+(to-from)*smooth(u)-d)*step,Math.min(11,Math.abs(step)*.72)*lift]
 })
 return {feet,swing:(feet[0][0]-feet[1][0])/28,bob:lift*Math.min(3,Math.abs(step)*.22)}
}
// Invert the root's smoothstep curve once per landing for the mixer.
function contacts(key){
 const n=count(key),out=[]
 for(let j=1;j<=n;j++){
  let lo=0,hi=1
  for(let i=0;i<16;i++){
   const mid=(lo+hi)/2
   if(smooth(mid)<j/n)lo=mid
   else hi=mid
  }
  out.push(key.at+key.duration*(j===n?1:hi))
 }
 return out
}
module.exports={sample,contacts}
