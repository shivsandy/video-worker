// Only public weights cross this boundary. Never send dialogue or user IDs.
const {createHash}=require('node:crypto')
const fs=require('node:fs/promises'),path=require('node:path')
const root='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/'
const sums={
 'model_quantized.onnx':'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
 'af_bella.bin':'f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b',
 'af_heart.bin':'d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b',
 'am_fenrir.bin':'c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43',
 'am_michael.bin':'1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1'
}
async function load(name,dir){
 if(!Object.hasOwn(sums,name))throw Error('Unknown model asset')
 let data
 if(dir)data=await fs.readFile(path.join(dir,name))
 else{
  const url=root+(name.endsWith('.bin')?'voices/':'onnx/')+name
  const res=await fetch(url,{signal:AbortSignal.timeout(35000)})
  if(!res.ok)throw Error('Model download status '+res.status)
  const size=name.endsWith('.bin')?522240:92361116
  data=Buffer.allocUnsafe(size)
  let n=0
  for await(const chunk of res.body){
   if(n+chunk.length>size)throw Error('Oversized model asset')
   data.set(chunk,n)
   n+=chunk.length
  }
  if(n!==size)throw Error('Incomplete model asset')
 }
 if(createHash('sha256').update(data).digest('hex')!==sums[name])throw Error('Wrong model asset digest')
 return data
}
// ONNX GraphProto fields 13 (value_info) and 12 (output) use the same
// ValueInfoProto. Promote the duration tensor on the verified graph only.
function timedGraph(data){
 const offset=data.lastIndexOf(Buffer.from('j8\n\x16/encoder/Clip_output_0'))
 if(offset!==92211357)throw Error('Missing Kokoro token durations')
 data[offset]=0x62
 return data
}
module.exports={load,timedGraph,sums}
