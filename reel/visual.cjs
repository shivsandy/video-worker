const {PNG}=require('pngjs')
function valid(src){
 if(typeof src!=='string'||src.length>65536||!/^[A-Za-z0-9+/]+={0,2}$/.test(src))return false
 try{
  const data=Buffer.from(src,'base64')
  if(data.readUInt32BE(16)!==256||data.readUInt32BE(20)!==128||data[24]!==8||data[28]!==0)return false
  const img=PNG.sync.read(data)
  return img.width===256&&img.height===128
 }catch{return false}
}
const decoded=new WeakMap()
function sprite(b,ch,p,t,rect){
 if(!decoded.has(ch))decoded.set(ch,PNG.sync.read(Buffer.from(ch.sprite,'base64')).data)
 const data=decoded.get(ch)
 const frame=p.hit>.1?3:p.strike>.1||p.action==='block'?2:['walk','run','dash','sprint'].includes(p.action)?Math.floor(Math.abs(p.travel)/10)%2:0
 for(let y=0;y<128;y++)for(let x=0;x<64;x++){
  const idx=(y*256+64*frame+x)*4
  if(data[idx+3]<100)continue
  rect(b,p.x+p.side*(x-32)*1.2,p.y-154+y*1.2+Math.sin(t*3),1.2,1.2,data.readUIntBE(idx,3))
 }
}
function planets(b,t,rect,ellipse){
 rect(b,0,0,360,323,0x0c1735)
 for(let i=1;i<90;i++)rect(b,i*73%359,i*i*57%322,1,2,0xaac3fc)
 const colors=[0xbfb0a2,0xffb766,0x52aef0,0xe47754,0xefad81,0xffdd92,0x79d4ce,0x5768ee]
 ellipse(b,180,166,16,16,0xff9542);ellipse(b,177,163,11,11,0xffde69)
 for(let i=0;i<8;i++){
  const r=30+19*i,angle=i*2.4+t*1.5/Math.pow(1+i,.9)
  for(let j=0;j<180;j++){const q=j*Math.PI/90;rect(b,180+r*Math.cos(q),166+r*.72*Math.sin(q),1,1,0x354972)}
  const x=180+r*Math.cos(angle),y=166+r*.72*Math.sin(angle),size=[3,5,6,4,10,8,6,6][i]
  ellipse(b,x,y,size,size,colors[i]);ellipse(b,x-1,y-1,2,2,0xffebc9)
  if(i===2)rect(b,x+1,y,4,3,0x71c682)
  if(i===5)rect(b,x-13,y,26,2,0xffebc9)
 }
}
function ruin(b,shot,t,rect,line){
 const marks=[...(shot.cracks||[])]
 for(const e of shot.impacts||shot.contacts||[]){
  if(e.breaks&&e.at<=t&&!marks.some(x=>Math.abs(x-e.point[0])<20))marks.push(e.point[0])
 }
 for(const center of marks)for(let j=0;j<12;j++){
  const x=Math.round(center)+j*5*(j%2?1:-1)
  line(b,[x,500+j*4],[x+(j%3-1)*22,507+j*4],3,0x252538)
  rect(b,x,506+j*4,9,4,0x828293)
 }
}
function wet(b,t,scale,w){
 for(let y=504;y<620;y++){
  const wave=Math.round(4*Math.sin(y*11+t*4)+2*Math.sin(y+t))
  for(let x=6;x<354;x++){
   const src=(Math.floor((500-(y-504)*1.1)*scale)*w+Math.floor((x+wave)*scale))*3
   const dst=(Math.floor(y*scale)*w+Math.floor(x*scale))*3
   for(let c=0;c<3;c++)b[dst+c]=b[dst+c]*.57+b[src+c]*.42
  }
 }
}
module.exports={valid,sprite,planets,ruin,wet}
