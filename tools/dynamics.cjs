// Sequential secondary motion baked into the job manifest before partitioning.
const {local,mix,sub,unit,cross}=require('../reel/rig3d.cjs')
function dynamics(fps){
 const history=new Map(),capes=new Map(),muscles=new Map(),contacts=new Map()
 const {cloth,pond}=require('./surfaces.cjs')
 const fabric=[],impulses=[]
 let waves
 function bake(frame,location){
  frame.fabric=fabric.splice(0)
  if(['beach','river','waterfall'].includes(location)){
   waves??=pond(fps)
   frame.ripples=waves(impulses)
  }
  impulses.length=0
  return frame
 }
 function strand(key,root,length,count,wind,back){
  let chain=history.get(key)
  if(!chain){
   chain=Array.from({length:count+1},(_,j)=>{const p=[root[0],root[1]-length*j,root[2]];return {p,prev:p.slice()}})
   history.set(key,chain)
  }
  const steps=Math.ceil(60/fps),dt=1/(steps*fps),start=chain[0].p
  for(let step=1;step<=steps;step++){
   chain[0].p=mix(start,root,step/steps)
   for(let j=1;j<=count;j++){
    const v=chain[j],old=v.p
    v.p=old.map((x,k)=>x+(x-v.prev[k])*.955+[wind,-981,back][k]*dt*dt)
    v.prev=old
   }
   for(let pass=0;pass<8;pass++)for(let j=1;j<=count;j++){
    const a=chain[j-1],b=chain[j],d=sub(b.p,a.p),n=Math.hypot(...d)||1
    const offset=d.map(v=>v*(1-length/n)*(j===1?1:.5))
    if(j>1)a.p=a.p.map((x,k)=>x+offset[k])
    b.p=sub(b.p,offset)
   }
  }
  return chain.map(v=>v.p)
 }
 function actor(r,c,put){
  const {head,skull,spine,frame,w,wind,clock}=r
  const hair=parseInt((c.hair||'#262237').slice(1),16)
  const suit=parseInt((c.outfit||'#297d87').slice(1),16)
  function segment(a,b,width,depth,color,role){
   const y=unit(sub(b,a)),x=unit(cross(y,Math.abs(y[2])>.95?[1,0,0]:[0,0,1]))
   put(...mix(a,b,.5),width,Math.hypot(...sub(b,a))+1,depth,color,0,[x,y,cross(x,y)],'round',role)
  }
  if(c.hairstyle==='long')for(const side of [-1,1])for(let row=0;row<3;row++){
   const p=strand(c.id+'hair'+side+':'+row,local(head,skull,side*18,13,-12+row*6),7,6,wind*8+45*Math.sin(clock*4+row),-140)
   for(let j=1;j<p.length;j++)segment(p[j-1],p[j],7-j*.45,7,hair,'hair')
  }
  if(c.accessory==='cape'){
   if(!capes.has(c.id))capes.set(c.id,cloth(9,13,w/8,6))
   fabric.push({tint:suit,vertices:capes.get(c.id)(r,fps)})
  }else if(c.accessory==='scarf'){
   const p=strand(c.id+'cloth',local(spine,frame,-13,1,-19),9,8,wind*6+65*Math.sin(clock*3),-280*frame[2][2])
   for(let j=1;j<p.length;j++)segment(p[j-1],p[j],9,4,0xe14a35,'fabric')
  }
  for(const [i,[a,b,end]] of r.limbs.entries()){
   const key=c.id+':'+i
   if(i>=2){
    const down=end[1]<=10
    if(down&&!contacts.get(key))impulses.push([end[0],-end[2]])
    contacts.set(key,down)
   }
   const u=unit(sub(a,b)),v=unit(sub(end,b))
   const flex=(1+u.reduce((sum,x,i)=>sum+x*v[i],0))/2
   const previous=muscles.get(key)??flex
   const activation=previous+(flex-previous)*(1-Math.exp(-1/(fps*(flex>previous?.045:.105))))
   muscles.set(key,activation)
   const width=(i<2?13:16)*Math.sqrt(1/(1-.32*activation))
   const margin=.06+.14*activation
   segment(mix(a,b,margin),mix(a,b,1-margin),width,width,i<2?suit:0x38405c,'fabric')
  }
 }
 return {actor,strand,bake}
}
module.exports={dynamics}
