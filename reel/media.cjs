// 16 kHz mono interchange, interpolated to the mixer's 48 kHz sample clock.
function tracks(plan){
 const voices=new Map(),effects=[],decoded=new Map()
 let score
 for(const f of plan.media?.bindings||[]){
  if(f.kind==='environment')continue
  if(!decoded.has(f.id)){
   const b=Buffer.from(plan.media.library[f.id],'base64'),pcm=new Float32Array(b.length/2*3)
   for(let i=0;i<b.length;i+=2){
    const a=b.readInt16LE(i)/32768,z=i+2<b.length?b.readInt16LE(i+2)/32768:a
    const j=i/2*3
    pcm[j]=a;pcm[j+1]=(2*a+z)/3;pcm[j+2]=(a+2*z)/3
   }
   decoded.set(f.id,pcm)
  }
  const samples=decoded.get(f.id)
  if(f.kind==='voice')voices.set(f.line,{audio:Buffer.from(samples.buffer),engine:'supplied',words:[]})
  if(f.kind==='sound')effects.push({start:Math.round(f.at*48000),samples})
  if(f.kind==='music')score=samples
 }
 const fx=effects.length?new Float32Array(plan.duration*48000):null
 for(const {start,samples} of effects)for(let i=0;i<samples.length&&start+i<fx.length;i++)fx[start+i]+=.36*samples[i]
 return {voices,score,fx}
}
module.exports={tracks}
