const fs=require('node:fs')
const {narrate,fit}=require('./speech.cjs')
const rate=48000
function stamp(s){return new Date(Math.round(s*1000)).toISOString().slice(11,23).replace('.',',')}
async function mix(plan,dir,checkpoint,stage){
 const audio=new Float32Array(rate*plan.duration)
 const stereo=require('./stereo.cjs')
 const output=new Float32Array(audio.length*2)
 const pans=new Float32Array(Math.ceil(audio.length/480))
 const styled=require('./captions.cjs').track()
 const captions=[],cues=[],report=new Set()
 function caption(subtitle,start,length,starts,speaker){
  const words=subtitle.trim().split(/\s+/)
  const at=i=>start+(starts[i]??length)
  for(let j=0;j<words.length;){
   const remaining=words.length-j
   const size=Math.ceil(remaining/Math.ceil(remaining/5))
   let end=j+size
   while(end>j+1&&words.slice(j,end).join(" ").length>35)end--
   styled.add(at(j),at(end),speaker,words.slice(j,end).join(" "))
   cues.push([at(j),at(end)])
   captions.push([captions.length+1,stamp(at(j))+' --> '+stamp(at(end)),(speaker?speaker.toUpperCase()+': ':'')+words.slice(j,end).join(' ')].join('\n'))
   j=end
  }
 }
 const {mouthFrames,lines}=require('./dialogue.cjs')
 const segments=lines(plan).map(l=>require('./direction.cjs').direct(plan.shots[l.index],l))
 let last=Date.now()
 async function audioProgress(done,total){
  if(!stage||done<total&&Date.now()-last<5000)return
  last=Date.now()
  await stage({stage:'audio',audio_lines_completed:done,audio_lines_total:total,progress:5+Math.floor(9*done/total)})
 }
 const media=require('./media.cjs').tracks(plan)
 const missing=segments.filter((_,i)=>!media.voices.has(i))
 const generated=missing.length?await narrate({...plan,shots:missing},checkpoint,undefined,audioProgress):[]
 let next=0
 const parts=segments.map((_,i)=>media.voices.get(i)||generated[next++])
 if(parts.some(p=>p?.fallback))report.add('Kokoro unavailable. Entire cast rendered with Edge and estimated mouth timing.')
 const local=new Set(),fps=require('./profiles.cjs').profile(plan.quality).fps
 const cast=new Map()
 for(const shot of plan.shots)if(shot.procedural){
  shot.visemeFps=fps
  shot.visemes=Array.from({length:shot.duration*fps},()=>({shape:'closed',open:0}))
 }
 for(const [i,line] of segments.entries()){
  const shot=plan.shots[line.index]
  if(!parts[i])throw Error('Missing dialogue in scene '+(line.index+1))
  const provider=parts[i].engine||(parts[i].offline?'basic':'edge')
  const voice=provider==='supplied'?'recording':line.voice==='en-US-DavisNeural'?'en-US-ChristopherNeural':
   line.voice||(provider==='edge'&&process.env.REEL_VOICE)||'en-US-AriaNeural'
  const speaker=line.speaker||'Narrator'
  const key=JSON.stringify([speaker,provider,voice])
  if(!cast.has(key))cast.set(key,{speaker,provider,voice,lines:0})
  cast.get(key).lines++
  if(parts[i].offline)local.add(line.index+1)
  const {speech,tempo}=fit(parts[i].audio,line.duration,line.index)
  if(parts[i].phones)parts[i].words=require('./alignment.cjs').words(parts[i].phones,line.subtitle)
  require('./performance.cjs').perform(speech,line)
  stereo.checkLine(speech,line,report)
  const len=speech.length/4,start=line.start+.09
  if(shot.camera==='directed')(shot.spans??=[]).push({speaker:line.speaker,delivery:line.delivery,at:line.at+.09,duration:len/rate})
  const starts=require('./dialogue.cjs').wordStarts(line.subtitle,parts[i].words,speech,tempo)
  pans.fill(line.pan,Math.floor(start*100),Math.ceil((start+len/rate)*100))
  for(let j=0;j<len;j++)audio[Math.round(start*rate)+j]=speech.readFloatLE(j*4)
  if(shot.procedural){
   const first=Math.ceil((line.at+.09)*fps-1e-8),offset=first/fps-(line.at+.09)
   const visemes=mouthFrames(line.subtitle,parts[i].words,speech,tempo,len/rate,line.speaker,starts,parts[i].phones,fps,offset)
   for(let j=0;j<visemes.length;j++){
    const frame=first+j
    if(frame<shot.visemes.length&&j/fps+offset<len/rate)shot.visemes[frame]={...visemes[j],face:line.face,active:true}
   }
  }
  if(shot.captions!==false)caption(line.subtitle,start,len/rate,starts,line.speaker)
 }
 if(local.size)report.add('Basic test voice in scenes '+[...local].join(', '))
 fs.writeFileSync(dir+'/captions.ass',styled.serialize())
 fs.writeFileSync(dir+'/captions.srt',captions.join('\n\n')+'\n')
 const sound=require('./sound.cjs'),gain=sound.duck(audio)
 let voiceEnergy=0,scoreEnergy=0
 let seed=34,low=0
 const {sin,PI,exp}=Math
 const tone=(hz,t)=>sin(2*PI*hz*t)
 const calm=plan.shots.some(s=>['taj','marble','inlay','commission','foundation','dome'].includes(s.location))
 const step=calm?.52:.39
 const scale=calm?[0,7,14,15,10,7,3,5,12,10,7,2,5,3,7,10]:[0,4,7,14,9,7,4,2,5,9,12,16,11,7,2,4]
 for(const shot of plan.shots){
  const foley=stereo.foley(shot)
  const ambience=sound.ambience(shot)
  const hits=(shot.procedural?require('./motion.cjs').impactTimes(shot).map(t=>Math.round(t*rate)):require('./battle.cjs').cues(shot).map(frame=>Math.round(frame*rate/24)))
  const task=shot.interaction?.kind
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
   const dt=task==='hammer'?(u+3*Math.PI/14)%(2*Math.PI/7):u-shot.duration*.45
   const contact=task==='stir'?low*.19*(1+sin(5*u)):dt>=0&&dt<.25?
    task==='hammer'?(.18*noise+.14*tone(760,dt))*exp(-27*dt):task==='crack'?.26*noise*exp(-45*dt):0:0
   const block=Math.floor(j/480),pan=pans[block],speech=audio[j]
   const fade=Math.min(1,t*3,(plan.duration-t)*2)
   const room=Math.min(1,u*25,(shot.duration-u)*25)
   const score=(plan.muteScore?0:media.score?media.score[j%media.score.length]*.15:music)*gain[block],weather=ambience(u,noise,low)
   if(Math.abs(speech)>.005){voiceEnergy+=speech*speech;scoreEnergy+=score*score}
   const bed=room*(fx+weather+foley(u,noise,low))
   const center=score+bed+strike+contact+(media.fx?.[j]||0)
   const side=.23*score*sin(.8*t)+room*(.15*weather+.004*low)+strike*.18*((index%2)*2-1)
   output[j*2]=Math.tanh(speech*Math.sqrt(1-pan)+(center-side)*fade)
   output[j*2+1]=Math.tanh(speech*Math.sqrt(1+pan)+(center+side)*fade)
  }
  if(hits.length!==index)report.add('Missing impact cue at '+shot.start+'s')
 }
 if(voiceEnergy&&scoreEnergy>voiceEnergy*.25)report.add('Music within 6 dB of dialogue')
 sound.normalize(output,.10,.86)
 plan.audioReport=stereo.validate(output,plan.duration,segments,cues,report)
 plan.captionCount=captions.length
 plan.audioReport.cast=[...cast.values()]
 plan.audioReport.viseme_fps=fps
 plan.audioReport.phoneme_lines=parts.filter(p=>p.phones?.length).length
 plan.audioReport.phonemes=parts.reduce((n,p)=>n+(p.phones?.length||0),0)
 plan.audioReport.providers=[...new Set(parts.map(p=>p.engine||(p.offline?'basic':'edge')))]
 plan.voiceWarning=[...report].join(' · ')||undefined
 fs.writeFileSync(dir+'/mix.raw',Buffer.from(output.buffer))
}
module.exports=mix




