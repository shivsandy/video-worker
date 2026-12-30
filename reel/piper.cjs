// Only local operator settings can select a binary or model.
const {execFileSync}=require('node:child_process')
function piper(text,voice,env=process.env,run=execFileSync){
 if(env.VERCEL||!env.PIPER_BIN)return
 const id=(voice||'en-US-AriaNeural').slice(6,-6).toUpperCase()
 const model=env['PIPER_MODEL_'+id]||(id==='CHRISTOPHER'&&env.PIPER_MODEL_DAVIS)||env.PIPER_MODEL
 if(!model)return
 const wav=run(env.PIPER_BIN,['--model',model,'--output_file','-'],
  {input:text+'\n',timeout:20000,maxBuffer:16000000,windowsHide:true,stdio:['pipe','pipe','pipe']})
 if(wav.toString('ascii',0,4)!=='RIFF')throw Error('Piper did not return WAV')
 return wav
}
module.exports=piper
