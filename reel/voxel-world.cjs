// World units match the stage horizontally. Y is up, the camera starts at +Z.
const {staging}=require('./motion.cjs')
const {actor}=require('./actor3d.cjs')
const {sin,cos,PI}=Math
function hash(s){
 let h=31
 for(const c of s)h=Math.imul(16777619,h^c.charCodeAt(0))
 return h>>>0
}
function terrain(s){
 const boxes=[],put=(...b)=>boxes.push(b)
 const stylized=s.renderer==='stylized3d'
 const seed=hash(s.location+':'+(s.environment?.seed||0))
 const forest=/forest|garden|meadow|village|snow|river|waterfall/.test(s.location)
 const rocks=/cave|canyon|desert|beach|storm/.test(s.location)
 const indoors=/room|kitchen|office|bakery|workshop|classroom|library/.test(s.location)
 const color=forest?0x456b62:rocks?0x955c51:indoors?0x795443:0x405678
 for(let i=0;i<26;i++){
  const n=hash(seed+'-'+i),angle=i*2*PI/26
  const r=indoors?750:820+n%380,x=Math.round(r*sin(angle)),z=Math.round(r*cos(angle))
  const h=indoors?380:180+n%540
  if(stylized&&s.location==='beach'){
   // Low banks, open horizon and irregular groups of tide-worn stones.
   if(z<0&&Math.abs(x)<620)continue
   put(x,0,z,480,55,420,0xd3ac7a,angle,null,'round')
   const rise=40+n%155
   for(let j=0;j<3;j++){
    const scale=1-j*.27
    put(x+(j-1)*99,rise*scale*.28,z-j*55,180*scale,rise*scale,133*scale,
     [0x526575,0x70838c,0x87938d][j],angle+j*.84,null,'round')
   }
   continue
  }
  if(forest){
   put(x,80,z,36,160,36,0x603f39)
   for(let j=0;j<4;j++){
    const w=205-j*41
    put(x,154+j*58,z,w,66,w,s.location==='snow'&&j>1?0xc9e1ed:color+j*0x09110b,...(stylized?[0,null,'round']:[]))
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
 if(mode==='dolly')d+=90*(1-u)
 if(mode==='crane')y+=45*u
 if(ortho)angle=mode==='reverse'?-.32:.24
 const pitch=mode==='crane'?-.05+.45*u:mode==='high'?.64:mode==='low'?-.14:orbit?.18+.1*sin(u*PI*2):.12
 const hit=s.impacts?.find(h=>t>=h.at&&t<h.at+.14)
 if(hit&&!fixed)x+=sin((t-hit.at)*120)*3
 return {x,y,d,angle,pitch,ortho,lens:s.cinema?.lens??1,focus:s.cinema?.focus??1,light:s.cinema?.light??1}
}
function sample(s,t,base=terrain(s)){
 const cast=s.cast?.length||s.explicitCast?s.cast:[{id:'lead'}]
 const people=staging(s,t,cast.length)
 const boxes=base.slice(),put=(...b)=>boxes.push(b),shadows=[]
 if(s.action!=='landscape')people.forEach((p,i)=>{
  shadows.push([p.x-180,0,34,19])
  actor(s,t,cast,people,i,hash(cast[i].id),put)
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
  if(h.ability)for(let j=0;j<16;j++){
   const a=j*PI/8,r=dt*190
   if(h.ability==='shockwave')put(h.point[0]-180+cos(a)*r,6,sin(a)*r,8,6,8,0xffe8ac)
   else put(h.point[0]-180+cos(a)*r*.65,500-h.point[1]+sin(a)*r*.65+(h.ability==='flame'?dt*130:0),sin(a*3)*14,4,10,5,h.ability==='flame'?0xff7232:0x9efcff)
  }
  for(let j=0;j<12;j++)put(h.point[0]-180+sin(j*7)*dt*136,Math.max(3,500-h.point[1]+dt*(118+j*7)-dt*dt*480),cos(j*7)*dt*112,6,6,6,j%2?0xffc368:0xa2806a)
 }
 return {boxes,shadows,camera:camera(s,t,people,cast)}
}
module.exports={sample,terrain,hash}
