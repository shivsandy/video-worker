const fs=require('node:fs'),path=require('node:path')
const {PNG}=require('pngjs')
const {places}=require('./plan.cjs')
const {duel,cues,motion}=require('./battle.cjs')
const W=360,H=640
const cache=new Map()
function asset(name,dir){
 const custom=name.startsWith('art-')
 if(!custom&&cache.has(name))return cache.get(name)
 const bytes=fs.readFileSync(path.join(custom?dir:__dirname,name+'.png'))
 if(bytes.length>16000000||bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>8000000)throw Error('Scene artwork too large')
 const image=PNG.sync.read(bytes)
 if(!custom)cache.set(name,image)
 return image
}
function source(location,dir){
 const index=places.indexOf(location),taj=index>=0&&index<6
 const single=index<0||location==='storm'||location==='castle'
 const name=location==='castle'?'bridge':location==='storm'?'village':single?location:taj?'taj':'world'
 const img=asset(name,dir)
 const w=img.width/(single?1:3),h=img.height/(single?1:taj?2:3),cell=single?0:taj?index:index-6
 if(w<10||h<10)throw Error('Scene art too small')
 return {img,w,h,x:w*(cell%3),y:h*Math.floor(cell/3)}
}
function painter(data){
 function dot(x,y,color,alpha=1,size=1){
  x=Math.round(x);y=Math.round(y)
  for(let r=y;r<y+size;r++)for(let c=x;c<x+size;c++){
   if(c<0||r<0||c>=W||r>=H)continue
   const i=3*(r*W+c)
   for(let j=0;j<3;j++)data[i+j]+=alpha*(((color>>(16-j*8))&255)-data[i+j])
  }
 }
 function light(cx,cy,r,color,power,ry=r){
  const red=color>>16,green=(color>>8)&255,blue=color&255
  for(let y=Math.max(0,Math.floor(cy-ry));y<Math.min(H,cy+ry);y++){
   const dy=((y-cy)/ry)**2
   for(let x=Math.max(0,Math.floor(cx-r));x<Math.min(W,cx+r);x++){
    const fall=1-dy-((x-cx)/r)**2
    if(fall<=0)continue
    const a=power*fall*fall,i=(y*W+x)*3
    if(power<0){
     data[i]*=1+a;data[i+1]*=1+a;data[i+2]*=1+a
    }else{
     data[i]=Math.min(255,data[i]+red*a)
     data[i+1]=Math.min(255,data[i+1]+green*a)
     data[i+2]=Math.min(255,data[i+2]+blue*a)
    }
   }
  }
 }
 function sprite(sheet,[left,top,right,bottom,pivot],cx,cy,scale,breath=0,mask){
  const h=Math.round((bottom-top)*scale+breath)
  const start=Math.max(0,Math.ceil(cx+(left-pivot)*scale))
  const end=Math.min(W,Math.floor(cx+(right-pivot)*scale))
  for(let y=Math.max(0,cy-h);y<Math.min(H,cy);y++){
   const sy=bottom-Math.ceil((cy-y)*(bottom-top)/h)
   for(let x=start;x<end;x++){
    const sx=Math.floor((x-cx)/scale+pivot)
    if(mask&&mask(sx,sy))continue
    const i=4*(sy*sheet.width+sx),a=sheet.data[i+3]
    if(a<100)continue
    const j=(y*W+x)*3
    data[j]=sheet.data[i];data[j+1]=sheet.data[i+1];data[j+2]=sheet.data[i+2]
   }
  }
 }
 return {dot,light,sprite,shadow:(x,y,r)=>light(x,y,r,0,-.84,10)}
}
function traveler(p,shot,t,u,ground,z){
 if(shot.action==='landscape')return
 if(shot.action==='discover'){
  const pose=Math.floor(t*2)%9===4?1:u<.45?0:u<.65?3:2
  const left=(pose%2)*627,top=(pose>>1)*627
  p.shadow(131,ground,96)
  p.sprite(asset('hero'),[left,top,left+627,top+615,left+350],131,ground,.33*z,Math.sin(t*4)*2)
  const gem=asset('crystal'),y=ground-Math.round(7+3*Math.sin(t*3))
  p.light(248,y-18,80,0x33ccff,.53+.2*Math.sin(t*4))
  p.sprite(gem,[0,0,gem.width,gem.height,gem.width/2],248,y,54/gem.height)
 }else{
  const stride=t*(shot.action==='run'?10:5)
  const pose=Math.floor(stride)%4,left=(pose%2)*627,top=(pose>>1)*627
  const x=Math.round(77+u*208)
  p.shadow(x,ground,64)
  p.sprite(asset('walk'),[left,top,left+627,top+593,left+340],x,ground-Math.round(4*Math.abs(Math.sin(stride*Math.PI/2))),.31*z)
 }
}
function atmosphere(p,shot,t){
 const rain=shot.location==='storm',snow=shot.location==='snow',fire=shot.location==='cave'
 if(!rain&&!snow&&!fire&&!['forest','castle','tower','meadow'].includes(shot.location))return
 for(let i=0;i<(rain?320:snow?115:54);i++){
  const speed=rain?320+i%13*30:snow?37+i%14:-(17+i%19)
  const x=(i*303.17+9000+(rain?-speed*t*.18:10*Math.sin(t+i)))%380
  const y=(i*149.3+5000+speed*t)%670
  if(rain)for(let j=0;j<8;j++)p.dot(x-.18*j,y+j,0xb0ccff,.23)
  else p.dot(x,y,snow?0xe4faff:fire?0xff7927:0xffd685,.44+.35*Math.sin(i+t*3),i%5?1:2)
 }
}
function scene(shot,dir,stage=0){
 if(shot.renderer==='3d'||shot.renderer==='2.5d'||shot.renderer==='stylized3d')return require('./voxel.cjs').scene(shot)
 if(shot.procedural)return require('./procedural.cjs').scene(shot)
 const {img,w,h,x,y}=source(shot.location,dir)
 const battle=['standoff','transform','clash','dash','finisher'].includes(shot.action)
 const hits=cues(shot),n=shot.duration*24
 const bridge=shot.location==='castle',base=Math.min((w-6)/W,(h-6)/H)
 const ground=bridge?440:shot.location==='storm'?480:551
 const cols=new Int32Array(W)
 return function frame(f,output){
  const t=f/24,u=f/(n-1),ease=u*u*(3-2*u),m=motion(shot,f,stage,hits)
  const z=1+.14*(shot.camera==='pull'?1-ease:shot.camera==='pan'?.55:ease)
  const pan=shot.camera==='pan'?(ease-.5)*22:0
  const zoom=z+m.push
  const slide=pan+m.target*Math.min(zoom*87,m.push*150)
  const scale=base/zoom
  const left=x+(w-W*scale)/2-slide*scale
  const top=y+(h-H*base)/2+ground*(base-scale)
  const data=output||Buffer.allocUnsafe(W*H*3)
  const storm=shot.location==='storm'?Math.max(0,1-Math.abs(f%127-31)/4):0
  const light=1+storm*.28+m.burst*.28
  for(let col=0;col<W;col++)cols[col]=4*Math.floor(Math.min(x+w-2,Math.max(x+1,left+(col-m.shake)*scale)))
  let j=0
  for(let row=0;row<H;row++){
   const line=Math.floor(Math.max(y+1,Math.min(y+h-2,top+row*scale)))*img.width*4
   for(let col=0;col<W;col++){
    const i=line+cols[col]
    data[j++]=Math.min(255,img.data[i]*light)
    data[j++]=Math.min(255,img.data[i+1]*light)
    data[j++]=Math.min(255,img.data[i+2]*light)
   }
  }
  const p=painter(data)
  if(battle)duel(p,asset('duel'),shot,f,m,ground,zoom,slide)
  else traveler(p,shot,t,u,ground,z)
  atmosphere(p,shot,shot.start+t)
  const fade=Math.min(1,shot.start===0||!battle?(f+1)/4:1,battle?1:(n-f)/4)
  if(fade<1)for(let k=0;k<data.length;k++)data[k]*=fade
  return data
 }
}
module.exports={scene}

