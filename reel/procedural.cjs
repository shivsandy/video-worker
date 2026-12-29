// Lightweight deterministic procedural pixel renderer, no external assets.
const W=360,H=640
function scene(shot){
 const bg=Buffer.alloc(W*H*3)
 function rect(b,x,y,w,h,c){for(let j=Math.max(0,y|0);j<Math.min(H,(y+h)|0);j++)for(let i=Math.max(0,x|0);i<Math.min(W,(x+w)|0);i++){let k=(j*W+i)*3;b[k]=c>>16;b[k+1]=(c>>8)&255;b[k+2]=c&255}}
 const indoor=['room','kitchen'].includes(shot.location)
 for(let y=0;y<H;y++)rect(bg,0,y,W,1,y<460?(indoor?0x40374b:0x17243b)+((y>>4)<<8):0x343b49)
 for(let i=0;i<9;i++){let x=i*45,h=90+(i*73)%230;rect(bg,x,460-h,40,h,indoor?0x61546a:0x26364d);for(let y=470-h;y<440;y+=30)rect(bg,x+8,y,9,12,0x9a8261)}
 rect(bg,0,460,W,4,0x79818a)
 function limb(b,x,y,dx,dy,c){for(let k=0;k<=12;k++)rect(b,x+dx*k/12-5,y+dy*k/12-5,10,10,c)}
 function person(b,x,y,t,flip,alt){
 const walk=['walk','run','dash'].includes(shot.action),fight=['clash','finisher','standoff','transform'].includes(shot.action)
 const swing=walk?Math.sin(t*(shot.action==='run'?12:7))*22:0
 const punch=fight?Math.max(0,Math.sin(t*7))*40:shot.action==='talk'?Math.sin(t*4)*12:0
 const skin=alt?0xc88e68:0xe4b38d,shirt=alt?0x8a384b:0x26334e
 y-=Math.abs(swing)*.15
 rect(b,x-25,y+2,50,5,0x202530)
 limb(b,x-9,y-48,-swing,45,0x19202e);limb(b,x+9,y-48,swing,45,0x30394b)
 rect(b,x-19,y-100,38,54,shirt);rect(b,x-15,y-98,7,45,shirt+0x151515)
 limb(b,x-18,y-92,-flip*(12+swing*.4),30,skin);limb(b,x+18,y-92,flip*(12+punch),30-punch*.7,skin)
 rect(b,x-15,y-132,30,32,skin);rect(b,x-18,y-139,36,14,0x141923);rect(b,x-18,y-131,6,17,0x141923)
 rect(b,x+flip*7-2,y-119,4,3,0xf1e7db)
 rect(b,x+flip*7-3,y-109,6,shot.action==='talk'&&Math.sin(t*13)>0?5:2,0x603b39)
 }
 return f=>{const b=Buffer.from(bg),t=f/24,u=f/(shot.duration*24-1),moving=['walk','run','dash'].includes(shot.action);if(shot.action!=='landscape'){person(b,moving?65+u*210:115,490,t,1,false);if(['talk','clash','standoff','finisher','transform'].includes(shot.action))person(b,245,490,t+.4,-1,true)}return b}
 }
module.exports={scene}
