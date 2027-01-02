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
 if(parts.some(p=>p?.fallback))report.add('Kokoro unavailable. Generated lines rendered with Edge and estimated mouth timing.')
 const owners=new Map(),providers=new Map()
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
  if(provider!=='supplied'){
   const bank=provider+'-'+voice
   if(owners.has(bank)&&owners.get(bank)!==speaker)report.add('Shared voice for '+owners.get(bank)+' and '+speaker)
   owners.set(bank,speaker)
  }
  if(providers.has(speaker)&&providers.get(speaker)!==provider)report.add('Mixed audio sources for '+speaker)
  providers.set(speaker,provider)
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
  const {voicePan}=require('./impact-audio.cjs')
  let pan=voicePan(shot,line,line.at+.09)
  for(let b=Math.floor(start*100);b<Math.ceil((start+len/rate)*100);b++){
   pan+=.18*(voicePan(shot,line,b*.01-shot.start)-pan)
   pans[b]=pan
  }
  const offsetSamples=Math.round(start*rate)
  if(speech.byteOffset%4===0&&offsetSamples+len<=audio.length)
   audio.set(new Float32Array(speech.buffer,speech.byteOffset,len),offsetSamples)
  else for(let j=0;j<len;j++)audio[offsetSamples+j]=speech.readFloatLE(j*4)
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
 const scoreEngine=require('./score.cjs'),impactEngine=require('./impact-audio.cjs')
 const levels=scoreEngine.setup(plan),music=scoreEngine.compose(plan,media.score,levels)
 let voiceEnergy=0,scoreEnergy=0,seed=plan.generationSeed??34,low=0,footsteps=0,customHits=0
 const types=new Map()
 for(const shot of plan.shots){
  const foley=stereo.foley(shot),ambience=sound.ambience(shot,false)
  const strikes=impactEngine.bus(shot,plan.media?.bindings)
  const feet=sound.steps(shot)
  footsteps+=feet.length
  for(const e of strikes.list){
   types.set(e.kind,(types.get(e.kind)||0)+1)
   if(e.replace)customHits++
  }
  const task=shot.interaction?.kind,step=sound.surface(shot.location)
  const shakeAt=shot.action==='handshake'?shot.duration*.25:Infinity
  let foot=0,last=-1
  for(let k=0;k<shot.duration*rate;k++){
   const j=shot.start*rate+k,t=j/rate,u=k/rate
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   const noise=seed/2147483648-1
   low+=.06*(noise-low)
   strikes.tick(k,noise,low)
   if(foot<feet.length&&u>=feet[foot])last=feet[foot++]
   const walk=u-last<.23?step(u-last,noise,low):0
   const dt=task==='hammer'?(u+3*Math.PI/14)%(2*Math.PI/7):u-shot.duration*.45
   const touch=u-shakeAt
   const contact=touch>=0&&touch<.14?(.094*noise+.14*Math.sin(980*touch))*Math.exp(-38*touch):task==='stir'?low*.19*(1+Math.sin(5*u)):dt>=0&&dt<.25?
    task==='hammer'?(.18*noise+.14*Math.sin(4775*dt))*Math.exp(-27*dt):task==='crack'?.26*noise*Math.exp(-45*dt):0:0
   const block=Math.floor(j/480),pan=pans[block],speech=audio[j]
   const fade=Math.min(1,t*3,(plan.duration-t)*2)
   const room=Math.min(1,u*25,(shot.duration-u)*25)
   const a=(j%480)/480
   const duck=gain[block]+((gain[block+1]??gain[block])-gain[block])*a
   const score=music.sample(j)*levels.music*duck
   const weather=room*levels.ambience*(ambience(u,noise,low)+.04*low+.0018*noise)*(.62+.38*duck)
   if(Math.abs(speech)>.005){voiceEnergy+=speech*speech;scoreEnergy+=score*score}
   const fx=levels.effects*(.72+.28*duck)
   const center=score+weather+fx*(room*foley(u,noise,low)+walk+contact+(media.fx?.[j]||0))
   const side=.21*score*Math.sin(.8*t)+.13*weather+walk*fx*(foot%2?.15:-.15)
   output[j*2]=Math.tanh(speech*Math.sqrt(1-pan)+(center-side+fx*strikes.left)*fade)
   output[j*2+1]=Math.tanh(speech*Math.sqrt(1+pan)+(center+side+fx*strikes.right)*fade)
  }
 }
 if(voiceEnergy&&scoreEnergy>voiceEnergy*.25)report.add('Music within 6 dB of dialogue')
 sound.normalize(output,.10,.86)
 const allowSilent=!segments.length&&plan.muteScore&&!levels.ambience&&!levels.effects
 plan.audioReport=stereo.validate(output,plan.duration,segments,cues,report,allowSilent)
 plan.audioReport.mix={levels,moods:music.moods,footsteps,impacts:Object.fromEntries(types),custom_hits:customHits,
  speech_over_music_db:voiceEnergy&&scoreEnergy?+(10*Math.log10(voiceEnergy/scoreEnergy)).toFixed(1):null}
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




