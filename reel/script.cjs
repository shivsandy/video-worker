// Structured English briefs with exact dialogue. Keep direction text off the audio track.
const {InputError}=require('./plan.cjs')
const {characters}=require('./assets.cjs')
const {timing}=require('./screenplay.cjs')
const label=/^([a-z][a-z0-9_-]{0,31})(?:\s*\(([a-z]+)\))?\s*:\s*(.+)$/i
function read(input,locations,warnings){
 const rows=input.prompt.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const lines=rows.map(x=>x.match(label)).filter(Boolean)
 if(lines.length<2)return
 const brief=rows.filter(x=>!label.test(x)).join(' ')
 if(!Array.isArray(input.characters??[]))throw new InputError('Use a character array.')
 const cast=structuredClone(input.characters||[])
 const speakers=[]
 const cues=lines.map(([,name,mood,text])=>{
  const speaker=name.toLowerCase()
  if(!speakers.includes(speaker))speakers.push(speaker)
  if(!cast.some(c=>c?.id===speaker)){
   const base=characters[cast.length%characters.length]
   cast.push({...base,id:speaker,voice:undefined,accessory:'none',gender:require('./voices.cjs').role(speaker)})
  }
  return {speaker,text,delivery:mood?.toLowerCase()}
 })
 if(cast.length>4||lines.length>48)throw new InputError('Use up to four characters and 48 lines.')
 const times=timing(brief,input,Math.min(18,lines.length))
 if(times.length>lines.length)throw new InputError('Provide a line for each requested dialogue scene.')
 const memory=[]
 let location=locations.find(l=>new RegExp('\\b'+l+'\\b','i').test(brief))||'street'
 const effects=['rain','snow','fog','smoke','fire'].filter(k=>new RegExp('\\b'+k+'[a-z]*','i').test(brief)&&!brief.toLowerCase().includes('no '+k)).slice(0,4)
 const scenes=times.map((duration,i)=>{
  const from=Math.floor(i*cues.length/times.length),to=Math.floor((i+1)*cues.length/times.length)
  const group=cues.slice(from,to)
  const need=group.map(d=>Math.max(1,Math.ceil(d.text.split(/\s+/).length/2.3)))
  const total=need.reduce((a,b)=>a+b,0)
  if(total>duration||group.length>8)throw new InputError('Scene '+(i+1)+' needs more dialogue time. Increase duration or split the script.')
  let at=0
  const dialogue=group.map((d,j)=>{
   const extra=Math.floor((duration-total)*(j+1)/group.length)-Math.floor((duration-total)*j/group.length)
   const cue={...d,at,duration:need[j]+extra}
   at+=cue.duration
   return cue
  })
  memory.push({before:memory.at(-1)?.after||'opening',after:group.at(-1).text,speakers:group.map(d=>d.speaker)})
  const audio=!brief&&dialogue.length===1&&!dialogue[0].delivery?{speaker:dialogue[0].speaker,subtitle:dialogue[0].text}:{dialogue}
  const greeting=/\b(?:handshake|shake hands|shaking hands)\b/i.test(brief)&&cast.length===2&&i===times.length-1
  return {...require('./environment.cjs').direction(brief),location,duration,...audio,action:greeting?'handshake':'talk',camera:greeting?'static':'directed',effects,
   lighting:/night|midnight/i.test(brief)?'night':/sunset|dusk/i.test(brief)?'dusk':'day'}
 })
 warnings.push('Preserved '+lines.length+' authored lines. Unlabelled text is scene direction.')
 return {prompt:input.prompt,characters:cast,scenes,mode:'procedural',duration:times.reduce((a,b)=>a+b,0),direction:{genre:'script',memory,roles:speakers.map(id=>({id}))}}
}
// Keep the actual subject in both the opening question and the decision.
function conversation(prompt){
 const match=prompt.match(/\b(?:discuss(?:ing)?|(?:talk(?:ing)?|conversation|argument|arguing) (?:about|over)|debate)\s+([^.,!?;\n]+)/i)
 if(!match)return null
 const topic=match[1].split(/\s+(?:in|on|at|during|with|under|for \d+|and then)\s+/i)[0].trim()
 if(!topic||topic.split(/\s+/).length>7)return null
 const urgency=/today|deadline|tonight|last chance/i.test(prompt)
 const afraid=/losing|leaving|moving|quit|leav(e|ing)|resign|goodbye/i.test(topic)
 const when=urgency?'tonight':'tomorrow'
 return [
  ['Can we talk about '+topic+'?','subject raised'],
  [urgency?'We have until midnight.':'You went quiet yesterday.','pressure'],
  [afraid?'What if I regret it?':'I thought you would say no.','fear disclosed'],
  [afraid?'What would you miss most?':'You never asked me.','assumption challenged'],
  [afraid?'Seeing you every day.':'I was afraid to ask.','stakes named'],
  [afraid?'Then call me every morning.':'Ask me now.','offer'],
  ['Will you help me decide?','choice'],
  ['Yes. We start '+when+'.','commitment']
 ]
}
module.exports={read,conversation}
