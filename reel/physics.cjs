// Ballistic fragments with a single damped bounce at the ground plane.
function debris(x,y,i,t){
 const vx=(i%2?1:-1)*(30+9*i),vy=85+(i*41)%100,g=730
 const first=(vy+Math.sqrt(vy*vy+2*g*(500-y)))/g
 const bounce=(g*first-vy)*.28
 const age=Math.min(t,first+2*bounce/g),u=age-first
 return [x+vx*age,u<0?y-vy*age+g*age*age/2:Math.min(500,500-bounce*u+g*u*u/2)]
}
function effects(b,shot,t,rect,line){
 for(const e of shot.impacts||shot.contacts||[]){
  const age=t-e.at
  if(age<0||age>1||e.blocked)continue
  const [x,y]=e.point
  if(e.breaks)for(let i=0;i<10;i++){
   const [a,h]=debris(x,478,i,age)
   rect(b,a,h,5,4,i%2?0xa88775:0x645968)
  }
  if(age<.35&&shot.effects?.includes('rain')){
   for(let i=0;i<6;i++)rect(b,x+age*(i-2.5)*66,500-age*(110+i*5)+390*age*age,2,3,0xabbfd4)
  }
  if(!e.ability||age>.38)continue
  for(let i=0;i<10;i++){
   const a=i*Math.PI/5,r=10+age*180
   const px=x+r*Math.cos(a),py=y+r*Math.sin(a)
   if(e.ability==='electric')line(b,[px,py],[x+r*.48*Math.cos(a+.3),y+r*.48*Math.sin(a+.3)],2,0x90eeff)
   if(e.ability==='flame')rect(b,px,py-age*90,4,9,i%2?0xff963c:0xffdb65)
   if(e.ability==='shockwave')line(b,[px,py],[x+r*Math.cos(a+.58),y+r*Math.sin(a+.58)],2,0xe3efff)
  }
 }
}
module.exports={effects,debris}
