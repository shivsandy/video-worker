// Compile from stage positions once. No mutable playback clock: previews,
// encoder retries and out-of-order frames must see the same scenery.
const {smooth,clamp,staging}=require('./motion.cjs')
const tones={day:[12,14,10],dusk:[12,-2,-10],night:[-33,-21,0],fire:[23,2,-12]}
function compile(shots,InputError){
 const sites=new Map(),lights=new Map()
 function check(ok,message){if(!ok)throw new InputError(message)}
 for(const shot of shots){
  const env=shot.environment??{}
  check(typeof env==='object'&&!Array.isArray(env)&&Object.keys(env).every(k=>['seed','wind','intensity','lightingEnd','switch'].includes(k)),'Unknown environment option.')
  const {seed=0,wind=0,intensity=1,lightingEnd,switch:cue}=env
  check(Number.isInteger(seed)&&seed>=0&&seed<=65535,'Environment seed must be 0–65535.')
  check(Number.isFinite(wind)&&Math.abs(wind)<=1&&Number.isFinite(intensity)&&intensity>=0&&intensity<=2,'Wind must be −1 to 1 and intensity 0 to 2.')
  check(lightingEnd===undefined||typeof lightingEnd==='string'&&Object.hasOwn(tones,lightingEnd),'Invalid ending light.')
  const key=shot.location+'/'+seed
  if(shot.lighting==null&&lights.has(key))shot.lighting=lights.get(key)
  if(lightingEnd)lights.set(key,lightingEnd)
  else if(shot.lighting)lights.set(key,shot.lighting)
  if(!sites.has(key))sites.set(key,{})
  const site=sites.get(key)
  const fixtures=Object.values(site).map(f=>({...f}))
  if(cue!==undefined){
   check(cue&&['lamp','gate'].includes(cue.kind)&&Number.isFinite(cue.at)&&cue.at>=.4&&cue.at<=shot.duration-.5,'Allow 0.4 seconds before and 0.5 seconds after a lamp or gate switch.')
   check(Object.keys(cue).every(k=>['kind','at','actor'].includes(k)),'Unknown switch property.')
   const index=shot.cast.findIndex(c=>c.id===cue.actor)
   check(index>=0&&['idle','talk','gesture','standoff'].includes(shot.action)&&!shot.interaction&&!shot.moves?.length&&!shot.keyframes?.length,'Switch needs a present, stationary actor without other movement controls.')
   const people=staging(shot,cue.at,shot.cast.length),p=people[index]
   check(!p.seated,'Stand before operating a switch.')
   const actor=shot.cast[index]
   check(!actor.sprite||['layered','cutout'].includes(actor.spriteMode),'Use a jointed character to operate switches.')
   const offset=p.x>180?-42:42
   const occupied=x=>fixtures.some(f=>f.kind!==cue.kind&&Math.abs(f.x-x)<32)
   const x=site[cue.kind]?.x??p.x+(occupied(p.x+offset)?-offset:offset)
   check(x>=10&&x<=350&&!occupied(x),'Choose another stage position for this fixture.')
   check(Math.abs(x-p.x)>=24&&Math.abs(x-p.x)<=54,'Move the actor within reach of the existing switch.')
   const item=fixtures.find(f=>f.kind===cue.kind)||{kind:cue.kind,x,on:false}
   if(!site[cue.kind])fixtures.push(item)
   item.at=cue.at;item.actor=cue.actor
   site[cue.kind]={kind:item.kind,x,on:!item.on}
  }
  if(fixtures.length)shot.fixtures=fixtures
 }
 // Establish fixtures before the first press as well as after it.
 for(const shot of shots){
  const fixtures=sites.get(shot.location+'/'+(shot.environment?.seed??0))
  for(const {kind,x} of Object.values(fixtures)){
   if(!shot.fixtures?.some(f=>f.kind===kind))(shot.fixtures??=[]).push({kind,x,on:false})
  }
 }
}
function state(f,t){
 const amount=f.at==null?0:smooth((t-f.at)/(f.kind==='gate'?.48:.12))
 return f.on?1-amount:amount
}
function reach(shot,id,t,x,side){
 const f=shot.fixtures?.find(v=>v.actor===id)
 if(!f||Math.sign(f.x-x)!==side)return 0
 return smooth((.38-Math.abs(t-f.at))/.3)
}
function random(seed){
 let s=(seed+1013904223)>>>0
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
}
const water=['river','harbor','waterfall','beach']
function backdrop(b,shot,r,e,line,poly){
 const loc=shot.location,rand=random(shot.environment?.seed||0)
 const box=(...v)=>r(b,...v),oval=(...v)=>e(b,...v)
 if(water.includes(loc)){
  // Clear generic mountain scenery beneath the waterline.
  for(let i=0;i<14;i++){
   const x=i*32-40,h=25+rand()*75
   poly(b,[[x-36,328],[x,328-h],[x+62,328]],i%2?0x465d70:0x536c77)
  }
  for(let i=0;i<13;i++)box(0,328+i*10,360,10,0x427f94-i*0x020303)
  if(loc==='harbor'){
   box(260,208,24,120,0xe4c9a2);box(260,236,24,21,0xa64442);box(260,282,24,21,0xa64442)
   box(256,192,32,20,0x26334a);box(260,195,24,11,0xffdf84)
   poly(b,[[251,192],[272,171],[293,192]],0x873f47)
   for(let x=0;x<360;x+=36){box(x,450,35,190,0x745044);box(x+2,450,2,190,0x976d54)}
   for(let y=455;y<640;y+=32)box(0,y,360,2,0x493039)
  }
  if(loc==='river'||loc==='waterfall'){
   for(let i=0;i<95;i++){
    const x=rand()*360,y=452+rand()*28
    oval(x,y,5+rand()*11,3+rand()*5,0x243e42)
    oval(x,y-3,5+rand()*8,2+rand()*4,0x577063)
    box(x,y-6,3,3,0x88a27b)
   }
   for(let i=0;i<100;i++){
    const x=rand()*360,y=490+rand()*150
    box(x,y,3+rand()*11,2,i%2?0x56765b:0x294b47)
   }
  }
  if(loc==='waterfall'){
   for(let i=0;i<18;i++){
    const x=i*22,h=98+rand()*65
    box(x,h,23,329-h,0x2c4552);
    for(let j=0;j<8;j++){
     box(x+3,h+j*19,5+rand()*12,4,0x385a5e)
     box(x+1,h+j*19,2,12,0x233944)
    }
    box(x,h,19,28,0x436956)
   }
   box(129,152,96,193,0x6098aa)
   for(let x=129;x<225;x+=5)box(x,152,3,180,rand()>.5?0x74b4c8:0x52889f)
   for(let j=0;j<12;j++)oval(121+j*10,150+rand()*4,9,5,0xc0ded9)
  }
 }
 if(loc==='canyon'||loc==='desert'){
  for(let i=0;i<9;i++){
   const x=i*49-36,h=120+rand()*130
   for(let j=0;j<9;j++)box(x-j*2,460-h+j*h/9,36+j*4,h/9+1,[0x954e44,0xb46143,0xcd8355][j%3])
  }
 }
 if(loc==='garden'||loc==='forest'){
  for(let i=0;i<22;i++){
   const x=rand()*360,y=245+rand()*135
   box(x,y,6,460-y,0x423e3c)
   for(let j=0;j<5;j++)oval(x+rand()*38-19,y-rand()*60,22,29,j%2?0x255252:0x31695c)
  }
  if(loc==='garden')for(let x=0;x<360;x+=15){
   box(x,390,7,72,0xe7c998);box(x,406,15,6,0xb89374)
   oval(x,449,18,20,0x377052);oval(x+3,439+rand()*12,5,4,rand()>.5?0xffac87:0xffe18a)
  }
 }
 if(loc==='station'){
  for(let x=0;x<360;x+=60){
   line(b,[x,204],[x+60,124],5,0x303546)
   line(b,[x,124],[x+60,204],5,0x303546)
  }
  box(0,118,360,10,0x263445);box(0,201,360,8,0x343045)
  box(0,454,360,6,0xffc960)
 }
 if(loc==='market'||loc==='village'||loc==='temple'){
  for(let x=0;x<360;x+=90){
   poly(b,[[x-8,318],[x+44,259],[x+98,318]],loc==='temple'?0x2d474e:0x914348)
   for(let j=0;j<6;j++)box(x+15*j,318,15,17,j%2?0xf6cb90:0xc35645)
   if(loc==='market'){
    box(x+3,414,83,44,0x754336)
    for(let k=0;k<12;k++)oval(x+9+k%6*13,409-Math.floor(k/6)*10,7,6,[0xc84643,0xe7a143,0x9bb048][k%3])
   }
  }
 }
}
function motion(b,shot,time,pan,r,e,line){
 const loc=shot.location,wind=shot.environment?.wind??0
 const t=time+(shot.start||0),phase=t+(shot.environment?.seed||0)*.07
 if(water.includes(loc)){
  for(let i=0;i<57;i++){
   const x=((i*73+phase*(4+i%8+wind*9)-pan*.55)%390+390)%390-20
   const y=333+i*41%113+Math.sin(phase*2+i)*2
   r(b,x,y,6+i%17,1+i%2,i%3?0x7bb9bd:0x92d6d1)
  }
  if(loc==='harbor'){
   const x=177+95*Math.sin(phase*.17)-pan*.7,y=365+3*Math.sin(t*2)
   r(b,x-26,y,54,8,0x412e42);r(b,x-20,y+8,42,4,0x242c43)
   r(b,x-12,y-15,28,15,0xe3b56e);r(b,x,y-42,2,30,0x41333d)
   for(let i=0;i<14;i++)r(b,267+Math.sin(t*4+i)*6,335+i*8,9+i*.5,2,0xe7c880)
  }
  if(loc==='waterfall'){
   for(let i=0;i<32;i++)r(b,130+i*13%91,152+(i*49+t*138)%167,3,24,0xa4dceb)
   for(let i=0;i<18;i++)e(b,124+i*6,339+Math.sin(t*6+i)*5,9,7,0xd1ebec)
  }
 }
 if(loc==='station'){
  const x=(phase*44)%940-520-pan*.5
  for(let j=0;j<3;j++){
   const a=x+j*163
   r(b,a,313,159,110,0x2b5360);r(b,a,309,159,7,0xb4d1bd)
   for(let k=0;k<4;k++)r(b,a+10+k*37,333,27,31,0xfad69a)
   r(b,a,388,159,6,0xe3a15f)
   for(const k of [24,134])e(b,a+k,425,12,12,0x192636)
  }
 }
 for(const f of shot.fixtures||[]){
  const on=state(f,time),x=f.x
  if(f.kind==='gate'){
   // Leave the opening transparent to the moving background.
   for(const side of [-1,1]){
    r(b,x+side*54-5,272,10,190,0x342636)
    r(b,x+side*54-3,277,4,178,0xb17b55)
    r(b,x+side*54-8,455,16,8,0x352b36)
   }
   if(on<1)for(let i=0;i<11;i++)r(b,x-53+i*10,280,8,178*(1-on),0x836353)
   r(b,x-63,267,126,16,0x382634)
   r(b,x-61,269,122,8,0xb49465)
   r(b,x-54,277+178*(1-on),108,5,0x50373a)
  }else{
   r(b,x-3,272,6,189,0x282638)
   if(on>.1)for(let i=0;i<8;i++)r(b,x-10+Math.sin(t*3+i)*4,468+i*6,16+i,2,0xd0a563)
   r(b,x-15,251,30,28,0x1e2535);r(b,x-11,255,22,19,on>.5?0xffdf85:0x526271)
   r(b,x-18,247,36,5,0x37293b)
  }
  if(f.kind==='gate')r(b,x-2,405,4,55,0x362d34)
  r(b,x-7,398,14,22,0x23202f);r(b,x-4,402+on*8,8,6,on>.5?0x68d8a0:0xf67a59)
 }
}
module.exports={compile,state,reach,backdrop,motion,tones,water}

