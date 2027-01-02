// Parametric rounded meshes. Superellipsoid heads retain a broad face for the
// existing eye / lip rig. Each vertex and face is immutable and asset-free.
const steps=12,rings=8
const signpow=(v,p)=>Math.sign(v)*Math.pow(Math.abs(v),p)
function vertices(shape){
 const exponent=shape==='head'?.48:.72
 return Array.from({length:(rings+1)*steps},(_,i)=>{
  const latitude=-Math.PI/2+Math.PI*Math.floor(i/steps)/rings
  const longitude=2*Math.PI*(i%steps)/steps
  return [signpow(Math.cos(latitude),exponent)*signpow(Math.cos(longitude),exponent),signpow(Math.sin(latitude),exponent),signpow(Math.cos(latitude),exponent)*signpow(Math.sin(longitude),exponent)]
 })
}
const models={round:vertices('round'),head:vertices('head')}
const faces=[]
const sphere=vertices('sphere')
for(let y=0;y<rings;y++)for(let x=0;x<steps;x++){
 const a=y*steps+x,b=y*steps+(x+1)%steps,c=b+steps,d=a+steps
 for(const t of [[a,d,b],[b,d,c]]){
  const normal=[0,1,2].map(k=>t.reduce((sum,i)=>sum+sphere[i][k],0)/3)
  const l=Math.hypot(...normal)||1
  faces.push([...t,normal.map(v=>v/l)])
 }
}
module.exports={vertices:shape=>models[shape],faces}
