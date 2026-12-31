// Providers without token durations fall back to word timing plus speech energy.
function mouthShape(letter){
 if(/^(ph|th|f|v)$/i.test(letter))return 'teeth'
 if(/^(sh|ch|oo|ou)$/i.test(letter))return 'round'
 if(/[bmp]/i.test(letter))return 'closed'
 if(/[ouqw]/i.test(letter))return 'round'
 if(/[eiys]/i.test(letter))return 'wide'
 return 'open'
}
function wordStarts(text,words,speech,tempo){
 const rate=48000,len=speech.length/4,tokens=text.trim().split(/\s+/)
 // Estimate word boundaries from cumulative voiced samples when TTS omits timestamps.
 const weights=tokens.map(w=>Math.max(2,w.length)),total=weights.reduce((a,b)=>a+b,0)
 const activity=[]
 let energy=0,weight=0,cursor=0
 if(words.length===tokens.length&&words.every((w,i)=>Number.isFinite(w.start)&&w.start>=0&&w.start<1000*tempo*len/rate&&(!i||w.start>words[i-1].start)))return words.map(w=>w.start/(1000*tempo))
 {
  for(let j=0;j<len;j+=480){
   let peak=0
   for(let k=j;k<Math.min(j+480,len);k+=8)peak=Math.max(peak,Math.abs(speech.readFloatLE(k*4)))
   activity.push(energy+=Math.min(1,peak*20))
  }
 }
 function estimate(i){
  const goal=weight/total*energy
  weight+=weights[i]
  while(cursor<activity.length&&activity[cursor]<=goal)cursor++
  return energy?cursor*.01:len/rate*i/tokens.length
 }
 const starts=tokens.map((_,i)=>estimate(i))
 return starts.every((v,i)=>v<len/rate&&(!i||v>starts[i-1]))?starts:tokens.map((_,i)=>len/rate*i/tokens.length)
}
function mouthFrames(text,words,speech,tempo,seconds,speaker,starts=wordStarts(text,words,speech,tempo),phones,fps=24,offset=0){
 const at=phones?.length?require("./alignment.cjs").align(phones,tempo):null
 const rate=48000,len=speech.length/4,tokens=text.trim().split(/\s+/)
 let jaw=0
 return Array.from({length:Math.ceil(seconds*fps)},(_,f)=>{
  const t=f/fps+offset,a=Math.max(0,Math.floor(t*rate)),b=Math.min(len,a+rate/fps)
  let sum=0,n=0;for(let j=a;j<b;j+=16){sum+=Math.abs(speech.readFloatLE(j*4));n++}
  let i=starts.findLastIndex(s=>s<=t);if(i<0)i=0
  const word=tokens[i].replace(/[^a-z]/gi,'')||'a',end=starts[i+1]??len/rate
  const sounds=word.match(/ph|th|sh|ch|oo|ou|ee|./gi)
  const char=sounds[Math.max(0,Math.min(sounds.length-1,Math.floor((t-starts[i])/Math.max(.001,end-starts[i])*sounds.length)))]
  let shape=at?at(t+.5/fps):mouthShape(char),open=Math.min(1,n?sum/n*12:0)
  if(open<.08||t>=len/rate||shape==='closed'){shape='closed';open=0}
  jaw=open===0?0:jaw*.3+open*.7
  return {speaker,shape,open:jaw}
 })
}
function lines(plan){
 return plan.shots.flatMap((shot,index)=>shot.dialogue?.length?
  shot.dialogue.map(d=>({index,start:shot.start+d.at,at:d.at,duration:d.duration,subtitle:d.text,speaker:d.speaker,voice:d.voice,delivery:d.delivery})):
  shot.subtitle?[{index,start:shot.start,at:0,duration:shot.duration,subtitle:shot.subtitle,speaker:shot.speaker,voice:shot.voice}]:[])
}
module.exports={mouthFrames,lines,wordStarts}