// Compute only the affected scanlines. The falloff uses squared distance,
// avoiding a square root per pixel. Keep the sky above the actors darker.
const tables=new Map()
function channel(offset){
 if(!tables.has(offset))tables.set(offset,Uint8Array.from({length:256},(_,i)=>clamp(i+offset,0,255)))
 return tables.get(offset)
}
function illuminate(buffer,shot,t,scale){
 const width=360*scale,end=shot.environment?.lightingEnd
 if(end){
  const u=smooth(t/shot.duration),a=tones[shot.lighting||'dusk'],z=tones[end]
  const [dr,dg,db]=a.map((v,i)=>Math.round((z[i]-v)*u))
  const red=channel(dr),green=channel(dg),blue=channel(db)
  if(dr||dg||db)for(let j=0;j<buffer.length;j+=3){
   buffer[j]=red[buffer[j]]
   buffer[j+1]=green[buffer[j+1]]
   buffer[j+2]=blue[buffer[j+2]]
  }
 }
 for(const f of shot.fixtures||[]){
  if(f.kind!=='lamp')continue
  const power=state(f,t)
  if(!power)continue
  const center=Math.round(f.x*scale)
  for(let y=182*scale;y<510*scale;y++){
   const dy=y/scale-264,radius=(66+Math.max(0,dy)*.33)*scale
   const bright=power*Math.max(0,1-Math.abs(dy)/(dy<0?82:255))*54
   const hi=Math.min(width,Math.ceil(center+radius))
   for(let x=Math.max(0,Math.floor(center-radius));x<hi;x++){
    const value=Math.max(0,Math.floor(bright*(1-((x-center)/radius)**2)))
    const k=(y*width+x)*3
    buffer[k]=Math.min(255,buffer[k]+value)
    buffer[k+1]=Math.min(255,buffer[k+1]+value*.7)
    buffer[k+2]=Math.min(255,buffer[k+2]+value*.25)
   }
  }
 }
}
module.exports.illuminate=illuminate

// Shared by natural-language briefs, labelled scripts and simple scene drafts.
function direction(text){
 const env={}
 if(/\b(?:windy|gusts?|strong wind|gale)\b/i.test(text))env.wind=/\b(?:westward|leftward|right to left)\b/i.test(text)?-.85:.85
 if(/\b(?:heavy (?:rain|snow)|downpour|blizzard)\b/i.test(text))env.intensity=1.75
 else if(/\b(?:drizzle|light (?:rain|snow))\b/i.test(text))env.intensity=.45
 return Object.keys(env).length?{environment:env}:{}
}
module.exports.direction=direction
