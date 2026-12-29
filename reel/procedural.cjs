// Lightweight deterministic procedural pixel renderer, no external assets.
const W=360,H=640
const {pose,joint}=require('./rig.cjs')
function scene(shot){
 const bg=Buffer.alloc(W*H*3)
 function rect(b,x,y,w,h,c){for(let j=Math.max(0,y|0);j<Math.min(H,(y+h)|0);j++)for(let i=Math.max(0,x|0);i<Math.min(W,(x+w)|0);i++){let k=(j*W+i)*3;b[k]=c>>16;b[k+1]=(c>>8)&255;b[k+2]=c&255}}
 const indoor=['room','kitchen'].includes(shot.location)
 for(let y=0;y<H;y++)rect(bg,0,y,W,1,y<460?(indoor?0x40374b:0x17243b)+((y>>4)<<8):0x343b49)
 for(let i=0;i<9;i++){let x=i*45,h=90+(i*73)%230;rect(bg,x,460-h,40,h,indoor?0x61546a:0x26364d);for(let y=470-h;y<440;y+=30)rect(bg,x+8,y,9,12,0x9a8261)}
 if(indoor){
 rect(bg,20,160,130,170,0x272c40);rect(bg,26,166,118,158,0x7395ad);rect(bg,82,166,5,158,0x303b50)
 rect(bg,205,350,130,105,0x51413d);rect(bg,195,340,150,12,0xa78b72)
 if(shot.location==='kitchen'){for(let i=0;i<3;i++){rect(bg,210+i*40,370,35,70,0x846b56);rect(bg,235+i*40,390,4,12,0xd6bd8d)}}
 }else if(['forest','meadow','snow','desert','beach','cave'].includes(shot.location)){
 const ground={forest:0x294a36,meadow:0x557443,snow:0xaebec9,desert:0xa47c4b,beach:0xb49a6e,cave:0x3a303b}[shot.location]
 rect(bg,0,460,W,180,ground)
 for(let i=0;i<12;i++){const x=i*33,h=30+(i*43)%100;rect(bg,x,460-h,12,h,0x4d4038);rect(bg,x-12,440-h,36,36,shot.location==='snow'?0xcbdce1:0x355c49)}
 }
 rect(bg,0,460,W,4,0x79818a)
 function limb(b,x,y,dx,dy,c){for(let k=0;k<=12;k++)rect(b,x+dx*k/12-5,y+dy*k/12-5,10,10,c)}
 function person(b,x,y,t,flip,alt,ch={},mouth=0){
 const angles=pose(shot.action,t)
 function bone(x,y,a,len,bend,c){const [ex,ey]=joint(x,y,len,a);const [hx,hy]=joint(ex,ey,len,a+bend);limb(b,x,y,ex-x,ey-y,c);limb(b,ex,ey,hx-ex,hy-ey,c)}
 const color=(key,fallback)=>ch[key]?parseInt(ch[key].slice(1),16):fallback
 const walk=['walk','run','dash'].includes(shot.action),fight=['clash','finisher','standoff','transform'].includes(shot.action)
 const swing=walk?Math.sin(t*(shot.action==='run'?12:7))*22:0
 const punch=fight?Math.max(0,Math.sin(t*7))*40:shot.action==='talk'?Math.sin(t*4)*12:0
 const skin=color('skin',alt?0xc88e68:0xe4b38d),shirt=color('outfit',alt?0x8a384b:0x26334e),hair=color('hair',0x141923),eyes=color('eyes',0xf1e7db)
 y-=Math.abs(swing)*.15
 rect(b,x-25,y+2,50,5,0x202530)
 bone(x-9,y-48,angles[2],23,.2,0x19202e);bone(x+9,y-48,angles[3],23,.2,0x30394b)
 rect(b,x-19,y-100,38,54,shirt);rect(b,x-15,y-98,7,45,(shirt&0xf0f0f0)|0x0a0a0a)
 bone(x-18,y-92,-flip*angles[0],19,-.4,skin);bone(x+18,y-92,flip*angles[1],19,-.7,skin)
 rect(b,x-15,y-132,30,32,skin);rect(b,x-18,y-139,36,14,hair);rect(b,x-18,y-131,6,17,hair)
 rect(b,x+flip*7-2,y-119,4,Math.sin(t*1.7)>.98?1:3,eyes)
 rect(b,x+flip*7-3,y-109,6,2+Math.round(mouth*6),0x603b39)
 }
 const zoomed=shot.camera==='push'||shot.camera==='pull'
 const scratch=zoomed?Buffer.allocUnsafe(bg.length):null
 const cols=new Int32Array(W)
 return (f,output)=>{
 const b=scratch||output||Buffer.allocUnsafe(bg.length)
 bg.copy(b)
 const t=f/24,u=f/(shot.duration*24-1),moving=['walk','run','dash'].includes(shot.action)
 const offset=shot.camera==='pan'?Math.round((u-.5)*30):0
 if(shot.camera==='pan'){for(let i=0;i<5;i++)rect(b,((i*83+offset*2+360)%360),530,5,70,0x252b35)}
 if(shot.action!=='landscape'){
  const cast=shot.cast?.length?shot.cast:Array.from({length:['talk','clash','standoff','finisher','transform'].includes(shot.action)?2:1},()=>({}))
  cast.forEach((ch,i)=>person(b,(cast.length===1?(moving?65+u*210:180):60+i*240/(cast.length-1))+offset,490,t+i*.4,i%2?-1:1,i%2,ch,(!shot.speaker?i===0:ch.id===shot.speaker)?(shot.mouth?.[Math.round(f)]||0):0))
 }
 for(const effect of shot.effects??[]){
  if(effect==='lightning'&&f%97<3){for(let i=0;i<b.length;i++)b[i]=Math.min(255,b[i]+45);continue}
  for(let i=0;i<64;i++){
   const x=(i*73+Math.floor(t*(effect==='rain'?70:13)))%W
   const y=((i*113+Math.floor(t*(effect==='rain'?260:-45)))%H+H)%H
   if(effect==='rain')rect(b,x,y,1,9,0x7893b4)
   if(effect==='fire'&&y>360)rect(b,x,y,3,4,i%2?0xff9c36:0xc64425)
   if(effect==='smoke'&&y>220)rect(b,x,y,5,5,0x555562)
  }
 }
 if(zoomed){
 const z=1+.12*(shot.camera==='push'?u:1-u),out=output||Buffer.allocUnsafe(b.length)
 for(let x=0;x<W;x++)cols[x]=3*Math.floor(180+(x-180)/z)
 for(let y=0;y<H;y++){const row=Math.floor(440+(y-440)/z)*W*3;for(let x=0;x<W;x++){const src=row+cols[x],dst=(y*W+x)*3;out[dst]=b[src];out[dst+1]=b[src+1];out[dst+2]=b[src+2]}}
 return out
 }
 return b
 }
 }
module.exports={scene}

