// Deterministic layered pixel scene at the native artwork resolution.
const world=require('./environment.cjs')
const physics=require('./physics.cjs')
const cutout=require('./cutout.cjs')
const reference=require('./reference.cjs')
const director=require('./director.cjs')
const lighting=require('./lighting.cjs')
const acting=require('./acting.cjs')
const visual=require('./visual.cjs')
const {grip,stride,decorate}=require('./stage.cjs')
const W=360,H=640
const {ik,smooth,interpolate,staging,impactTimes,clamp,expressionAt}=require('./motion.cjs')
const shade=(c,n)=>[16,8,0].reduce((v,s)=>v|(clamp((c>>s&255)+n,0,255)<<s),0)
const hash=(s)=>[...s].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,13)
// Keep all story coordinates in 360x640 units, rasterize curves at the output grid.
function renderer(scale){
const widthPx=W*scale,heightPx=H*scale
function rect(b,x,y,w,h,c){
 x*=scale;y*=scale;w*=scale;h*=scale
 const x1=clamp(Math.floor(x),0,widthPx),x2=clamp(Math.ceil(x+w),0,widthPx),y1=clamp(Math.floor(y),0,heightPx),y2=clamp(Math.ceil(y+h),0,heightPx)
 for(let j=y1;j<y2;j++)for(let i=x1;i<x2;i++){let k=(j*widthPx+i)*3;b[k]=c>>16;b[k+1]=c>>8&255;b[k+2]=c&255}
}
function poly(b,points,c){
 const ys=points.map(p=>p[1])
 for(let y=Math.max(0,Math.floor(Math.min(...ys)));y<=Math.min(H-1,Math.ceil(Math.max(...ys)));y+=1/scale){
  const xs=[];for(let i=0;i<points.length;i++){const a=points[i],d=points[(i+1)%points.length];if((a[1]<=y&&d[1]>y)||(d[1]<=y&&a[1]>y))xs.push(a[0]+(y-a[1])*(d[0]-a[0])/(d[1]-a[1]))}
  xs.sort((a,b)=>a-b);for(let i=0;i+1<xs.length;i+=2)rect(b,xs[i],y,xs[i+1]-xs[i],1/scale,c)
 }
}
function ellipse(b,x,y,rx,ry,c){
 for(let j=-Math.ceil(ry);j<=ry;j+=1/scale){const hw=rx*Math.sqrt(Math.max(0,1-(j/ry)**2));rect(b,x-hw,y+j,2*hw,1/scale,c)}
}
function segment(b,a,d,width,c){
 const dx=d[0]-a[0],dy=d[1]-a[1],len=Math.hypot(dx,dy)||1,nx=-dy/len*width/2,ny=dx/len*width/2
 poly(b,[[a[0]+nx,a[1]+ny],[d[0]+nx,d[1]+ny],[d[0]-nx,d[1]-ny],[a[0]-nx,a[1]-ny]],c)
 ellipse(b,d[0],d[1],width/2,width/2,c)
}
function environment(shot){
 const bg=Buffer.alloc(widthPx*heightPx*3),loc=shot.location||'city',seed=hash(loc)+(shot.environment?.seed||0)
 const rnd=i=>((Math.imul(seed+i,1664525)+1013904223)>>>0)%1000/1000
 const room=['room','kitchen','library','workshop','classroom','bakery','office'].includes(loc),city=['rooftop','city','street','storm','commission','foundation','marble','dome','inlay','taj'].includes(loc)
 const colors={river:[0x7fadc3,0x365a4c],waterfall:[0x7796a9,0x395e52],canyon:[0xe39864,0x9e5236],garden:[0x89aebb,0x407351],forest:[0x567b8b,0x293e36],meadow:[0x92b2c3,0x507044],snow:[0xa7c9d4,0xc2d6df],desert:[0xe1a16c,0xa26a49],beach:[0x76b4cb,0xc0a37c],cave:[0x24243a,0x48404a]}
 const [sky,ground]=colors[loc]||[room?0x766478:0x344c74,room?0x66554d:0x424756]
 const tint={day:20,dusk:0,night:-24,fire:-8}[shot.lighting||'dusk']
 for(let y=0;y<H;y++)rect(bg,0,y,W,1,shade(y<460?sky:ground,tint+(y<460?Math.floor(y/22):0)))
 if(!room&&loc!=='cave'){ellipse(bg,272,116,34,34,shade(0xffcf94,tint));for(let i=0;i<10;i++)rect(bg,rnd(i)*W,50+rnd(i+11)*200,35+rnd(i+15)*70,3,shade(sky,35))}
 const mid=[]
 if(room){
  for(let x=0;x<W;x+=48){rect(bg,x,0,2,460,shade(sky,-13))}
  rect(bg,18,155,136,183,0x42384f);rect(bg,25,162,122,169,0x7facc1);rect(bg,84,162,5,169,0x42384f);rect(bg,25,240,122,5,0x42384f)
  rect(bg,193,341,160,14,0x9a8065);rect(bg,204,355,138,102,0x655044)
  for(let i=0;i<3;i++){rect(bg,211+i*43,365,36,78,0x896c59);rect(bg,238+i*43,385,4,12,0xd8c2a1)}
  if(loc==='kitchen'){rect(bg,219,310,39,31,0xb9a8a1);rect(bg,215,304,47,8,0x403d45);rect(bg,280,325,49,14,0x2c2d39)}
  else {rect(bg,228,292,72,42,0x473d50);rect(bg,235,299,58,28,0x7196a3)}
 }else if(city){
  for(let i=0;i<11;i++){const x=i*43-40,h=80+rnd(i)*235;rect(bg,x,460-h,40,h,shade(sky,-22));mid.push({x,h,w:33+rnd(i+20)*14})}
 }else if(loc==='cave'){
  for(let i=0;i<13;i++){const x=i*32,h=60+rnd(i)*210;poly(bg,[[x-23,0],[x+32,0],[x+8,h]],shade(sky,-17));poly(bg,[[x-12,460],[x+30,460],[x,370-rnd(i+6)*70]],shade(ground,-27))}
 }else if(!world.water.includes(loc)){
  for(let i=0;i<9;i++){const x=i*55-60,h=80+rnd(i)*185;poly(bg,[[x,460],[x+45,460-h],[x+110,460]],shade(ground,-12))}
  if(loc==='forest'||loc==='snow')for(let i=0;i<7;i++)mid.push({x:i*65-25,h:120+rnd(i)*120,w:50})
  
 }
 for(let i=0;i<180;i++){const y=465+rnd(i+90)*175,x=rnd(i+14)*W;rect(bg,x,y,2+(y-460)/25,1,shade(ground,(i%2?1:-1)*18))}
 if(room)for(let i=0;i<5;i++){
  const h=10+Math.floor(rnd(44+i)*17)
  rect(bg,206+i*9,341-h,7,h,shade(0x745675,Math.floor(rnd(32+i)*58)))
 }
 const monument=['commission','foundation','marble','dome','inlay','taj'].indexOf(loc)
 if(monument>=0){
  const marble=shade(0xe6ddd1,tint),shadow=shade(marble,-52)
  rect(bg,28,413,304,32,shadow)
  if(monument>0)rect(bg,33,399,294,18,marble)
  if(monument>1){
   for(const x of [51,309]){
    rect(bg,x-8,225,16,174,marble)
    ellipse(bg,x,225,12,14,shadow)
    for(let i=0;i<3;i++)rect(bg,x-12,241+50*i,24,5,shadow)
   }
   rect(bg,85,301,190,98,marble)
   for(let i=0;i<5;i++){
    const x=110+i*35,y=i===2?339:354
    ellipse(bg,x,y,13,20,shadow)
    rect(bg,x-13,y,26,399-y,shadow)
   }
  }
  if(monument>2){
   ellipse(bg,180,265,58,56,marble)
   poly(bg,[[145,228],[180,190],[215,228]],marble)
   rect(bg,178,178,4,20,0xb88a42)
  }
  if(monument>3)for(let i=0;i<20;i++)rect(bg,92+i*9,310,4,5,0x517b86)
  if(monument===5)poly(bg,[[163,446],[197,446],[243,640],[117,640]],0x669eaf)
 }
 decorate(bg,shot,rect,ellipse,segment)
 world.backdrop(bg,shot,rect,ellipse,segment,poly)
 return {bg,mid,room,city,ground}
}
function person(b,p,ch,t,shot,index){
 const stable=hash(ch.id||String(index)),fallback=stable%2?0x324f78:0x883e54,skin=ch.skin?parseInt(ch.skin.slice(1),16):0xe2aa89,cloth=ch.outfit?parseInt(ch.outfit.slice(1),16):fallback,hair=ch.hair?parseInt(ch.hair.slice(1),16):0x161d2d,eyes=ch.eyes?parseInt(ch.eyes.slice(1),16):0xedd6b5
 const profile=shot.view==='left'||shot.view==='right',dir=shot.view==='left'?-1:1
 const task=shot.interaction?.actor===ch.id?shot.interaction:null
 const ready=shot.action==='standoff'||shot.contacts?.length>0
 const fighting=ready||!!p.pin||p.action==='standoff'||p.action==='block'
 const width=(profile?.72:fighting?.85:1)*({slim:18,athletic:24,stocky:29}[ch.build]||22)
 const walk=['walk','run','dash','sprint'].includes(p.action)||Math.abs(p.travel||0)>.1&&p.strike<.25,cycle=(p.travel||0)*Math.PI/20,step=p.gait?.swing??(walk?Math.sin(cycle):0)
 const x=p.x-(p.hit||0)*p.side*10
 const cue=shot.dialogue?.find(d=>t>=d.at&&t<d.at+d.duration)
 const mouth=shot.visemes?.[Math.min(shot.visemes.length-1,Math.round(t*(shot.visemeFps||24)))]
 const speaking=mouth&&(mouth.speaker?mouth.speaker===ch.id:index===0)
 const talking=mouth?speaking&&mouth.active:cue?cue.speaker===ch.id:shot.speaker?shot.speaker===ch.id:p.action==='talk'&&index===0
 const listening=mouth?.active&&!speaking
 const emotion=speaking&&mouth.active&&mouth.face&&mouth.face!=='neutral'?mouth.face:expressionAt(shot,ch.id,t,p.hit?'fear':['punch','kick','clash','finisher','transform'].includes(p.action)?'angry':'neutral')
 const pose=acting.body(p,t,stable,emotion)
 const jump=pose.rise,y=p.y-jump
 const speech=acting.speechWeight(shot,ch.id,index,t)
 const nod=listening?Math.sin(t*4+stable)*1.7:speech*Math.sin(t*6)*1.2+(emotion==='sad'?3:emotion==='surprised'?-2:0)
 const breath=Math.sin(t*3+stable%4)*1.5+(p.load||0)*8
 const damage=(shot.wear?.[ch.id]||0)+(shot.contacts||[]).filter(e=>e.at<=t&&!e.blocked&&e.target===ch.id).length
 const reach=p.gait?Math.max(Math.abs(p.gait.feet[0][0]),Math.abs(p.gait.feet[1][0])):0
 const extension=fighting?0:(1-Math.max(pose.seat,pose.fall))*Math.min(3.6,Math.sqrt(58**2-reach**2)-54)
 const hip=[x,y-54-extension+(p.gait?.bob??Math.abs(step)*3)+pose.drop],shoulder=[x+pose.lean+(p.tilt||0)+p.side*(p.strike*13-(p.load||0)*7+(p.action==='dodge'?-12*p.blend:0)),hip[1]-48+breath+pose.slump*6+pose.fall*16]
 const head=[shoulder[0]+(fighting?p.side*4:0)+(emotion==='confused'?4:0)+p.side*(pose.turn-1)*4+(listening?p.gaze*1.5:0),shoulder[1]-24+nod]
 const lamp=shot.fixtures?.find(f=>f.kind==='lamp')
 const light=lamp?world.state(lamp,t):0
 const shadow=light?clamp((p.x-lamp.x)*.45,-30,30)*light:shot.lighting==='fire'?Math.sin(t*6)*9:shot.lighting==='day'?-15:8
 ellipse(b,p.x+shadow,503,31+light*9+jump*.12,6,0x242633)
 const artwork=ch.spriteMode==='cutout'?cutout.extract(ch):ch.sprite&&ch.spriteMode==='layered'?reference.layers(ch):null
 if(ch.sprite&&!artwork)return visual.sprite(b,ch,{...p,y},t,rect)
 acting.fabric(b,ch,shoulder,head,p.side,pose.wind+(shot.environment?.wind||0)*13,cloth,hair,shade,poly,segment)
 const tracks=reference.joints(shot,ch.id)
 const chain=(root,target,l1,l2,bend,c,w,idx)=>{
  const pin=p.pin&&bend===p.side&&p.pin.leg===(idx>=4)?p.pin:null
  if(pin)target=target.map((value,i)=>value+(pin.point[i]-value)*pin.weight)
  const custom=tracks?.[idx/2]
  const weight=custom?.length?smooth(Math.min(t-custom[0].time+.15,custom.at(-1).time-t+.15)/.15):0
  const influence=weight*(1-(pin?.weight||0))
  // IK bend is the perpendicular sign, opposite the limb side for downward limbs.
  const reach=idx<4&&!pin&&((p.hand&&bend===p.side)||(task&&bend===dir))
  let [mid,end]=ik(root,target,l1,l2,reach?bend:-bend)
  if(influence){
   const angles=interpolate(custom,t)
   // Blend angularly on the shortest arc. Cartesian interpolation
   // shortens the bones at intermediate keyframes.
   const blend=(from,to)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*influence
   const a=blend(Math.atan2(mid[0]-root[0],mid[1]-root[1]),angles[idx])
   const d=blend(Math.atan2(end[0]-mid[0],end[1]-mid[1]),angles[idx]+angles[idx+1])
   mid=[root[0]+Math.sin(a)*l1,root[1]+Math.cos(a)*l1]
   end=[mid[0]+Math.sin(d)*l2,mid[1]+Math.cos(d)*l2]
  }
  segment(b,root,mid,w+4,shade(c,-45));segment(b,mid,end,w+3,shade(c,-45));segment(b,root,mid,w,c);segment(b,mid,end,w,shade(c,-13))
  if(artwork?.limbs){
   const [upper,lower]=artwork.limbs[idx/2]
   cutout.bone(b,upper,root,mid,rect)
   cutout.bone(b,lower,mid,end,rect)
  }
  return end
 }
 for(let i of [-1,1]){
  const root=[hip[0]+i*9,hip[1]]
  const kick=p.action==='kick'&&i===p.side?p.strike:0
  const [dx,dy]=p.gait?.feet[i===-1?0:1]??(walk?stride(p.travel||0,i):[0,0])
  const foot=[root[0]+dx+(fighting?i*6*(1-kick):0)+i*pose.tuck*8+p.side*(kick*58+pose.seat*27-pose.fall*24),y-dy*(1+pose.rush*.45)-kick*74-pose.tuck*(i===p.side?25:14)]
  const end=chain(root,foot,29,29,i,shade(cloth,-32),12,i===-1?4:6)
  rect(b,end[0]-7,end[1]-3,19,7,0x202432);rect(b,end[0]-7,end[1]+3,19,2,0x777987)
  if(artwork?.boots)reference.paint(b,artwork.boots[i<0?0:1],[end[0],end[1]-3],[end[0],end[1]+4],7,1,rect)
 }
 const outline=shade(cloth,-46)
 poly(b,[[shoulder[0]-width,shoulder[1]-5],[shoulder[0]+width,shoulder[1]-5],[hip[0]+15,hip[1]+4],[hip[0]-15,hip[1]+4]],outline)
 poly(b,[[shoulder[0]-width+3,shoulder[1]],[shoulder[0]+width-3,shoulder[1]],[hip[0]+12,hip[1]],[hip[0]-12,hip[1]]],cloth)
 segment(b,[shoulder[0]-width+7,shoulder[1]+4],[hip[0]-6,hip[1]-4],5,shade(cloth,28))
 rect(b,hip[0]-14,hip[1]-4,28,5,0x292b38)
 const accent=shade(cloth,45)
 for(const side of [-1,1]){
  segment(b,[x,shoulder[1]+18],[shoulder[0]+side*12,shoulder[1]+3],4,shade(cloth,58))
  segment(b,[x+side*7,hip[1]-8],[x+side*13,hip[1]-21],3,shade(cloth,-26))
 }
 rect(b,x-4,hip[1]-4,8,6,0xdcb56e)
 rect(b,x-2,hip[1]-3,4,3,outline)
 for(let j=0;j<4;j++)rect(b,x-9,hip[1]-37+j*8,3,3,accent)
 if(ch.trim!=null)segment(b,[hip[0]-11,hip[1]-5],[hip[0]+11,hip[1]-5],4,ch.trim)
 if(artwork)reference.paint(b,artwork.chest,[shoulder[0],shoulder[1]+5],[x,hip[1]-6],32,p.side,rect)
 if(ch.accessory==='apron'||ch.accessory==='vest'){
  const c=ch.accessory==='apron'?0xd3ac74:0x433248
  rect(b,x-13,hip[1]-39,26,42,c);rect(b,x-9,hip[1]-18,18,11,shade(c,-35))
  rect(b,x-9,hip[1]-18,18,2,shade(c,24))
 }
 if(ch.accessory==='scarf'){
  rect(b,x-16,shoulder[1]-6,32,9,0xb7473a)
  segment(b,[x-15,shoulder[1]],[x-35,shoulder[1]+12+6*Math.sin(t*5)],6,0xdc6040)
 }
 for(let i of [-1,1]){
  const root=[shoulder[0]+i*width,shoulder[1]+3]
  const gesture=speech?Math.sin(t*4+i+stable%5)*10*speech:p.action==='transform'?Math.sin(t*3)*12:0
  const active=i===p.side&&p.action!=='kick'
  const guard=['block','standoff','clash','punch','finisher','kick','throw','grab'].includes(p.action)
  const target=[root[0]+i*(guard?8:5)+p.side*(active?p.strike*55:0)+gesture,root[1]+(p.action==='transform'?-23:guard?4:46)-(active?p.strike*4:0)+(walk?i*step*9:0)]
  if((speech||pose.gesture)&&!guard&&i===p.side){target[1]-=(pose.gesture||speech)*(25+12*Math.sin(t*3+stable));target[0]+=p.side*18*(pose.gesture||speech)}
  if(walk&&!guard)target[0]-=i*step*(12+pose.rush*10)
  if(pose.tuck){target[1]-=pose.tuck*51;target[0]+=i*pose.tuck*21}
  if(p.action==='fly')target[1]-=68*Math.sin(Math.PI*p.phase)
  if(fighting&&guard&&p.action!=='block'){
   const rear=i!==p.side
   target[0]+=(rear?p.side*19:p.side*6)*(1-p.strike)
   target[1]-=(rear?17:10)*(1-p.strike)
  }
  if(p.action==='block'){target[1]-=22;target[0]=x+p.side*28+i*5}
  if(shot.moves&&p.action!=='standoff'&&(p.action!=='idle'||ready)){
   const rear=i!==p.side
   const guardX=root[0]+i*(ready?8:5)+(ready?p.side*(rear?19:6):0)
   const guardY=root[1]+(ready?4-(rear?17:10):46)
   target[0]=guardX+(target[0]-guardX)*p.blend
   target[1]=guardY+(target[1]-guardY)*p.blend
  }
  if(walk&&guard&&!talking)target[0]-=step*i*10
  if(task&&i===dir){
   const [gx,gy]=grip(task.kind,t,shot.duration)
   target[0]=x+dir*gx;target[1]=root[1]+gy
  }
  const press=world.reach(shot,ch.id,t,x,i)
  if(press){
   const fixture=shot.fixtures.find(f=>f.actor===ch.id)
   target[0]+=(fixture.x-target[0])*press
   target[1]+=(409-target[1])*press
  }
  if(p.hand&&i===p.side)for(let k=0;k<2;k++)target[k]+=(p.hand[k]-target[k])*p.hand[2]
  const end=chain(root,target,24,24,i,skin,10,i===-1?0:2)
  if(!artwork?.limbs)segment(b,root,[root[0]+(end[0]-root[0])*.27,root[1]+(end[1]-root[1])*.27],14,shade(cloth,-8))
  if(task&&i===dir){
   const [hx,hy]=end,u=t/shot.duration
   const draw=(id,x,y)=>require('./assets.cjs').drawProps(b,{props:[{id,x,y}]},t,rect,true)
   if(task.kind==='stir'){
    draw(task.prop,x,443);segment(b,end,[x+8*Math.sin(t*5),427],4,0xb7804c)
   }else if(task.kind==='crack'&&u>.45){
    for(const sign of [-1,1])ellipse(b,hx+sign*11,hy-7,7,6,0xffefd9)
    ellipse(b,hx,Math.min(427,hy+140*(u-.45)),6,5,0xffb52e)
   }else{
    draw(task.prop,hx,hy+6)
    if(task.kind==='pour'&&u>.25&&u<.76)segment(b,[hx-13,hy-3],[x-24,426],4,0xffd08d)
    if(task.kind==='open'&&u>.35)rect(b,hx-20,hy-15,40,12,0xffefd9)
   }
  }
  ellipse(b,end[0],end[1],6,5,shade(skin,10))
  if(artwork?.gloves)reference.paint(b,artwork.gloves[i<0?0:1],[end[0],end[1]-4],[end[0],end[1]+4],8,1,rect)
 }
 rect(b,head[0]-6,head[1]+13,12,15,shade(skin,-22))
 ellipse(b,head[0],head[1]+(speaking?mouth.open:0),19,23,shade(skin,-40))
 ellipse(b,head[0]-1,head[1]-1,16,21,skin)
 ellipse(b,head[0]-7,head[1]-5,5,12,shade(skin,16))
 ellipse(b,head[0],head[1]-18,20,8,hair)
 const style=ch.hairstyle||'spiky'
 if(style==='spiky')for(let i=0;i<5;i++)poly(b,[[head[0]-19+i*8,head[1]-13],[head[0]-17+i*8,head[1]-28-(i%2)*5],[head[0]-7+i*8,head[1]-13]],hair)
 if(style==='long'){rect(b,head[0]-19,head[1]-10,6,32,hair);rect(b,head[0]+13,head[1]-10,6,32,hair)}
 if(artwork)reference.paint(b,artwork.crown,[head[0],head[1]-26],[head[0],head[1]-10],16,p.side,rect)
 if(ch.accessory==='cap'){
  rect(b,head[0]-20,head[1]-26,40,13,0x315977);rect(b,head[0]-19+dir*6,head[1]-15,40,5,0x6295ac)
 }
 if(shot.view==='back'){ellipse(b,head[0],head[1]-3,19,22,hair);return}
 if(profile){head[0]+=dir*8;rect(b,head[0]+dir*10,head[1],5,5,skin)}

 for(let j=0;j<Math.min(3,damage);j++)segment(b,[x-11+j*6,hip[1]-22],[x-4+j*6,hip[1]-31],3,0x50343c)
 for(let j=0;j<4;j++){
  const hx=head[0]-14+j*7
  segment(b,[hx,head[1]-19],[hx+3+Math.sin(t*3+j)*2,head[1]-13],3,shade(hair,28))
 }
 const gaze=profile?0:p.gaze||0
 rect(b,head[0]+gaze-1,head[1]+1,3,4,shade(skin,-22))
 rect(b,head[0]+gaze-2,head[1]+4,5,1,shade(skin,-37))
 for(const sign of [-1,1])rect(b,head[0]+sign*10-2,head[1]+4,5,2,shade(skin,-13))
 const blinkClock=t+(shot.start||0)+stable%7
 const blink=Math.sin(blinkClock*1.9+.31*Math.sin(blinkClock*.83))>(emotion==='exhausted'?.9:.989)
 for(let i of [-1,1]){
  if(profile&&i!==dir)continue
  if(Math.abs(pose.turn)<.45&&i!==p.side)continue
  const ex=head[0]+(fighting?p.side*3:0)+i*7+4*p.side*Math.sin(Math.acos(pose.turn))
  const tall=emotion==='fear'||emotion==='surprised'?7:5
  rect(b,ex-4,head[1]-6,8,blink?1:tall,0x312c36)
  if(!blink){
   rect(b,ex-4,head[1]-5,8,tall-1,0xffe7cc)
   rect(b,ex-2+gaze,head[1]-5,4,tall-1,p.action==='transform'?0xff544b:ch.eyes?eyes:0x322c36)
   rect(b,ex-1+gaze,head[1]-5,2,tall-1,0x281e2e)
   rect(b,ex-2+gaze,head[1]-5,1,1,0xffffff)
  }
  const brow=head[1]-10+(emotion==='confused'?i*3:emotion==='exhausted'?3:0)
  const slope=emotion==='angry'||emotion==='determined'?2*i:emotion==='sad'?-2*i:0
  segment(b,[ex-4,brow+slope],[ex+4,brow-slope],2,hair)
 }
 const shape=speaking?mouth.shape:'closed'
 const next=shot.visemes?.[Math.round(t*(shot.visemeFps||24))+1]
 const amp=speaking&&mouth.active&&shape!=='closed'&&next?.speaker===mouth.speaker?
  .8*mouth.open+.2*next.open:speaking?mouth.open:0
 const mw=shape==='round'?4:shape==='wide'?10:7
 
 ellipse(b,head[0],head[1]+10,mw/2,Math.max(1,amp*5),0x673943)
 if(shape==='teeth')rect(b,head[0]-3,head[1]+8,6,2,0xffefd9)
 if(emotion==='happy'&&!amp)rect(b,head[0]-4,head[1]+9,8,2,0xf1cab1)
 if(emotion==='sad'&&!amp){rect(b,head[0]-4,head[1]+11,2,2,0x673943);rect(b,head[0]+3,head[1]+11,2,2,0x673943)}
 if(emotion==='fear'&&!mouth&&!amp)rect(b,head[0]-3,head[1]+9,6,4,0x673943)
 if(emotion==='surprised'&&!mouth&&!amp)ellipse(b,head[0],head[1]+10,3,4,0x673943)
}
function scene(shot){
 const {bg,mid,city,room,ground}=environment(shot)
 require('./kit.cjs').background(shot,bg,widthPx,heightPx)
 const scratch=Buffer.allocUnsafe(bg.length),cols=new Int32Array(widthPx)
 const cast=shot.cast?.length||shot.explicitCast?shot.cast:Array.from({length:['talk','clash','standoff','finisher','transform','punch','kick'].includes(shot.action)?2:1},(_,i)=>({id:'default'+i}))
 const directed=director.modes.includes(shot.camera)
 const [red,green,blue]=lighting.palette(shot)
 const hits=cast.length>1?impactTimes(shot):[]
 return (f,output)=>{
  bg.copy(scratch)
  const t=f/24,u=clamp(t/shot.duration,0,1),b=scratch
  const people=staging(shot,t,cast.length)
  const view=directed?director.coverage(shot,t,people,cast):null
  const pan=view?(view.center-180)*.19+u*7:shot.camera==='pan'?(u-.5)*36:shot.camera==='track'?(u-.5)*48:0
  for(const m of mid){
   const x=m.x-pan*.45
   if(city){rect(b,x,460-m.h,m.w,m.h,0x34435b);rect(b,x,460-m.h,m.w,4,0x8092a0);for(let y=470-m.h;y<438;y+=27)for(let dx=5;dx<m.w-5;dx+=13)rect(b,x+dx,y,7,12,(Math.floor(y/27)+dx)%3?0x8e806e:0xdec08b)}
   else {rect(b,x+20,460-m.h/2,11,m.h/2,0x594941);for(let j=0;j<3;j++)poly(b,[[x+25,460-m.h-j*12],[x-5+j*4,425-j*30],[x+55-j*4,425-j*30]],shot.location==='snow'?0x8ba7aa:0x2f5147)}
  }
  world.motion(b,shot,t,pan,rect,ellipse,segment)
  if(directed||shot.lighting==='night')lighting.practical(b,shot,pan,t+(shot.start||0),rect,ellipse,segment)
  const speaker=shot.dialogue?.find(d=>t>=d.at&&t<d.at+d.duration)?.speaker
  const focus=people[cast.findIndex(c=>c.id===speaker)]
  people.forEach((p,i)=>{p.gaze=Math.sign(((focus&&p!==focus?focus:people[i?0:1])?.x??p.x)-p.x)*2})
  if(shot.diagram==='orbits')visual.planets(b,t+(shot.start||0),rect,ellipse)
  if(shot.diagram==='baking'){
   const rise=smooth(t/shot.duration),top=422-18*rise
   rect(b,38,422,46,5,0x3b2c30);rect(b,42,top-5,38,427-top,rise>.65?0xae5826:0xffc67a)
   ellipse(b,61,top-5,19,3+5*rise,0xffdb91)
   for(let j=0;j<3;j++)rect(b,46+j*12+Math.sin(t*5+j)*2,top-15-(t*14+j*6)%18,2,4,0xffeab0)
  }
  if(shot.action!=='landscape')people.forEach((p,i)=>person(b,p,cast[i],t,shot,i))
  if(shot.props?.length||shot.interaction)require("./assets.cjs").drawProps(b,{...shot,props:(shot.props||[]).filter(prop=>prop.brokenAt==null||t<prop.brokenAt)},t,rect)
  const clock=t+(shot.start||0),wind=shot.environment?.wind||0,intensity=shot.environment?.intensity??1
  if(intensity&&shot.effects?.includes('rain'))visual.wet(b,clock,scale,widthPx)
  physics.effects(b,shot,t,rect,segment)
  visual.ruin(b,shot,t,rect,segment)
  const contact=(shot.impacts||shot.contacts)?.find(e=>t>=e.at&&t-e.at<.2)
  const delta=shot.moves?(contact?t-contact.at:Infinity):Math.min(...hits.map(h=>Math.abs(t-h)),Infinity)
  if(delta<.2&&(!directed||!contact?.blocked)){
   const r=directed?6+delta*85:12+delta*190;const attacker=people.find(p=>p.strike>.1),victim=people.find(p=>p.hit>.1)||people.find(p=>p!==attacker);const cx=contact?contact.point[0]:attacker&&victim?(attacker.x+victim.x)/2:180,cy=contact?contact.point[1]:attacker?.action==='kick'?438:405;for(let i=0;i<(directed?6:14);i++){const a=i*Math.PI/(directed?3:7);segment(b,[cx+Math.cos(a)*r*.4,cy+Math.sin(a)*r*.4],[cx+Math.cos(a)*r,cy+Math.sin(a)*r],3,i%2?0xffc86e:0xfff3d0)}
  }
  for(const effect of shot.effects||[])for(let i=0;i<Math.round(56*intensity);i++){
   const x=((i*73+Math.floor(clock*((effect==='rain'?62:12)+wind*95)))%W+W)%W,y=((i*113+Math.floor(clock*(effect==='rain'?260:-45)))%H+H)%H
   if(effect==='fog'&&y>220)rect(b,x,y,38,2,0x95a2b6)
   if(effect==='snow'||effect==='leaves')rect(b,x+Math.sin(i+clock)*6,(H-y)%H,4,3,effect==='snow'?0xf7faff:0xd6a154)
   if(effect==='sparks'&&y>290)rect(b,x,y,2,6,0xffc768)
   if(effect==='rain')segment(b,[x,y],[x-4-wind*5,y+12],1,0x91afc7)
   if(effect==='fire'&&y>385)rect(b,x,y,3,5,i%2?0xffae56:0xc64d34)
   if(effect==='smoke'&&y>200)ellipse(b,x,y,5,3,0x656474)
  }
  const blast=directed&&contact&&!contact.blocked&&contact.ability&&delta<.1
  const glow=shot.lighting==='fire'||intensity>0&&shot.effects?.includes('fire'),flash=blast||intensity>0&&shot.effects?.includes('lightning')&&Math.floor(clock*24)%97<3
  if(glow||flash){for(let y=0;y<H;y+=4){const light=flash?42:Math.max(0,28-Math.abs(y-430)/8)*(0.8+.2*Math.sin(t*8));for(let j=y*scale*widthPx*3;j<Math.min(b.length,(y+4)*scale*widthPx*3);j+=3){b[j]=Math.min(255,b[j]+light);b[j+1]=Math.min(255,b[j+1]+light*.55);b[j+2]=Math.min(255,b[j+2]+light*.25)}}}
  world.illuminate(b,shot,t,scale)
  // Foreground silhouettes travel faster than midground when panning.
  if(['river','waterfall','beach','garden','meadow','forest','snow','desert','canyon'].includes(shot.location)){
   const sand=['desert','canyon','beach'].includes(shot.location)
   for(let i=0;i<34;i++){
    const x=((i*131-pan*1.6)%410+410)%410-25,y=565+(i*17)%74
    const lean=wind*10+Math.sin(clock*2+i)*3
    ellipse(b,x,y+15,16,8,shade(ground,-24))
    ellipse(b,x+1,y+11,13,5,shade(ground,-8))
    if(!sand)for(const d of [-1,0,1])
     segment(b,[x,y+15],[x+d*7+lean,y-7-i%15],3,d===0?0x567955:0x1d443e)
   }
  }else if(!room&&shot.location!=='space')for(let i=0;i<5;i++){const x=((i*91-pan*1.6)%W+W)%W;rect(b,x,592,6,48,shade(ground,-28));rect(b,x-9,587,24,11,shade(ground,-18))}
  const out=output||Buffer.allocUnsafe(b.length)
  const shake=delta<.12?Math.sin(t*130)*3:0
  if(view){
   const {center,zoom,anchor,angle,roll}=view
   const cy=clamp(anchor,320/zoom,H-320/zoom)
   const step=1/zoom
   for(let x=0;x<widthPx;x++)cols[x]=clamp(Math.floor((center+shake)*scale+(x-widthPx/2)*step),0,widthPx-1)
   let prior=-1
   for(let y=0;y<heightPx;y++){
    const dy=y-heightPx/2,sy=cy*scale+dy*step
    const row=clamp(Math.floor(sy),0,heightPx-1)*widthPx
    // Integer nearest-neighbour zoom often repeats a whole scanline.
    if(!angle&&row===prior){
     const offset=y*widthPx*3
     out.copy(out,offset,offset-widthPx*3,offset)
     continue
    }
    prior=row
    const skew=angle*.14*dy/heightPx
    let dst=y*widthPx*3
    for(let x=0;x<widthPx;x++){
     const sx=skew?clamp(Math.floor(cols[x]+(x-widthPx/2)*skew),0,widthPx-1):cols[x]
     const offset=roll?clamp(Math.floor(sy+roll*(x-widthPx/2)),0,heightPx-1)*widthPx:row
     const src=(offset+sx)*3
     out[dst++]=red[b[src]];out[dst++]=green[b[src+1]];out[dst++]=blue[b[src+2]]
    }
   }
   director.foreground(out,view,cast,rect,ellipse,shade)
   return out
  }
  const duel=shot.camera==='duel'&&people.length?acting.frameDuel(people):null
  const z=shot.camera==='reverse'?1.55:duel?duel.zoom:shot.camera==='portrait'?1.85:shot.camera==='orbit'?1.32+.12*Math.sin(u*Math.PI):shot.camera==='close'?1.42:shot.camera==='push'?1+.16*u:shot.camera==='pull'?1+.16*(1-u):shot.camera==='track'?1.16:1
  const focal=shot.camera==='reverse'?clamp(focus?.x??180,120,240):duel?duel.center:shot.camera==='orbit'?180+30*Math.sin(2*Math.PI*u):shot.camera==='track'&&people.length?people.reduce((sum,p)=>sum+p.x,0)/people.length:180
  if(z===1&&focal===180&&pan===0&&shake===0){b.copy(out);return out}
  for(let x=0;x<widthPx;x++)cols[x]=3*clamp(Math.floor((focal+pan*.35+shake)*scale+(x-180*scale)/z),0,widthPx-1)
  for(let y=0;y<heightPx;y++){const row=clamp(Math.floor(440*scale+(y-440*scale)/z),0,heightPx-1)*widthPx*3;for(let x=0;x<widthPx;x++){const src=row+cols[x],dst=(y*widthPx+x)*3;out[dst]=b[src];out[dst+1]=b[src+1];out[dst+2]=b[src+2]}}
  return out
 }
}
return scene
}
const normal=renderer(1),fine=renderer(1.5)
module.exports={scene:shot=>shot.fineGrid?fine(shot):normal(shot)}
