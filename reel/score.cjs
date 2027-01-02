// Original procedural accompaniment. Compile harmonic changes once per scene.
// Oscillators run on the absolute sample clock; changes overlap for 240 ms.
const rate=48000,tau=2*Math.PI
const {sin,exp,min,max}=Math
const modes=['auto','quiet','tension','action','hopeful','off']
function mood(shot,mode='auto'){
 if(mode!=='auto')return mode
 if(shot.impacts?.length||['standoff','clash','finisher','sprint','dash','punch','kick'].includes(shot.action))return 'action'
 const cues=[shot.expression,shot.delivery,...(shot.dialogue||[]).map(d=>d.delivery)]
 if(cues.some(x=>['angry','fear','shout','determined'].includes(x)))return 'tension'
 if(cues.some(x=>['happy','confident'].includes(x)))return 'hopeful'
 if(shot.action==='handshake'||/\b(?:safe at last|we made it|welcome home)\b/i.test(shot.subtitle||''))return 'hopeful'
 if(shot.effects?.includes('lightning'))return 'tension'
 return 'quiet'
}
function setup(input){
 const {InputError}=require('./plan.cjs')
 const mix=input.audio_mix??{}
 if(typeof mix!=='object'||Array.isArray(mix)||Object.keys(mix).some(k=>!['score','music','effects','ambience'].includes(k)))throw new InputError('Use an audio_mix object with score, music, effects and ambience.')
 const score=mix.score??'auto'
 if(!modes.includes(score))throw new InputError('Unknown score mood.')
 for(const key of ['music','effects','ambience'])if(mix[key]!=null&&(!Number.isFinite(mix[key])||mix[key]<0||mix[key]>1))throw new InputError('Audio levels must be numbers from 0 to 1.')
 return {score,music:mix.music??.76,effects:mix.effects??.85,ambience:mix.ambience??.72}
}
function loop(samples){
 const n=samples.length,fade=min(2400,Math.floor(n/5)),period=n-fade
 return j=>{
  const i=j%period
  if(i<fade&&j>=period){
   const a=i/fade
   return samples[i]*a+samples[i+period]*(1-a)
  }
  return samples[i]
 }
}
function compose(plan,uploaded,mix){
 if(plan.muteScore||mix.music===0||mix.score==='off')return {sample:()=>0,moods:['off']}
 if(uploaded){
  const play=loop(uploaded)
  return {sample:j=>.17*play(j),moods:['supplied']}
 }
 const moods=[],bars=[]
 let seed=plan.generationSeed??183
 for(const shot of plan.shots){
  for(const ch of shot.location||'')seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0
 }
 const tonic=98*2**((seed%6)/12)
 for(const shot of plan.shots){
  const style=mood(shot,mix.score)
  moods.push(style)
  const drive=style==='action',dark=drive||style==='tension'
  const count=max(1,Math.round(shot.duration/(drive?2:dark?2.65:3.7)))
  for(let i=0;i<count;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   const final=shot===plan.shots.at(-1)&&i===count-1
   const root=final?0:(dark?[0,5,-2,3]:[0,-3,5,7])[(seed>>>20)%4]
   const hz=tonic*2**(root/12)
   const interval=dark?3:style==='hopeful'?4:5
   const over=[2,3,4,2*2**(interval/12)][(seed>>>14)%4]
   bars.push({start:Math.round((shot.start+i*shot.duration/count)*rate),hz:hz*tau,
    third:2**(interval/12),over,beat:shot.duration/count/4,drive,dark})
  }
 }
 function play(bar,j){
  const t=j/rate,u=(j-bar.start)/rate,p=bar.hz*t
  const pad=.024*sin(p)+.013*sin(p*bar.third)+.013*sin(p*1.5)+.007*sin(p*2.003)
  const pulse=u%bar.beat
  const bell=.017*sin(p*bar.over)*exp(-2.7*u)*min(1,u*50)
  const drum=bar.drive?.038*sin(tau*(59*pulse+1.5*(1-exp(-38*pulse))))*exp(-12*pulse):0
  return pad*(bar.dark?.73+.25*sin(tau*u/bar.beat):.92)+bell+drum
 }
 let index=0
 return {moods,sample(j){
  while(index+1<bars.length&&j>=bars[index+1].start)index++
  const current=bars[index],elapsed=j-current.start
  const v=play(current,j)
  if(index&&elapsed<11520){
   const weight=elapsed/11520
   return play(bars[index-1],j)*(1-weight)+v*weight
  }
  return v
 }}
}
module.exports={setup,mood,compose,loop}
