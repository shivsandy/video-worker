// English performance cues. Preserve lexical content, direct punctuation and
// intensity without transposing or changing the actor's voice bank.
function score({subtitle,delivery}){
 let text=subtitle.trim()
 if(delivery==='hesitant')text=text.replace(/^(\S+)(\s+)/,'$1… ')
 if(['angry','shout','happy'].includes(delivery)&&!/[?!]$/.test(text))text=text.replace(/\.?$/,'!')
 if(['sad','exhausted','whisper'].includes(delivery))text=text.replace(/[.!]?$/,'…')
 if(delivery==='sarcastic')text=text.replace(/^([a-z]+)(\s+)/i,'$1, ')
 return text
}
const contours={
 angry:[.92,1.12,1.05],shout:[1.05,1.14,.95],whisper:[.92,.8,.61],
 exhausted:[1,.8,.57],sad:[.96,.94,.7],fear:[.83,1.13,.81],
 confident:[.95,1,1.08],sarcastic:[1.12,.79,1.03],happy:[.9,1.04,1.12],
 hesitant:[.79,.9,1.02]
}
function perform(speech,line){
 const key=line.delivery
 if(!Object.hasOwn(contours,key))return
 const levels=contours[key]
 let low=0
 for(let i=0;i<speech.length;i+=4){
  const u=i/speech.length*2,k=u<1?0:1
  let x=speech.readFloatLE(i)
  low+=.1*(x-low)
  if(key==='whisper')x-=low*.7
  if(key==='shout'||key==='angry')x=Math.tanh(x*1.25)/1.15
  const gain=levels[k]+(levels[k+1]-levels[k])*(u-k)
  const flutter=key==='fear'?1+.06*Math.sin(i*.0002):1
  speech.writeFloatLE(x*gain*flutter,i)
 }
}
module.exports={score,perform}
