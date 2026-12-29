// Frame numbers are shared by the mixer and camera. A transformation changes the
// rival's sheet at the exact frame of the burst, then persists across cuts.
function cues(shot){
 const frames=shot.duration*24
 if(!['dash','clash','finisher','transform'].includes(shot.action))return []
 if(shot.action==='transform')return [frames/2]
 if(shot.action==='finisher')return [Math.round(frames*.43)]
 const count=Math.max(1,Math.floor(shot.duration/(shot.action==='clash'?2.1:2.5)))
 return Array.from({length:count},(_,i)=>Math.round(frames*(i+.62)/count))
}
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))
function motion(shot,f,stage,hits){
 const focus=shot.action==='transform',finishing=shot.action==='finisher'
 let d=Infinity,beat=0
 for(const [i,at] of hits.entries())if(Math.abs(f-at)<Math.abs(d)){d=f-at;beat=i}
 const finish=finishing&&beat===hits.length-1
 const level=Math.min(2,stage+Number(focus&&d>=0))
 const burst=d>=0&&d<10?1-d/10:0
 const shake=Math.round((finish?8:5)*burst*Math.cos(2.7*f))
 const close=focus?smooth((d+68)/48)*(1-smooth((d-3)/21)):0
 // Cut to an over-the-shoulder portrait, then back out to the contact plane.
 const progress=f/(shot.duration*24)
 let push=0,target=0
 if(shot.action==='standoff'&&progress>.41){
  push=1.25+.62*smooth((progress-.41)/.59)
  target=1
 }else if(focus){
  push=close*1.13
  target=-1
 }else if(finishing){
  push=d<0?1.32*(1-smooth((d+22)/18)):1.2*smooth((d-10)/38)
  target=1
 }else if(shot.action==='dash'||shot.action==='clash'){
  const wind=smooth((d+25)/9)*(1-smooth((d+13)/10))
  push=wind*.74+.32*Math.max(0,1-Math.abs(d+2)/14)
  target=(beat%2?1:-1)*wind
 }
 return {d,beat,focus,finish,level,burst,shake,close,push,target}
}
// Atlas boxes include an anchor on the ground between the feet.
// The two thrust silhouettes interlock at the tips; crop the empty corners.
const rows=[
 [[12,4,318,371,211],[370,105,715,370,594],[752,99,1254,361,981]],
 [[0,390,358,768,187],[415,499,766,760,537],[710,459,1254,755,1010]],
 [[0,771,373,1215,187],[407,910,770,1216,533],[680,862,1254,1209,1005]]
]
function duel(p,atlas,shot,f,m,ground,zoom,pan){
 const {d,beat,focus,finish,level,burst,shake,close}=m
 const time=shot.start+f/24
 const strike=focus?0:smooth((d+8)/8)*(1-smooth((d-3)/13))
 const charge=focus?Math.max(0,1-Math.abs(d)/48):0
 const X=x=>Math.round(180+(x-180)*zoom+pan+shake)
 const enemyColor=[0xff408c,0xff932b,0xffda5c][level]
 const titan=level===2
 const winner=finish&&d>0
 const center=X(180)
 const collision=ground-76*zoom
 for(const enemy of [true,false]){
  const dir=enemy?-1:1,accent=enemy?enemyColor:0x6cdcff
  const attacker=shot.action!=='dash'||enemy===(beat%2===0)
  const windup=focus?enemy&&d<0&&d>-26:d>=-17&&d<-5
  const pose=windup?1:!focus&&d>=-5&&d<=6?(attacker?2:1):winner&&enemy?1:0
  const row=enemy?(level?2:1):0
  const box=rows[row][pose]
  const recoil=winner&&enemy?12*smooth(d/10):0
  const rush=attacker?(shot.action==='dash'?44:enemy?12:10):4
  const pos=180-dir*(90+recoil+4*Math.sin(time*2+dir)-rush*strike)
  const x=X(pos)
  const scale=(row===2?(titan?.408:.355):.39)*zoom
  const leap=focus?enemy?Math.sin(Math.PI*charge)*21:0:
   d<0&&d>-10&&attacker?Math.sin(Math.PI*(d+10)/10)*(beat%2?30:12):
   !enemy&&d>=-5&&d<=6&&titan?14:0
  const y=ground-Math.round(leap*zoom)
  p.shadow(x,ground,66*zoom)
  if(enemy&&(level||focus)){
   p.light(x,y-72*zoom,Math.round((83+charge*45)*zoom),accent,.14+charge*.44)
   for(let i=0;i<30+15*level;i++){
    const u=(i*.618+time*(.32+.07*(i%4)))%1
    p.dot(x+(43+22*Math.sin(i*37))*Math.sin(i*14+u)*zoom,y-u*198*zoom,accent,1-u,i%3?1:2)
   }
  }
  const mask=(sx,sy)=>row===1&&pose===1&&sx>702&&sy<624||
    row===1&&pose===2&&sx<770&&sy>621||
    row===2&&pose===1&&sx>671&&sy<1022||
    row===2&&pose===2&&sx<775&&sy>1022
  p.sprite(atlas,box,x,y,scale,pose===0?Math.sin(time*4+dir)*2:0,mask)
  if(focus&&enemy&&close||titan&&enemy){
   p.light(x,y-75*zoom,Math.round((70+charge*35)*zoom),enemyColor,.08+.24*charge)
  }
 }
 if(focus||burst){
  const bx=focus?X(276):center,by=focus?ground-80*zoom:collision
  if(burst){
   p.light(bx,by,Math.round((finish?195:115)*zoom),focus?enemyColor:0xffe8b0,burst*.86)
   for(let i=0;i<56;i++){
    const a=i*2.4,r=(12+i%7)*d*zoom
    for(let k=0;k<10;k++){
     const s=r+k*zoom
     p.dot(bx+s*Math.cos(a),by+s*Math.sin(a)+d*d*.24,k<6?0xffad3a:0xfff8cb,burst,2)
    }
   }
  }
 }
}
module.exports={duel,cues,motion}
