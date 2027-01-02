// Job-local position-based cloth. Stage units are centimetres.
const {local,sub,unit,mul,add,dot}=require('../reel/rig3d.cjs')
function cloth(columns,rows,spacing,drop){
 const points=[],links=[]
 const id=(x,y)=>y*columns+x
 for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
  for(const [dx,dy,k] of [[1,0,1],[0,1,1],[1,1,.45],[-1,1,.45],[2,0,.12],[0,2,.12]]){
   if(x+dx>=0&&x+dx<columns&&y+dy<rows)links.push([id(x,y),id(x+dx,y+dy),Math.hypot(dx*spacing,dy*drop),k])
  }
 }
 return function step({spine,frame,wind,clock},fps){
  const anchor=x=>local(spine,frame,(x-(columns-1)/2)*spacing,0,-19)
  if(!points.length)for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
   const p=add(anchor(x),[0,-y*drop,-y])
   points.push({p,old:p})
  }
  const steps=Math.ceil(60/fps),dt=1/(fps*steps),start=points.slice(0,columns).map(v=>v.p)
  for(let n=1;n<=steps;n++){
   for(let x=0;x<columns;x++)points[x].p=add(start[x],mul(sub(anchor(x),start[x]),n/steps))
   for(let i=columns;i<points.length;i++){
    const v=points[i],old=v.p
    const force=add([wind*8,-981,0],mul(frame[2],-180-90*Math.sin(clock*4+i*.17)))
    v.p=add(add(old,mul(sub(old,v.old),.975)),mul(force,dt*dt))
    v.old=old
   }
   for(let pass=0;pass<6;pass++){
    for(const [a,b,len,k] of links){
     if(b<columns)continue
     const delta=sub(points[b].p,points[a].p),distance=Math.hypot(...delta)
     const move=mul(delta,k*(1-len/(distance||1))*(a<columns?1:.5))
     if(a>=columns)points[a].p=add(points[a].p,move)
     points[b].p=sub(points[b].p,move)
    }
    for(let i=columns;i<points.length;i++){
     const v=points[i],d=sub(v.p,spine),z=dot(d,frame[2])
     if(z>-17&&dot(d,frame[1])>-54&&Math.abs(dot(d,frame[0]))<columns*spacing*.55)
      v.p=sub(v.p,mul(frame[2],z+17))
     v.p[1]=Math.max(1,v.p[1])
    }
   }
  }
  return points.map(v=>v.p.slice())
 }
}
// Damped finite-difference wave equation on a 20 m square. Fixed, stable
// substeps let a footfall disturb the water before frames are distributed.
function pond(fps,size=65){
 let h=new Float64Array(size*size),old=h.slice()
 const dx=20/(size-1),steps=Math.ceil(60/fps),dt=1/(fps*steps)
 const k=(3*dt/dx)**2
 return impacts=>{
  for(const [x,z] of impacts){
   const i=Math.round((x/100+10)/dx),j=Math.round((z/100+10)/dx)
   if(i>0&&i<size-1&&j>0&&j<size-1)old[i+j*size]-=.012
  }
  for(let n=0;n<steps;n++){
   for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
    const i=y*size+x
    old[i]=h[i]+.985*(h[i]-old[i])+k*(h[i-1]+h[i+1]+h[i-size]+h[i+size]-4*h[i])
   }
   ;[h,old]=[old,h]
  }
  return Array.from(h,v=>Math.round(v*10000))
 }
}
module.exports={cloth,pond}
