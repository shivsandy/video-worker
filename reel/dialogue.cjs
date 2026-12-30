// Approximate visemes from word timings and the fitted speech envelope.
// This is English grapheme timing, not an acoustic phoneme recognizer.
function mouthShape(letter){
 if(/^(ph|th|f|v)$/i.test(letter))return 'teeth'
 if(/^(sh|ch|oo|ou)$/i.test(letter))return 'round'
 if(/[bmp]/i.test(letter))return 'closed'
 if(/[ouqw]/i.test(letter))return 'round'
 if(/[eiys]/i.test(letter))return 'wide'
 return 'open'
}
function mouthFrames(text,words,speech,tempo,seconds,speaker){
 const rate=48000,len=speech.length/4,tokens=text.trim().split(/\s+/)
 // Estimate word boundaries from cumulative voiced samples when TTS omits timestamps.
 const weights=tokens.map(w=>Math.max(2,w.length)),total=weights.reduce((a,b)=>a+b,0)
 const activity=[]
 let energy=0,weight=0,cursor=0
 if(words.length!==tokens.length){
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
 const starts=tokens.map((_,i)=>words.length===tokens.length&&Number.isFinite(words[i]?.start)?words[i].start/(1000*tempo):estimate(i))
 return Array.from({length:Math.ceil(seconds*24)},(_,f)=>{
  const t=f/24,a=Math.max(0,Math.floor(t*rate)),b=Math.min(len,a+2000)
  let sum=0,n=0;for(let j=a;j<b;j+=16){sum+=Math.abs(speech.readFloatLE(j*4));n++}
  let i=starts.findLastIndex(s=>s<=t);if(i<0)i=0
  const word=tokens[i].replace(/[^a-z]/gi,'')||'a',end=starts[i+1]??len/rate
  const sounds=word.match(/ph|th|sh|ch|oo|ou|ee|./gi)
  const char=sounds[Math.max(0,Math.min(sounds.length-1,Math.floor((t-starts[i])/Math.max(.001,end-starts[i])*sounds.length)))]
  let shape=mouthShape(char),open=Math.min(1,n?sum/n*12:0)
  if(open<.08||t>=len/rate||shape==='closed'){shape='closed';open=0}
  return {speaker,shape,open}
 })
}
function lines(plan){
 return plan.shots.flatMap((shot,index)=>shot.dialogue?.length?
  shot.dialogue.map(d=>({index,start:shot.start+d.at,at:d.at,duration:d.duration,subtitle:d.text,speaker:d.speaker,voice:d.voice})):
  shot.subtitle?[{index,start:shot.start,at:0,duration:shot.duration,subtitle:shot.subtitle,speaker:shot.speaker,voice:shot.voice}]:[])
}
module.exports={mouthFrames,lines}
