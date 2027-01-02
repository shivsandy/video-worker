// World units match the stage horizontally. Y is up, the camera starts at +Z.
const {staging}=require('./motion.cjs')
const {body,speechWeight}=require('./acting.cjs')
const {sin,cos,PI}=Math
function hash(s){
 let h=31
 for(const c of s)h=Math.imul(16777619,h^c.charCodeAt(0))
 return h>>>0
}
const rgb=(hex,base)=>hex?parseInt(hex.slice(1),16):base
function terrain(s){
 const boxes=[],put=(...b)=>boxes.push(b)
 const seed=hash(s.location+':'+(s.environment?.seed||0))
 const forest=/forest|garden|meadow|village|snow|river|waterfall/.test(s.location)
 const rocks=/cave|canyon|desert|beach|storm/.test(s.location)
 const indoors=/room|kitchen|office|bakery|workshop|classroom|library/.test(s.location)
 const color=forest?0x456b62:rocks?0x955c51:indoors?0x795443:0x405678
 for(let i=0;i<26;i++){
  const n=hash(seed+'-'+i),angle=i*2*PI/26
  const r=indoors?750:820+n%380,x=Math.round(r*sin(angle)),z=Math.round(r*cos(angle))
  const h=indoors?380:180+n%540
  if(forest){
   put(x,80,z,36,160,36,0x603f39)
   for(let j=0;j<4;j++){
    const w=205-j*41
    put(x,154+j*58,z,w,66,w,s.location==='snow'&&j>1?0xc9e1ed:color+j*0x09110b)
   }
  }else{
   put(x,h/2,z,indoors?230:150,h,indoors?145:170,color+(n%4)*0x09070a)
   put(x,h+7,z,166,14,184,rocks?0xd69263:0x26344e)
   if(rocks)put(x+44,h*.33,z-70,142,h*.66,140,0xb97453)
   else for(let j=0;j<5;j++){
    const w=indoors?100:20+n%70
    put(x,h*(j+1)/6,z,w,indoors?20:12,175,(n>>j)&1?0xffbd67:0x172842)
    if(!indoors)put(x,h*(j+1)/6,z,156,13,50,0x75bbce)
   }
  }
 }
 return boxes
}
function camera(s,t,people,cast){
 const u=t/s.duration,ortho=s.renderer==='2.5d',mode=s.camera
 const xs=people.map(p=>p.x-180)
 const min=xs.length?Math.min(...xs):0,max=xs.length?Math.max(...xs):0
 const focus=xs.length?(min+max)/2:0
 const close=['portrait','close','detail','reaction','shoulder'].includes(mode)
 const orbit=mode==='orbit',fixed=mode==='static'
 let angle=orbit?2*PI*u:mode==='reverse'?PI+.2:mode==='pan'?-.55+u*1.1:fixed?0:-.28+.36*u
 let x=focus,y=85,d=410+Math.max(0,max-min-140)
 const speaker=s.dialogue?.find(l=>t>=l.at&&t<l.at+l.duration)?.speaker||s.speaker
 const index=cast.findIndex(c=>c.id===speaker)
 if(close||mode==='directed'&&speaker&&!s.moves?.length&&u>.16&&u<.88){
  const k=mode==='reaction'&&xs.length>1?(index+1)%xs.length:Math.max(0,index)
  x=xs[k]??0;y=121;d=mode==='detail'?133:220
  angle=(x<0?1:-1)*(mode==='shoulder'?1.08:.48)
 }else if(mode==='wide'||s.action==='landscape')d+=165
 else if(mode==='push'||mode==='pull')d+=100*(mode==='push'?1-u:u)
 if(fixed){x=0;d=510}
 if(!close&&d>=400&&xs.length)d=Math.max(d,3.32*Math.max(...xs.map(v=>Math.abs(v-x)))+124)
 if(orbit)d=Math.max(d,420)
 if(ortho)angle=mode==='reverse'?-.32:.24
 const pitch=mode==='high'?.64:mode==='low'?-.14:orbit?.18+.1*sin(u*PI*2):.12
 const hit=s.impacts?.find(h=>t>=h.at&&t<h.at+.14)
 if(hit&&!fixed)x+=sin((t-hit.at)*120)*3
 return {x,y,d,angle,pitch,ortho}
}
function sample(s,t,base=terrain(s)){
 const cast=s.cast?.length||s.explicitCast?s.cast:[{id:'lead'}]
 const people=staging(s,t,cast.length)
 const boxes=base.slice(),put=(...b)=>boxes.push(b),shadows=[]
 const eye=s.visemes?.[Math.floor(t*(s.visemeFps||24))]
 if(s.action!=='landscape')people.forEach((p,i)=>{
  const c=cast[i],seed=hash(c.id),pose=body(p,t,seed,s.expression)
  const x=p.x-180,y=500-p.y+pose.rise,dir=p.side||1
  const walk=p.gait?.swing??0,breath=sin(3*t+seed%9)*1.6
  const hips=57-pose.drop,top=hips+49+breath,lean=pose.lean-(p.hit||0)*dir*14
  const skin=rgb(c.skin,0xe5ac82),hair=rgb(c.hair,0x262237)
  const suit=rgb(c.outfit,[0x297d87,0xb54343,0x67579c,0xbc7934][seed%4])
  const dark=0x1a2237,trim=0xffc96a,w=c.build==='stocky'?50:c.build==='slim'?34:40
  const speech=speechWeight(s,c.id,i,t)
  const yaw=s.view==='back'?PI:s.view==='left'?-1.3:s.view==='right'?1.3:(cast.length>1?dir*.68:.12)*pose.turn
  const block=(a,b,z,W,H,D,color)=>put(x+a*cos(yaw)+z*sin(yaw),y+b,z*cos(yaw)-a*sin(yaw),W,H,D,color,yaw)
  const bone=(a,b,A,B,z,width,color)=>{
   const steps=Math.max(1,Math.ceil(Math.hypot(A-a,B-b)/9))
   for(let j=0;j<=steps;j++)block(a+(A-a)*j/steps,b+(B-b)*j/steps,z,width,13,width,color)
  }
  shadows.push([x,0,34,19])
  block(lean*.5,hips+22,0,w,48,25,suit)
  block(lean,top-3,0,w+7,11,30,suit)
  const costume=s.costumes?.find(v=>v.id===c.id)
  for(const [a,b,z,n,color] of costume?.voxels||[]){
   const depth=29+Math.min(9,n)
   block(lean*.5+(a-7)*w/8,hips+41-(b-10)*4.1,(z+n/2-8)*.25,w/4,8.3,depth,color)
  }
  block(0,hips+1,0,w+1,9,27,dark)
  block(0,hips+1,15,10,7,4,trim)
  block(lean,top,1,w+2,7,31,trim)
  block(lean+6,top-14,14,6,21,3,trim)
  const head=top+25+speech*sin(t*6)*2
  block(lean,head,2,38,39,35,skin)
  block(lean,head+19,0,43,14,40,hair)
  block(lean,head+4,-15,42,30,10,hair)
  for(let j=-2;j<=2;j++)block(lean+j*8,head+13,18,8,8+(seed>>j+2&7),6,hair)
  if(c.hairstyle==='spiky')for(let j=-1;j<=1;j++)block(lean+j*13,head+27,0,8,10,16,hair)
  const open=eye?.active&&(eye.speaker?eye.speaker===c.id:i===0)?eye.open:0
  block(lean,head-10,20,10,2+open*6,2,0x672d36)
  for(const side of [-1,1]){
   const blink=(t+seed%17)%3.8<.11
   block(lean+side*9,head+1,20,6,blink?1:7,2,rgb(c.eyes,dark))
   if(!blink)block(lean+side*9+1,head+3,22,2,2,2,0xfff5ce)
   block(lean+side*9,head+8,20,10,3,2,hair)
   const forward=dir===side,extend=forward?(p.strike||0):0
   const kick=/kick/.test(p.action)?extend:0
   const step=p.gait?.feet[side<0?0:1]
   const foot=side*11+(step?.[0]??side*walk*16)+dir*58*kick
   const lift=10+(step?.[1]??Math.max(0,side*walk)*12)+kick*68
   bone(side*10,hips-6,foot,lift,side*4,15,0x38405c)
   block(foot,lift-3,side*4+4,18,14,25,dark)
   const a=lean+side*(w/2+5),b=top-8
   const reach=forward&&!kick?extend:0,gesture=side>0?speech*.65+pose.gesture:0
   const hand=a+side*(5+reach*38+gesture*15-walk*10),height=b-39+reach*43+gesture*38
   bone(a,b,hand,height,6+side*2,13,suit)
   block(hand,height,9,15,16,16,skin)
   block(a,b,5,17,16,22,suit)
  }
  if(c.accessory==='cape')for(let j=0;j<6;j++)block(lean,top-8-j*11,-18-j*3+pose.wind*j/8,w+j,12,6,suit)
 })
 for(const effect of s.effects||[])if(['smoke','fire','sparks','leaves'].includes(effect)){
  const warm=effect==='fire'||effect==='sparks'
  for(let j=0;j<24;j++){
   const u=(j*.618+t*(warm?.65:.29))%1
   const size=effect==='smoke'?13+u*26:effect==='fire'?17*(1-u):4
   put(-119+sin(j*9+u*4)*(22+u*39),u*152,-76+cos(j)*37,size,size*1.4,size,
    warm?u<.4?0xffbf50:0xff5726:effect==='smoke'?0x756779:0xf2a746)
  }
 }
 const cracks=[...(s.cracks||[]),...(s.impacts||[]).filter(h=>h.breaks&&h.at<=t).map(h=>h.point[0])]
 for(const mark of cracks)for(let j=0;j<9;j++)put(mark-180+sin(j*7)*36,2+j%5,cos(j*7)*28,8,6+j%9,9,0x463e47)
 for(const prop of s.props||[])if(!(prop.brokenAt<=t))put((prop.x??180)-180,500-(prop.y??500)+14,-28,25,28,25,0xd59750)
 for(const h of s.impacts||[]){
  const dt=t-h.at
  if(dt<0||dt>.55)continue
  for(let j=0;j<12;j++)put(h.point[0]-180+sin(j*7)*dt*136,Math.max(3,500-h.point[1]+dt*(118+j*7)-dt*dt*480),cos(j*7)*dt*112,6,6,6,j%2?0xffc368:0xa2806a)
 }
 return {boxes,shadows,camera:camera(s,t,people,cast)}
}
module.exports={sample,terrain,hash}
