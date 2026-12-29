const {execFileSync}=require('node:child_process')
const ff=require('@ffmpeg-installer/ffmpeg').path
const {EdgeTTS}=require('node-edge-tts')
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
async function decode(voice,text,checkpoint,key){
 const load=()=>collect(voice,text)
 const {mp3,words}=checkpoint?await checkpoint(key,load):await load()
 const audio=execFileSync(ff,['-v','error','-i','pipe:0',...pcm,'pipe:1'],{
  input:Buffer.from(mp3,'base64'),maxBuffer:48000000,windowsHide:true
 })
 return {audio,words}
}
async function narrate(plan,checkpoint){
 const synthesize=(voice,text,key='script')=>decode(voice,text,checkpoint,key)
 const makeVoice=name=>new EdgeTTS({voice:name||process.env.REEL_VOICE||'en-US-AriaNeural',lang:'en-US',
  outputFormat:'audio-24khz-96kbitrate-mono-mp3',rate:process.env.REEL_VOICE_RATE||'-2%',
  pitch:process.env.REEL_VOICE_PITCH||'+0Hz',timeout:25000,saveSubtitles:true})
 const voice=makeVoice()
 const script=plan.shots.map(s=>/[.!?]$/.test(s.subtitle)?s.subtitle:s.subtitle+'.').join(' ')
 const deadline=Date.now()+85000
 try{
  if(plan.shots.some(s=>s.voice)){
   const parts=[]
   for(const shot of plan.shots){if(Date.now()>deadline)throw Error('Voice timeout');parts.push(await synthesize(makeVoice(shot.voice),shot.subtitle,shot.start))}
   return parts
  }
  const {words,audio}=await synthesize(voice,script)
  const parts=split(plan.shots,words,audio)
  if(parts)return parts
  if(plan.shots.length===1)return [{audio,words:[]}]
  // Expanded numbers, abbreviations and compound words can break the 1:1
  // mapping. Never guess a cut in the middle of a spoken word.
  const separate=[]
  for(const shot of plan.shots){
   if(Date.now()>deadline)throw Error('Voice timeout')
   separate.push(await synthesize(voice,shot.subtitle,shot.start))
  }
  return separate
 }catch(e){
  plan.voiceWarning=String(e.message).includes('429')?'Voice service rate limited. This render uses captions only.':'Voice service unavailable. This render uses captions only.'
  return []
 }
}
function fit(audio,seconds,index){
 const speed=audio.length/4/rate/(seconds-.22)
 if(speed>1.55)throw Error('Shorten narration in scene '+(index+1)+' or increase duration.')
 const tempo=speed>1?Math.min(1.65,speed*1.025):1
 const speech=execFileSync(ff,['-v','error',...pcm,'-i','pipe:0','-af','atempo='+tempo+',volume=1.1',...pcm,'pipe:1'],
  {input:audio,maxBuffer:32000000,windowsHide:true})
 if(speech.length/4>rate*(seconds-.1))throw Error('Speech exceeds scene '+(index+1))
 return {speech,tempo}
}
module.exports={split,narrate,fit}

