const {sample,terrain,hash}=require('./voxel-world.cjs')
const {sin,cos,min,max,floor,ceil}=Math
const rgb=(r,g,b)=>min(255,max(0,r|0))<<16|min(255,max(0,g|0))<<8|min(255,max(0,b|0))
const shade=(c,gain,fog=0,mist=0)=>rgb((c>>16)*gain+(mist>>16)*fog,(c>>8&255)*gain+(mist>>8&255)*fog,(c&255)*gain+(mist&255)*fog)
const mesh=require('./mesh3d.cjs')
const faces=[[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]]
function scene(s){
 const w=s.fineGrid?540:360,h=w*16/9,depth=new Float32Array(w*h)
 const base=terrain(s),seed=hash(s.location),points=Array.from({length:8},()=>new Float64Array(3))
 const fx=s.effects||[],night=s.lighting==='night',warm=['dusk','fire'].includes(s.lighting)
 const wet=fx.includes('rain')||['beach','river','waterfall','harbor'].includes(s.location)
 const sky=night?0x131532:warm?0x684e87:0x408dc4
 const mist=night?0x665579:warm?0xffb277:0xc5e6ef
 const ground=wet?0x34647a:s.location==='snow'?0xc8dae0:/forest|garden|meadow/.test(s.location)?0x557960:0x62647a
 const plate=s.backdrop?Buffer.alloc(w*h*3):null
 if(s.backdrop)require('./kit.cjs').background(s,plate,w,h)
 let out
 // Interpolate reciprocal camera depth across each triangle.
 function triangle(a,b,c,color){
  const ax=a[0],ay=a[1],bx=b[0],by=b[1],cx=c[0],cy=c[1]
  const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
  if(Math.abs(det)<.001)return
  const dx=((b[2]-a[2])*(cy-ay)-(c[2]-a[2])*(by-ay))/det
  const dy=((bx-ax)*(c[2]-a[2])-(cx-ax)*(b[2]-a[2]))/det
  const last=min(h,ceil(max(ay,by,cy)))
  for(let y=max(0,ceil(min(ay,by,cy)));y<last;y++){
   const ab=(ay>y)!==(by>y),bc=(by>y)!==(cy>y)
   const ca=ab&&bc?0:cx+(ax-cx)*(y-cy)/(ay-cy)
   const u=ab?ax+(bx-ax)*(y-ay)/(by-ay):ca,v=bc?bx+(cx-bx)*(y-by)/(cy-by):ca
   const start=max(0,ceil(min(u,v))),end=min(w,ceil(max(u,v)))
   let z=a[2]+(start-ax)*dx+(y-ay)*dy
   for(let x=start,k=y*w+x;x<end;x++,k++,z+=dx)if(z>depth[k]){
    depth[k]=z
    out[k*3]=color>>16;out[k*3+1]=color>>8;out[k*3+2]=color
   }
  }
 }
 return (frame,buffer)=>{
  out=buffer||Buffer.allocUnsafe(w*h*3)
  depth.fill(0)
  const t=frame/24,clock=(s.start||0)+t,{boxes,camera:cam,shadows}=sample(s,t,base)
  const C=cos(cam.angle),S=sin(cam.angle),P=cos(cam.pitch),Q=sin(cam.pitch),f=w*1.37*(cam.lens??1)
  const flash=fx.includes('lightning')&&clock%4.21<.105
  const sun=sin(clock*.16)
  const light=(flash?1.65:night?.76:warm?.96+.055*sun:1)*(cam.light??1)
  const shadowSlope=.5+.16*sun
  const horizon=h/2-f*Q/P
  const cx=cam.x+S*cam.d*P,cz=C*cam.d*P,cy=cam.y+cam.d*Q
  for(let y=0;y<h;y++){
   const r=(y-h/2)/f
   const dist=cam.ortho?(cy-r*cam.d*P)/Q:cy/(Q+r*P)
   const floorRow=dist>0&&dist<3800&&(!cam.ortho||y>h*.29)
   const z=cam.d*P-dist*P+(cam.ortho?cam.d:dist)*r*Q
   const unit=(cam.ortho?cam.d:dist)/f
   const haze=min(1,max(0,(dist-300)/1500))
   const ambient=shade(ground,light*(1-haze),haze,mist)
   const alternate=shade(ambient,.89)
   const a=max(0,min(1,(y+120)/(max(horizon,40)+120)))
   const air=shade(sky,light*(1-a),a,mist)
   for(let x=0,k=y*w;x<w;x++,k++){
    let color=air
    if(floorRow){
     const u=(x-w/2)*unit,X=cam.x+S*z+C*u,Z=C*z-S*u
     const tile=(floor(X/45)+floor(Z/45))&1
     color=tile?ambient:alternate
     if(Math.abs(X%45)<1||Math.abs(Z%45)<1)color=shade(color,.75)
     if(Z>-78&&Z<22)for(let j=0;j<shadows.length;j++){
      const mx=shadows[j][0],dz=Z
      if(dz<22&&dz>-78&&Math.abs(X-mx+dz*shadowSlope)<(dz<-20?18:29))color=shade(color,.53)
     }
     depth[k]=1/dist
    }else if(s.backdrop)color=plate.readUIntBE(k*3,3)||color
    else if(night&&(x*7919+y*4373+seed)%2963===0)color=0xffedbe
    out[k*3]=color>>16;out[k*3+1]=color>>8;out[k*3+2]=color
   }
  }
  function draw(box,mirror){
   let [x,y,z,W,H,D,tint,yaw=0,basis,shape]=box
   if(mirror)y=-y
   const A=cos(yaw),B=sin(yaw)
   const d=cam.d-((x-cam.x)*S+z*C)*P-(y-cam.y)*Q
   if(d<=1||d>2300)return
   const fog=min(.89,max(0,(d-310)/(fx.includes('fog')?880:2020)))
   if(s.renderer==='stylized3d'&&shape&&!mirror){
    const axes=basis||[[A,0,-B],[0,1,0],[B,0,A]]
    const transform=(v,normal=false)=>axes[0].map((_,i)=>axes[0][i]*v[0]+axes[1][i]*v[1]+axes[2][i]*v[2])
    const verts=mesh.vertices(shape).map(v=>{
     const [X,Y,Z]=transform([v[0]*W/2,v[1]*H/2,v[2]*D/2])
     const rx=x-cam.x+X,ry=y-cam.y+Y,rz=z+Z,back=rx*S+rz*C,zp=cam.d-back*P-ry*Q
     if(zp<2)return null
     const k=f/(cam.ortho?cam.d:zp)
     return [w/2+(rx*C-rz*S)*k,h/2-(ry*P-back*Q)*k,1/zp]
    })
    for(const face of mesh.faces){
     const a=verts[face[0]],b=verts[face[1]],c=verts[face[2]]
     if(!a||!b||!c||(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>=0)continue
     const n=transform(face[3])
     const strength=.70+.40*Math.max(0,-.45*n[0]+.78*n[1]+.44*n[2])
     triangle(a,b,c,shade(tint,light*strength*(1-fog),fog,mist))
    }
    return
   }
   for(let j=0;j<8;j++){
    const U=j&1?W/2:-W/2,V=j&4?D/2:-D/2
    const L=j&2?H/2:-H/2
    const X=x-cam.x+(basis?basis[0][0]*U+basis[1][0]*L+basis[2][0]*V:A*U+B*V)
    const Y=y-cam.y+(basis?(mirror?-1:1)*(basis[0][1]*U+basis[1][1]*L+basis[2][1]*V):L)
    const Z=z+(basis?basis[0][2]*U+basis[1][2]*L+basis[2][2]*V:A*V-B*U)
    const back=X*S+Z*C,depthZ=cam.d-back*P-Y*Q
    if(depthZ<2)return
    const k=f/(cam.ortho?cam.d:depthZ),p=points[j]
    p[0]=w/2+(X*C-Z*S)*k;p[1]=h/2-(Y*P-back*Q)*k;p[2]=1/depthZ
   }
   const relX=cam.ortho?S*1e5:cx-x,relZ=cam.ortho?C*1e5:cz-z
   const relY=cam.ortho?Q*1e5:cy-y
   const eye=basis?basis.map(n=>relX*n[0]+relY*n[1]*(mirror?-1:1)+relZ*n[2]):[relX*A-relZ*B,relY,relX*B+relZ*A]
   for(let axis=0;axis<3;axis++){
    const sign=eye[axis]>0?1:-1
    if(Math.abs(eye[axis])<(axis===0?W:axis===1?H:D)/2)continue
    const face=faces[2*axis+(sign>0?1:0)]
    const normal=basis?.[axis]
    const strength=normal ? .83+sign*(-.21*normal[0]+.38*normal[1]+.16*normal[2]):axis===1?sign>0?1.21:.51:axis===0?.78-sign*(.23*A+.15*B):.87+sign*(.16*A-.21*B)
    const glow=s.lighting==='fire'||fx.includes('fire')?.16*(1+sin(14*t+x*.02)):0
    const gain=tint===0xffbd67?1.22:(light+glow)*strength
    const color=mirror?shade(tint,.25,.64,ground):shade(tint,gain*(1-fog),fog,mist)
    const a=points[face[0]],b=points[face[1]],c=points[face[2]],e=points[face[3]]
    triangle(a,b,c,color);triangle(a,c,e,color)
   }
  }
  if(wet){
   depth.fill(0)
   for(let j=base.length;j<boxes.length;j++)draw(boxes[j],true)
   depth.fill(0)
  }
  for(const box of boxes)draw(box,false)
  // Soft shafts taper into the horizon. Keep foreground subjects clear.
  if(warm||fx.includes('fog'))for(let j=0;j<4;j++){
   const center=w*(.12+.24*j+.11*sin(cam.angle+clock*.07))
   for(let y=0;y<h*.62;y++){
    const start=floor(center-y*.32),length=floor(w*.055+y*.025)
    for(let x=max(0,start);x<min(w,start+length);x++){
     const k=y*w+x
     if(depth[k]>1/600)continue
     const strength=(1-y/(h*.62))*(1-Math.abs(2*(x-start)/length-1))
     out[k*3]=min(255,out[k*3]+30*strength)
     out[k*3+1]=min(255,out[k*3+1]+23*strength)
     out[k*3+2]=min(255,out[k*3+2]+16*strength)
    }
   }
  }
  const snow=fx.includes('snow')
  if(snow||fx.includes('rain'))for(let i=0;i<210;i++){
   const x=floor((i*7919+seed+clock*(snow?19:113))%w),y=floor((i*1037+clock*(snow?70:740)*(1+i%4*.15))%h)
   for(let j=0;j<(snow?2:8);j++){
    const k=((y+j)%h*w+min(w-1,x+(snow?0:j>>2)))*3
    for(let q=k;q<k+3;q++)out[q]=(out[q]+238)>>1
   }
  }
  return out
 }
}
module.exports={scene}
