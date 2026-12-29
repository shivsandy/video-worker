const {execFileSync}=require('node:child_process'),fs=require('node:fs')
const ff=require('@ffmpeg-installer/ffmpeg').path
const rate=48000
function stamp(s){return new Date(Math.round(s*1000)).toISOString().slice(11,23).replace('.',',')}
const {EdgeTTS}=require('node-edge-tts')
async function mix(plan,dir){
 const voice=new EdgeTTS({voice:process.env.REEL_VOICE||'en-US-AriaNeural',lang:'en-US',outputFormat:'audio-24khz-96kbitrate-mono-mp3',rate:process.env.REEL_VOICE_RATE||'-2%',pitch:process.env.REEL_VOICE_PITCH||'+0Hz',timeout:10000,saveSubtitles:true})
 const audio=new Float32Array(rate*plan.duration)
 const captions=[]
 function caption(subtitle,start,length,boundaries=[],tempo=1){
  const words=subtitle.split(' ')
  const timed=boundaries.length===words.length&&boundaries.every((item,i)=>
   Number.isFinite(item.start)&&item.start>=0&&item.start<length*tempo*1000&&
   (i===0||item.start>boundaries[i-1].start))
  const at=i=>start+(timed&&i<words.length?boundaries[i].start/(tempo*1000):length*i/words.length)
  for(let j=0;j<words.length;){
   const remaining=words.length-j
   const size=Math.ceil(remaining/Math.ceil(remaining/5))
   const end=j+size
   captions.push([captions.length+1,stamp(at(j))+' --> '+stamp(at(end)),words.slice(j,end).join(' ')].join('\n'))
   j=end
  }
 }
 const voiceDeadline=Date.now()+85000
 for(const [i,shot] of plan.shots.entries()){
  const wav=dir+'/'+i+'.wav'
  const mp3=dir+'/'+i+'.mp3'
  if(!plan.voiceWarning&&Date.now()>voiceDeadline)plan.voiceWarning='Voice service slow. Remaining scenes use captions only.'
  if(!plan.voiceWarning){
   try{await voice.ttsPromise(shot.subtitle,mp3)}
   catch(e){plan.voiceWarning=String(e.message).includes('429')?'Voice service rate limited. Remaining scenes use captions only.':'Voice service unavailable. Remaining scenes use captions only.'}
  }
  if(plan.voiceWarning){
   caption(shot.subtitle,shot.start,shot.duration)
   continue
  }
  const read=tempo=>execFileSync(ff,['-v','error','-i',wav,'-af','atempo='+tempo+',volume=1.1','-ar','48000','-ac','1','-f','f32le','-'],{maxBuffer:32000000})
  execFileSync(ff,['-v','error','-y','-i',mp3,'-ar','48000','-ac','1',wav],{maxBuffer:32000000})
  let speech=read(1)
  const speed=speech.length/4/rate/(shot.duration-.22)
  if(speed>1.55)throw Error('Shorten narration in scene '+(i+1)+' or increase duration.')
  const tempo=speed>1?Math.min(1.65,speed*1.025):1
  if(tempo>1)speech=read(tempo)
  const len=speech.length/4
  if(len>rate*(shot.duration-.1))throw Error('Speech exceeds scene '+(i+1))
  const start=shot.start+.09
  for(let j=0;j<len;j++)audio[Math.round(start*rate)+j]=speech.readFloatLE(j*4)
  const boundaries=fs.existsSync(mp3+'.json')?JSON.parse(fs.readFileSync(mp3+'.json','utf8')):[]
  caption(shot.subtitle,start,len/rate,boundaries,tempo)
  fs.unlinkSync(wav)
  fs.unlinkSync(mp3)
 }
 fs.writeFileSync(dir+'/captions.srt',captions.join('\n\n')+'\n')
 let seed=34,low=0
 const {sin,PI,exp}=Math
 const tone=(hz,t)=>sin(2*PI*hz*t)
 const calm=plan.shots.some(s=>['taj','marble','inlay','commission','foundation','dome'].includes(s.location))
 const step=calm?.52:.39
 const scale=calm?[0,7,14,15,10,7,3,5,12,10,7,2,5,3,7,10]:[0,4,7,14,9,7,4,2,5,9,12,16,11,7,2,4]
 for(const shot of plan.shots){
  const hits=require('./battle.cjs').cues(shot).map(frame=>frame*rate/24)
  let impact=-Infinity,index=0
  for(let k=0;k<shot.duration*rate;k++){
   const j=shot.start*rate+k,t=j/rate,u=k/rate
   const beat=Math.floor(t/step),p=t%step
   const freq=220*2**(scale[beat%16]/12)
   const pluck=(tone(freq,p)+.25*tone(2*freq,p))*exp(-6*p)*Math.min(1,100*p)
   const bass=tone(110,t)+.48*tone(165,t)
   const music=.039*pluck+.016*bass*(.7+.3*sin(3*t))
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   const noise=seed/2147483648-1
   low+=.06*(noise-low)
   const q=u%.84
   const fx=['marble','foundation','dome','inlay'].includes(shot.location)?
    (.12*noise+.065*tone(845,q))*exp(-49*q):
    low*.08*(.6+.4*sin(2*u))+.033*tone(490,u)*exp(-5*u)
   if(k===hits[index]){impact=u;index++}
   const strike=u-impact>.4?0:(.24*noise+.35*tone(85,u-impact))*exp(-13*(u-impact))
   audio[j]=Math.tanh(audio[j]+(music+fx+strike)*Math.min(1,t*3,(plan.duration-t)*2))
  }
 }
 fs.writeFileSync(dir+'/mix.raw',Buffer.from(audio.buffer,0,audio.byteLength-4096))
}
module.exports=mix


