// Sequential secondary motion baked into the job manifest before partitioning.
const {local,mix,sub,unit,cross}=require('../reel/rig3d.cjs')
function dynamics(fps){
 const history=new Map()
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
  if(['cape','scarf'].includes(c.accessory)){
   const cape=c.accessory==='cape',columns=cape?8:1
   for(let k=0;k<columns;k++){
    const root=local(spine,frame,cape?((k+.5)/columns-.5)*w:-13,1,-19)
    const p=strand(c.id+'cloth'+k,root,9,8,wind*6+65*Math.sin(clock*3+k*.2),-280*frame[2][2])
    for(let j=1;j<p.length;j++)segment(p[j-1],p[j],cape?w/columns+2:9,4,cape?suit:0xe14a35,'fabric')
   }
  }
  for(const [a,b,c] of r.limbs.slice(0,2)){
   const u=unit(sub(a,b)),v=unit(sub(c,b))
   const flex=(1+u.reduce((sum,x,i)=>sum+x*v[i],0))/2
   segment(mix(a,b,.15),mix(a,b,.85),13+4*flex,13+4*flex,suit,'fabric')
  }
 }
 return {actor,strand}
}
module.exports={dynamics}
