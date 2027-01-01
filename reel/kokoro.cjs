const {load,timedGraph}=require('./weights.cjs')
const vocab=require('./kokoro-vocab.json')
const banks={Christopher:'am_michael',Guy:'am_fenrir',Aria:'af_heart',Jenny:'af_bella'}
let ready
async function init(dir){
 const ort=require('onnxruntime-node')
 const [graph,...voices]=await Promise.all(['model_quantized.onnx',...Object.values(banks).map(v=>v+'.bin')].map(f=>load(f,dir)))
 const session=await ort.InferenceSession.create(timedGraph(graph),{
  executionProviders:['cpu'],intraOpNumThreads:2,interOpNumThreads:1,enableCpuMemArena:false
 })
 const styles=Object.fromEntries(Object.keys(banks).map((v,i)=>[v,new Float32Array(voices[i].buffer,voices[i].byteOffset,voices[i].length/4)]))
 return {session,styles,Tensor:ort.Tensor}
}
async function phones(line){
 const {phonemize}=require('phonemizer')
 const text=require('./performance.cjs').score(line)
 const chunks=text.match(/[^,;:!?.…]+|[,;:!?.…]+/gu)||[]
 let ipa=''
 for(const chunk of chunks){
  if(/^[,;:!?.…]/.test(chunk)){ipa+=chunk+' ';continue}
  if(chunk.trim())ipa+=(await phonemize(chunk.trim(),'en-us')).join(' ')
 }
 const seq=[...ipa.replaceAll('g','ɡ').trim()].filter(c=>Object.hasOwn(vocab,c))
 if(!seq.length||seq.length>510)throw Error('Split long dialogue into shorter English lines.')
 return seq
}
function timeline(seq,counts,seconds){
 if(counts.length!==seq.length+2||!counts.every(n=>n>=1&&Number.isFinite(n)))throw Error('Invalid Kokoro alignment')
 const step=seconds/counts.reduce((a,b)=>a+b,0)
 let cursor=counts[0]
 return seq.map((phoneme,i)=>{
  const start=cursor*step
  cursor+=counts[i+1]
  return {phoneme,start,end:cursor*step}
 })
}
async function batch(lines,dir,onLine){
 if(!ready)ready=init(dir).catch(e=>{ready=undefined;throw e})
 const {session,styles,Tensor}=await ready
 const parts=[]
 for(const line of lines){
  const name=(line.voice||'en-US-AriaNeural').slice(6,-6)
  const seq=await phones(line),row=256*(seq.length-1)
  const input=[0,...seq.map(c=>vocab[c]),0]
  const out=await session.run({
   input_ids:new Tensor('int64',BigInt64Array.from(input,BigInt),[1,input.length]),
   style:new Tensor('float32',styles[name].slice(row,row+256),[1,256]),
   speed:new Tensor('float32',Float32Array.of(1+(line.pace||0)/100),[1])
  })
  const data=out.waveform.data
  const timing=timeline(seq,Array.from(out['/encoder/Clip_output_0'].data),data.length/24000)
  // Leave 60 ms of phonetic lead-in. Retain the full trailing phoneme.
  const head=Math.max(0,Math.floor((timing[0].start-.06)*24000))
  const tail=Math.min(data.length,Math.ceil((timing.at(-1).end+.08)*24000))
  for(const p of timing){p.start-=head/24000;p.end-=head/24000}
  // Resample with the same FFmpeg filter as the local CPU exporter.
  const audio=require('node:child_process').execFileSync(require('@ffmpeg-installer/ffmpeg').path,
   ['-v','error','-f','f32le','-ar','24000','-ac','1','-i','pipe:0','-ar','48000','-f','f32le','pipe:1'],
   {input:Buffer.from(data.buffer,data.byteOffset+head*4,(tail-head)*4),maxBuffer:32000000})
  parts.push({audio,words:[],phones:timing,engine:'kokoro'})
  try{await onLine?.(parts.length,lines.length)}
  catch(cause){throw Object.assign(Error('Render progress interrupted',{cause}),{code:'PROGRESS_WRITE'})}
 }
 return parts
}
module.exports={batch,timeline,phones}
