const fs=require('node:fs')
const {narrate,fit}=require('./speech.cjs')
const rate=48000
function stamp(s){return new Date(Math.round(s*1000)).toISOString().slice(11,23).replace('.',',')}
async function mix(plan,dir,checkpoint){
 const audio=new Float32Array(rate*plan.duration)
 const captions=[]
 function caption(subtitle,start,length,boundaries=[],tempo=1,speaker){
  const words=subtitle.split(' ')
  const timed=boundaries.length===words.length&&boundaries.every((item,i)=>
   Number.isFinite(item.start)&&item.start>=0&&item.start<length*tempo*1000&&
   (i===0||item.start>boundaries[i-1].start))
  const at=i=>start+(timed&&i<words.length?boundaries[i].start/(tempo*1000):length*i/words.length)
  for(let j=0;j<words.length;){
   const remaining=words.length-j
   const size=Math.ceil(remaining/Math.ceil(remaining/5))
   const end=j+size
   captions.push([captions.length+1,stamp(at(j))+' --> '+stamp(at(end)),(speaker?speaker.toUpperCase()+': ':'')+words.slice(j,end).join(' ')].join('\n'))
   j=end
  }
 }
 const {mouthFrames,lines}=require('./dialogue.cjs')
 const segments=lines(plan)
 const parts=segments.length?await narrate({...plan,shots:segments},checkpoint):[]
 const local=new Set(),silent=new Set()
 for(const shot of plan.shots)if(shot.procedural)shot.visemes=Array.from({length:shot.duration*24},()=>({shape:'closed',open:0}))
 for(const [i,line] of segments.entries()){
  const shot=plan.shots[line.index]
  let fitted
  if(parts[i]){
   try{fitted=fit(parts[i].audio,line.duration,line.index)}
   catch(e){if(!parts[i].offline)throw e}
  }
  if(!fitted){
   silent.add(line.index+1)
   if(shot.captions!==false)caption(line.subtitle,line.start,line.duration,[],1,line.speaker)
   continue
  }
  if(parts[i].offline)local.add(line.index+1)
  const {speech,tempo}=fitted
  const len=speech.length/4,start=line.start+.09
  for(let j=0;j<len;j++)audio[Math.round(start*rate)+j]=speech.readFloatLE(j*4)
  if(shot.procedural){
   const visemes=mouthFrames(line.subtitle,parts[i].words,speech,tempo,line.duration,line.speaker)
   for(let j=0;j<visemes.length;j++){
    const frame=Math.round((line.at+.09)*24)+j
    if(frame<shot.visemes.length)shot.visemes[frame]=visemes[j]
   }
  }
  if(shot.captions!==false)caption(line.subtitle,start,len/rate,parts[i].words,tempo,line.speaker)
 }
 plan.voiceWarning=[local.size?'Offline voice in scenes '+[...local].join(', ')+'.':'',
  silent.size?'Captions only or no speech in scenes '+[...silent].join(', ')+'.':''].filter(Boolean).join(' ')||undefined
 fs.writeFileSync(dir+'/captions.srt',captions.join('\n\n')+'\n')
 const sound=require('./sound.cjs'),gain=sound.duck(audio)
 let seed=34,low=0
 const {sin,PI,exp}=Math
 const tone=(hz,t)=>sin(2*PI*hz*t)
 const calm=plan.shots.some(s=>['taj','marble','inlay','commission','foundation','dome'].includes(s.location))
 const step=calm?.52:.39
 const scale=calm?[0,7,14,15,10,7,3,5,12,10,7,2,5,3,7,10]:[0,4,7,14,9,7,4,2,5,9,12,16,11,7,2,4]
 for(const shot of plan.shots){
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
   audio[j]=Math.tanh(audio[j]+(music*gain[Math.floor(j/480)]+fx+strike+contact+ambience(u,noise,low))*Math.min(1,t*3,(plan.duration-t)*2))
  }
 }
 sound.normalize(audio,.10,.88)
 fs.writeFileSync(dir+'/mix.raw',Buffer.from(audio.buffer,0,audio.byteLength))
}
module.exports=mix




