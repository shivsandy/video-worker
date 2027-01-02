const rate=48000
function checkLine(speech,line,report){
 let active=0,low=0
 for(let i=0;i<speech.length;i+=4){
  const x=speech.readFloatLE(i)
  if(!Number.isFinite(x))throw Error('Invalid speech PCM')
  if(Math.abs(x)>.006)active++
  // Single-pole split: attenuate strong high-frequency sibilants.
  low+=.55*(x-low)
  const high=x-low
  const y=low+high/(1+Math.max(0,Math.abs(high)-.04)*4)
  const compressed=Math.sign(y)*(.22+Math.max(0,Math.abs(y)-.22)*.48)
  speech.writeFloatLE((Math.abs(y)>.22?compressed:y)*line.gain,i)
 }
 if(active<rate*.015)throw Error('Missing dialogue in scene '+(line.index+1))
 if(active<speech.length/4*.06)report.add('Low speech activity in scene '+(line.index+1))
}
function events(shot){
 const cues=[]
 for(const f of shot.fixtures||[])if(f.at!=null)cues.push([f.at,f.kind])
 for(const m of shot.moves||[shot]){
  if(['land','fall','jump','fly'].includes(m.action))cues.push([(m.at||0)+m.duration*(m.action==='land'?.45:m.action==='jump'?.84:.96),'land'])
  if(!shot.moves)continue
  if(m.action==='grab'&&m.contact)cues.push([m.contact.at,'cloth'])
  if(m.landing){
   cues.push([m.at+.27*m.duration,'cloth'],[m.landing.at,'land'],[m.landing.at+.025,'debris'])
   continue
  }
  if(['kick','punch','airkick','throw','dash','finisher'].includes(m.action)){
   cues.push([m.at+.27*m.duration,'cloth'])
   if(m.contact?.breaks)cues.push([m.contact.at+.06,'debris'])
   if(m.action==='throw'&&m.contact&&!m.contact.blocked)cues.push([m.at+m.duration*.84,'land'])
   if(m.action==='airkick')cues.push([m.at+m.duration,'land'])
  }
 }
 for(const d of shot.dialogue||[])if(d.at>=.2)cues.push([d.at-.16,'breath'])
 return cues.filter(([at])=>shot.duration==null||at<shot.duration).sort((a,b)=>a[0]-b[0])
}
function foley(shot){
 const list=events(shot)
 const active=[]
 let cursor=0
 return (time,noise,low)=>{
  while(cursor<list.length&&list[cursor][0]<=time)active.push(list[cursor++])
  while(active.length&&time-active[0][0]>.32)active.shift()
  let sample=0
  for(const [start,kind] of active){
   const t=time-start
   if(kind==='lamp')sample+=(.12*noise+.15*Math.sin(2100*t))*Math.exp(-82*t)
   if(kind==='gate')sample+=(.14*low+.06*Math.sin(510*t))*Math.exp(-6*t)
   if(kind==='land')sample+=(.2*Math.sin(370*t)+low*.3)*Math.exp(-19*t)
   if(kind==='debris')sample+=noise*.12*Math.exp(-10*t)*Math.sin(t*51)**4
   if(kind==='cloth'&&t<.2)sample+=(low*.17+noise*.013)*Math.sin(t*5*Math.PI)
   if(kind==='breath'&&t<.16)sample+=low*.056*Math.sin(t*Math.PI/.16)
  }
  return sample
 }
}
function validate(samples,duration,lines,cues,report,allowSilent=false){
 if(samples.length!==duration*rate*2)throw Error('Invalid stereo duration')
 let peak=0,energy=0
 for(let i=0;i<samples.length;i+=2){
  const l=samples[i],r=samples[i+1]
  peak=Math.max(peak,Math.abs(l),Math.abs(r))
  energy+=l*l+r*r
 }
 if(!Number.isFinite(peak)||peak>=1||(!energy&&!allowSilent))throw Error('Clipped, empty or invalid stereo mix')
 let end=0
 for(const [a,b] of cues){
  if(a<end-.001||a>=b||b>duration+.001)throw Error('Invalid subtitle timing')
  end=b
 }
 const seen=new Set(),cast=new Map()
 for(const l of lines){
  const key=l.subtitle.toLowerCase().trim()
  if(seen.has(key))report.add('Repeated dialogue in scene '+(l.index+1))
  seen.add(key)
  if(l.speaker&&cast.has(l.speaker)&&cast.get(l.speaker)!==l.voice)report.add('Voice change for '+l.speaker)
  if(l.speaker)cast.set(l.speaker,l.voice)
 }
 return {channels:2,sample_rate:rate,peak_db:!peak?null:+(20*Math.log10(peak)).toFixed(2),rms_db:!energy?null:+(10*Math.log10(energy/samples.length)).toFixed(2),lines:lines.length,warnings:[...report]}
}
module.exports={checkLine,events,foley,validate}
