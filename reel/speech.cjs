const {execFileSync}=require('node:child_process')
const ff=require('@ffmpeg-installer/ffmpeg').path
const {EdgeTTS}=require('node-edge-tts')
const {profiles}=require('./voices.cjs')
const rate=48000
const pcm=['-ar',String(rate),'-ac','1','-f','f32le']
function split(shots,words,bytes){
 const counts=shots.map(s=>s.subtitle.split(' ').length)
 if(counts.reduce((sum,v)=>sum+v,0)!==words.length)return null
 if(words.some((w,i)=>!Number.isFinite(w.start)||!Number.isFinite(w.end)||w.end<w.start||
    w.start<0||w.start*rate/1000>=bytes.length/4||(i&&w.start<=words[i-1].start)))return null
 let start=0,offset=0
 return counts.map(count=>{
  const slice=words.slice(offset,offset+count)
  offset+=count
  // Keep the pause between phrases on either side of the cut.
  const next=words[offset],last=slice[count-1]
  const end=next?Math.floor(Math.min(next.start,(last.end+next.start)/2)*rate/1000):bytes.length/4
  const result={audio:bytes.subarray(start*4,end*4),words:slice.map(w=>({start:w.start-start*1000/rate}))}
  start=end
  return result
 })
}
async function collect(voice,text){
 const chunks=[],words=[]
 for await(const chunk of voice.streamAudio(text)){
  if(Buffer.isBuffer(chunk))chunks.push(chunk)
  else words.push(chunk)
 }
 if(!chunks.length)throw Error('No audio received')
 return {mp3:Buffer.concat(chunks).toString('base64'),words}
}
function decode({mp3,words}){
 const audio=execFileSync(ff,['-v','error','-i','pipe:0',...pcm,'pipe:1'],{
  input:Buffer.from(mp3,'base64'),maxBuffer:48000000,windowsHide:true
 })
 return {audio,words}
}
function offline(text,voice){
 const m=require('mespeak')
 if(!m.isConfigLoaded())m.loadConfig(require('mespeak/src/mespeak_config.json'))
 if(!m.getDefaultVoice())m.loadVoice(require('mespeak/voices/en/en-us.json'))
 const {variant,speed,pitch}=profiles[voice]||profiles['en-US-AriaNeural']
 const wav=m.speak(text,{rawdata:'buffer',speed,pitch,variant})
 if(!wav?.length)throw Error('No offline speech')
 const audio=execFileSync(ff,['-v','error','-i','pipe:0',...pcm,'pipe:1'],{input:wav,maxBuffer:32000000,windowsHide:true})
 return {audio,words:[],offline:true}
}
async function narrate(plan,checkpoint,Voice=EdgeTTS,onLine){
 plan={...plan,shots:plan.shots.map(s=>s.voice==='en-US-DavisNeural'?{...s,voice:'en-US-ChristopherNeural'}:s)}
 const describe=e=>String(e?.message||e?.code||'unknown speech error')
  .replace(/https?:\/\/\S+|Bearer\s+\S+|[A-Za-z0-9_-]{32,}/gi,'[redacted]').split('\n')[0].slice(0,120)
 let kokoroError,edgeError
 const hosted=process.env.VERCEL==='1'
 const strict=plan.speech_engine==='kokoro',edge=plan.speech_engine==='edge'
 if(!hosted&&strict&&!process.env.KOKORO_DIR)throw Error('Kokoro unavailable. Configure KOKORO_DIR.')
 if(!hosted&&edge&&process.env.REEL_OFFLINE==='1')throw Error('Edge speech requires network access.')

 if(!edge&&(hosted||process.env.KOKORO_DIR&&process.env.REEL_NODE_TTS==='1')&&(strict||Voice===EdgeTTS)){
  try{
   return await require('./kokoro.cjs').batch(plan.shots,hosted?undefined:process.env.KOKORO_DIR,onLine)
  }catch(err){
   if(err?.code==='PROGRESS_WRITE')throw err
   console.warn('Kokoro batch unavailable',err.code||err.name)
   kokoroError=describe(err)
   if(strict)throw Error('Kokoro unavailable: '+kokoroError)
   if(hosted)plan.shots=plan.shots.map(s=>({...s,fallback:true}))
  }
 }
 if(!hosted&&!edge&&(process.env.KOKORO_DIR||process.env.PIPER_BIN||process.env.REEL_OFFLINE==='1')){
  const decodeWav=wav=>execFileSync(ff,['-v','error','-i','pipe:0',...pcm,'pipe:1'],{input:wav,maxBuffer:32000000})
  if(process.env.KOKORO_DIR){
   try{return require('./neural.cjs').batch(plan.shots,decodeWav)}
   catch(e){
    if(strict||!process.env.PIPER_BIN)throw e
    console.warn('Kokoro failed. Retrying entire cast with configured Piper models.')
   }
  }
  if(process.env.PIPER_BIN){
   const used=new Set(plan.shots.map(s=>s.voice||'en-US-AriaNeural'))
   const models=new Set([...used].map(v=>require('./piper.cjs').modelFor(v,process.env)))
   if(models.has(undefined)||models.size!==used.size)throw Error('Configure a distinct Piper model for every voice.')
   return plan.shots.map(s=>({audio:decodeWav(require('./piper.cjs')(s.subtitle,s.voice)),words:[],engine:'piper'}))
  }
  if(process.env.REEL_ALLOW_BASIC_VOICE!=='1')throw Error('Set KOKORO_DIR or configure Piper. For basic test speech explicitly set REEL_ALLOW_BASIC_VOICE=1.')
  return plan.shots.map(s=>offline(s.subtitle,s.voice))
 }
 const {digest}=require('./jobs.cjs')
 const deadline=Date.now()+85000
 const requests=new Map()
 let limited=false
 function synthesize(name,text,legacy,pace=0){
  const settings={voice:name||process.env.REEL_VOICE||'en-US-AriaNeural',lang:'en-US',
   outputFormat:'audio-24khz-96kbitrate-mono-mp3',rate:pace?(pace>0?'+':'')+pace+'%':process.env.REEL_VOICE_RATE||'+0%',
   pitch:process.env.REEL_VOICE_PITCH||'+0Hz',timeout:25000,saveSubtitles:true}
  const key=digest(['directed-v2',settings,text])
  if(!requests.has(key)){
   const load=async()=>{
    if(limited||Date.now()>=deadline)throw Error('Speech deferred')
    try{return await collect(new Voice(settings),text)}
    catch(e){
     if(/429|rate limit/i.test(e.message))limited=true
     if(limited||Date.now()+25000>=deadline)throw e
     return collect(new Voice(settings),text)
    }
   }
   const task=(async()=>{
    const part=checkpoint?await checkpoint(key,load,legacy):await load()
    return decode(part)
   })()
   requests.set(key,task)
  }
  return requests.get(key)
 }
 const shots=plan.shots
 const parts=Array(shots.length)
 let cursor=0
 async function next(){
  while(cursor<shots.length){
   const i=cursor++,shot=shots[i]
   try{parts[i]=await synthesize(shot.voice,shot.subtitle,shot.start,shot.pace)}
   catch(e){
    edgeError??=describe(e)
    // Never switch timbre mid-conversation unless explicitly requested.
    parts[i]=null
    if(!edge&&!hosted&&process.env.REEL_ALLOW_BASIC_VOICE==='1'){
     try{parts[i]=offline(shot.subtitle,shot.voice)}catch{}
    }
   }
  }
 }
 // Preserve the single-request path for ordinary narration.
 if(!shots.some(s=>s.voice||s.pace||s.fallback)){
  const script=shots.map(s=>/[.!?]$/.test(s.subtitle)?s.subtitle:s.subtitle+'.').join(' ')
  try{
   const {words,audio}=await synthesize(null,script,'script')
   const splitParts=split(shots,words,audio)
   if(splitParts)return splitParts
   if(shots.length===1)return [{audio,words:[]}]
  }catch(e){if(/429|rate limit/i.test(e.message))limited=true}
 }
 await Promise.all([next(),next()])
 if(hosted&&Voice===EdgeTTS&&parts.some(p=>!p))
  throw Error((kokoroError?'Kokoro unavailable: '+kokoroError+'. ':'')+'Edge speech failed: '+edgeError)
 if(shots.some(s=>s.fallback))for(const part of parts)if(part)part.fallback=true
 return parts
}
function fit(audio,seconds,index){
 // Keep word offsets intact. Only remove surplus trailing silence on tight lines.
 if(audio.length/4>rate*(seconds-.15)){
  let end=audio.length/4
  while(end>0&&Math.abs(audio.readFloatLE((end-1)*4))<.001)end--
  if(end)audio=audio.subarray(0,(end+Math.round(.085*rate))*4)
 }
 const speed=audio.length/4/rate/(seconds-.15)
 if(speed>1.18)throw Error('Shorten narration in scene '+(index+1)+' or increase duration.')
 const tempo=speed>1?Math.min(1.18,speed*1.005):1
 const speech=tempo===1?Buffer.from(audio):execFileSync(ff,['-v','error',...pcm,'-i','pipe:0','-af','atempo='+tempo,...pcm,'pipe:1'],
  {input:audio,maxBuffer:32000000,windowsHide:true})
 if(speech.length/4>rate*(seconds-.1))throw Error('Speech exceeds scene '+(index+1))
 require('./sound.cjs').normalize(new Float32Array(speech.buffer,speech.byteOffset,speech.length/4),.14,.82)
 return {speech,tempo}
}
module.exports={split,narrate,fit}
