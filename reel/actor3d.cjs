const {rig,axes,local,sub,unit,mix,cross}=require('./rig3d.cjs')
const {sin,hypot}=Math
const rgb=(hex,base)=>hex?parseInt(hex.slice(1),16):base
const dark=0x172036,trim=0xffc96a
function actor(s,t,cast,people,i,seed,emit){
 const put=(...args)=>{
  if(s.renderer!=='stylized3d')args=args.slice(0,9)
  while(args.at(-1)===undefined)args.pop()
  emit(...args)
 }
 const c=cast[i],p=people[i]
 const r=rig(s,t,cast,people,i,seed)
 const {hip,spine,head,frame,skull,w,face,gaze,wind,clock,dir}=r
 const skin=rgb(c.skin,0xe5ac82),hair=rgb(c.hair,0x262237)
 const suit=rgb(c.outfit,[0x297d87,0xb54343,0x67579c,0xbc7934][seed%4])
 const block=(o,m,x,y,z,W,H,D,color,shape)=>put(...local(o,m,x,y,z),W,H,D,color,0,m,shape)
 const chest=(...args)=>block(spine,frame,...args)
 const facial=(x,y,z,W,H,D,color,shape)=>{
  if(!s.secondary)return block(head,skull,x,y,z,W,H,D,color,shape)
  const role=color===skin?'skin':color===hair?'hair':'solid'
  put(...local(head,skull,x,y,z),W,H,D,color,0,skull,shape||'round',role)
 }
 const bone=(a,b,width,color)=>{
  const delta=sub(b,a),Y=unit(delta),X=unit(cross(Y,Math.abs(Y[2])>.95?[1,0,0]:[0,0,1]))
  put(...mix(a,b,.5),width,hypot(...delta)+2,width,color,0,[X,Y,cross(X,Y)],'round')
 }
 chest(0,-22,0,w,46,25,suit,'round')
 chest(0,-2,0,w+6,10,28,suit)
 block(hip,frame,0,1,0,w+1,9,27,dark)
 block(hip,frame,0,1,15,10,7,4,trim)
 const costume=s.costumes?.find(v=>v.id===c.id)
 for(const [a,b,z,n,color] of costume?.voxels||[]){
  chest((a-7)*w/8,-5-(b-10)*4.1,(z+n/2-8)*.25,w/4,8.3,29+Math.min(9,n),color)
 }
 if(c.accessory==='apron')chest(0,-25,15,w-6,36,4,0xe7dfc7)
 if(c.accessory==='vest')for(const side of [-1,1])chest(side*12,-18,14,13,32,6,dark)
 chest(0,2,1,w+2,6,31,c.accessory==='scarf'?0xe14a35:trim)
 chest(6,-10,14,5,19,3,trim)
 facial(0,0,1,38,38,35,skin,'head')
 if(s.secondary){
  facial(0,-4,19,4,6,5,skin)
  for(const side of [-1,1])facial(side*18,-2,0,6,10,6,skin)
  block(spine,frame,0,6,0,16,15,15,skin,'round')
 }
 facial(0,19,0,42,13,40,hair,'round')
 facial(0,5,-15,42,30,10,hair,'round')
 for(let j=-2;j<=2;j++)facial(j*8,13,18,8,8+((seed>>(j+2))&7),6,hair)
 if(c.hairstyle==='spiky')for(let j=-1;j<=1;j++)facial(j*13+wind*.22,27,0,8,10,16,hair)
 if(c.accessory==='cap'){
  facial(0,24,0,44,11,42,suit)
  facial(0,19,19,44,4,21,suit)
 }
 const sad=['sad','fear','exhausted'].includes(face),angry=['angry','determined'].includes(face)
 const surprise=['surprised','fear'].includes(face),happy=face==='happy'
 const opening=r.active&&r.mouth.shape!=='closed'?r.mouth.open:0
 const lipWidth=r.mouth?.shape==='round'&&opening?6:r.mouth?.shape==='wide'&&opening?15:11
 facial(0,-11,19,lipWidth,2+opening*8,2,0x642a36)
 facial(0,-17-opening*2,12,23,5,12,skin)
 if(opening>.48&&r.mouth.shape!=='round')facial(0,-10+opening*3,20,lipWidth-2,2,2,0xffe9cf)
 const blink=(clock+seed%37*.39)%(3.1+(seed%9)*.18)<.105
 for(const side of [-1,1]){
  const eyeH=blink?1:surprise?10:angry||face==='exhausted'?5:8
  facial(side*9,1,19,10,eyeH,2,blink?dark:0xfff0d9)
  if(!blink){
   facial(side*9+gaze*1.6,1,20,5,eyeH,2,rgb(c.eyes,dark))
   facial(side*9+gaze*1.6-1,3,21,2,2,2,0xfff6dc)
  }
  const brow=9+(surprise?3:angry?-2:face==='confused'?side*2:0)
  facial(side*11,brow,20,6,2,2,hair)
  facial(side*6,brow+(sad?2:angry?-2:0),20,5,2,2,hair)
  if(!opening&&(happy||sad))facial(side*6,happy?-10:-12,19,3,2,2,0x642a36)
  if(!s.secondary&&c.hairstyle==='long')for(let j=0;j<4;j++)facial(side*19+wind*j*.17,6-j*10,-8-j*2,7,12,15,hair)
 }
 const damage=(Object.hasOwn(s.wear||{},c.id)?s.wear[c.id]:0)+(s.contacts||[]).filter(e=>!e.blocked&&e.target===c.id&&e.at<=t).length
 if(damage)facial(-12,-6,19,Math.min(8,damage*3),2,2,0x933c39)
 for(const [j,[root,mid,end]] of r.limbs.entries()){
  const leg=j>=2,width=leg?15:12
  bone(root,mid,width,leg?0x38405c:suit)
  bone(mid,end,width-1,leg?0x303854:c.style==='power'?dark:suit)
  put(...mid,width+1,width+1,width+1,leg?0x394462:suit,0,undefined,'round')
  if(leg)block(end,axes(p.action==='kick'?dir*.85:dir*.29),0,-1,3,17,14,24,dark,'round')
  else{
   put(...root,16,16,18,suit,0,frame)
   put(...end,14,15,15,skin,0,frame,'round')
   put(...mix(mid,end,.72),14,6,15,c.style==='swift'?trim:dark,0,frame)
   if(r.talk>.15&&p.action!=='block'&&!p.strike)
    for(let f=-1;f<=1;f++)block(end,frame,f*4,-8,3+sin(clock*5+f),3,6+f,5,skin)
  }
 }
 if(!s.secondary&&['cape','scarf'].includes(c.accessory)){
  const cape=c.accessory==='cape'
  for(let j=0;j<8;j++){
   const drift=wind*j*.12+sin(t*5-j*.63)*j*.6
   chest((cape?0:-13)+drift,-j*9,-18-j*3.2-Math.abs(drift),cape?w+j:9,11,6,cape?suit:0xe14a35)
  }
 }
 s.secondary?.actor(r,c,put)
 return r
}
module.exports={actor}
