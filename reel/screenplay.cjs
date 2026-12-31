const {InputError}=require('./plan.cjs')
const {characters}=require('./assets.cjs')
const fail=m=>{throw new InputError(m)}
function timing(prompt,input,preferred){
 const lengths=[]
 for(const m of prompt.matchAll(/scene\s+(\d+|one|two|three|four|five|six)\s*(?:lasts|for|:|[-–])?\s*(\d+)\s*(?:s|seconds?)\b/gi)){
  const i=Number(m[1])||'zero one two three four five six'.split(' ').indexOf(m[1].toLowerCase())
  if(i<1||i>18||lengths[i-1]!=null)fail('Invalid or repeated scene number.')
  lengths[i-1]=+m[2]
 }
 const count=prompt.match(/(\d+)\s+scenes?\b/i)
 const each=prompt.match(/(\d+)\s*(?:s|seconds?)\s+each/i)||prompt.match(/scenes?\s*(?:of|x|×)\s*(\d+)\s*(?:s|seconds?)/i)
 const total=prompt.split(/\bscene\s+(?:\d|one)/i)[0].match(/\b(\d+|one)[ -]*(seconds?|s|minutes?|min)\b(?!\s+each)/i)
 const explicit=total&&!/scenes?\s*(?:of|x|×)\s*$/i.test(prompt.slice(0,total.index))?(Number(total[1])||1)*(/^m/i.test(total[2])?60:1):null
 const sum=lengths.reduce((a,b)=>a+b,0)
 const duration=explicit??input.duration??(each&&count?+each[1]*+count[1]:lengths.length&&Object.keys(lengths).length===lengths.length?sum:60)
 if(explicit&&input.duration!=null&&input.duration!==explicit)fail('Prompt and duration disagree. Use the same total seconds.')
 const n=count?+count[1]:lengths.length||Math.min(preferred,Math.floor(duration/2))
 if(!Number.isInteger(duration)||duration<15||duration>90)fail('Use 15–90 seconds for cloud rendering.')
 if(!n||n>18||lengths.length>n||n*2>duration)fail('Choose 1–18 scenes with at least two seconds each.')
 if(each)for(let i=0;i<n;i++){
  if(lengths[i]!=null&&lengths[i]!==+each[1])fail('Conflicting scene lengths.')
  lengths[i]=+each[1]
 }
 let left=duration-lengths.reduce((a,b)=>a+b,0),free=n-Object.keys(lengths).length
 if(left<2*free||(!free&&left)||lengths.some(x=>x<2))fail('Scene lengths do not match the total duration.')
 return Array.from({length:n},(_,i)=>{
  if(lengths[i]!=null)return lengths[i]
  const len=Math.floor(left/free--);left-=len;return len
 })
}
function compile(input,locations,warnings){
 const p=input.prompt,has=re=>re.test(p)
 if(has(/^[a-z][a-z -]{0,25}:\s+/i)&&!has(/^scene /i))return
 const combat=has(/\b(battle|fight\w*|duel|combat|vs\.?|versus|superheroes|martial arts)\b/i)&&!has(/no (?:fight|combat|action)/i)
 const solar=has(/solar system|planets? orbit/i)
 const conversation=require('./script.cjs').conversation(p)
 const drama=!!conversation||has(/friends|conversation|discuss|struggle|drama|talking|job loss/i)
 const mystery=has(/horror|ghost|fantasy|sci[- ]?fi|mystery|comedy/i)
 if(!combat&&!solar&&!drama&&!mystery)return
 const genre=solar?'education':combat?(has(/anime|supernatural/i)?'anime':'action'):drama?'drama':has(/comedy/i)?'comedy':has(/horror|ghost/i)?'horror':has(/fantasy/i)?'fantasy':'science fiction'
 const times=timing(p,input,6)
 
 const names=p.match(/\b([A-Z][a-z]{1,20})\s+(?:and|vs\.?|versus)\s+([A-Z][a-z]{1,20})\b/)
 const ids=names?names.slice(1).map(x=>x.toLowerCase()):['ember','quill']
 const genders=require('./voices.cjs').roles(p)
 const cast=structuredClone(input.characters||[])
 if(!Array.isArray(cast))fail('Use a character array.')
 for(let i=cast.length;i<(solar?1:2);i++)cast.push({...characters[i?1:2],voice:undefined,gender:genders[i],id:solar?'guide':ids[i],outfit:i?'#308997':'#ae463e',hairstyle:i?'long':'spiky'})
 if(combat)cast.forEach((c,i)=>{if(c&&!c.style)c.style=i?'swift':'power'})
 const [a,b]=cast.map(c=>c.id)
 const location=solar?'space':locations.find(l=>new RegExp('\\b'+l+'\\b','i').test(p))||(combat?'city':'street')
 const rain=has(/\b(?:rain\w*|storm\w*|downpour|drizzle)\b/i)&&!has(/no rain/i),night=has(/night|midnight/i)
 const setting=require('./environment.cjs').direction(p)
 const weather=[...(rain?['rain']:[]),...(has(/\bsnow\w*/i)?['snow']:[]),...(has(/\bfog\w*/i)?['fog']:[])]
 const conflict=require('./intent.cjs').conflict(p,location,genre,rain)
 const object=conflict.item


 const loss=has(/job|work|fired/i)?'my job':has(/home|rent/i)?'my home':'my confidence'
 const clue=({horror:'whisper',fantasy:'spell',comedy:'squeak','science fiction':'signal'})[genre]
 // Each beat records what the next actor knows. Adjacent beats share a shot on shorter boards.
 const beats=solar?[
 ['The Sun holds our solar system together.','gravity'],['Gravity bends each planet’s path.','orbit'],
 ['Mercury and Venus orbit closest.','inner planets'],['Earth and Mars are rocky too.','rocky worlds'],
 ['Jupiter and Saturn are gas giants.','gas giants'],['Uranus and Neptune are ice giants.','ice giants'],
 ['Distant planets take longer to orbit.','period'],['One star keeps eight worlds in motion.','summary']
 ]:combat?conflict.steps:drama?conversation||[
 [`I lost ${loss} yesterday.`,'loss disclosed'],['Why did you walk home alone?','concern'],
 ['I felt ashamed to tell you.','fear disclosed'],['I know that feeling too.','shared experience'],
 ['How did you start again?','asks for help'],['One small step. Then another.','advice'],
 ['Will you come with me tomorrow?','trust'],['Tomorrow. Right here. Together.','commitment']
 ]:[
 [`Did you hear that ${clue}?`,'discovery'],['It follows every step we take.','pattern'],
 ['Stand still. Listen carefully.','experiment'],['There it goes again!','surprise'],
 ['It is coming from your bag.','source'],[genre==='comedy'?'My lunch is still alive!':'It knows my name.','reveal'],
 ['Should we open it?','choice'],[genre==='comedy'?'Only if it shares dessert.':'Together. No more running.','decision']
 ]
 const memory=[]
 const roles=cast.map((c,i)=>combat&&i<2?{id:c.id,...conflict.roles[i]}:({id:c.id,goal:solar?'teach':combat?i?'reach the '+object:'prevent injury':drama?i?'offer support':'seek help':'identify source',temperament:i?'direct':'cautious'}))
 const stakes=has(/train|tram/)?'the passengers':has(/child|kids/)?'the children':has(/bridge/)?'the people on the bridge':'everyone outside'
 const scenes=times.map((duration,i)=>{
  const start=Math.floor(i*8/times.length),end=Math.floor((i+1)*8/times.length)
  if(start===end){
   const prev=memory.at(-1)?.after||'opening'
   memory.push({before:prev,after:prev,focus:'reaction'})
   return {...setting,duration,location,action:solar?'landscape':combat?'standoff':'walk',camera:i%2?'track':'pan',lighting:night?'night':'day',effects:[...weather],expression:start>5?'happy':'neutral'}
  }
  const middle=(start+end-1)/2,attack=combat&&start<=4&&end>2
  const shot={...setting,duration,location,action:attack?'standoff':drama&&i===0?'walk':'talk',camera:solar?'static':'directed',lighting:night?'night':'day',effects:[...weather],expression:attack?'angry':middle>=6?'happy':drama&&middle>1&&middle<5?'sad':'neutral'}
  if(has(/lightning|thunder/i)&&attack)shot.effects.push('lightning')
  if(solar)shot.diagram='orbits'
  if(attack){
   const endFight=end>=5
   shot.moves=require('./choreography.cjs').exchange(cast,duration,endFight,genre==='anime')
  }
  if(i&&i===times.length-1&&duration>=4)shot.transition='dissolve'
  let lines=beats.slice(start,end)
  if(lines.reduce((n,[text])=>n+Math.max(2,Math.ceil(text.split(' ').length/2)),0)>duration){
   const short=solar?['Meet our Sun.','Gravity bends paths.','Mercury, then Venus.','Earth, then Mars.','Jupiter and Saturn.','Uranus and Neptune.','Longer paths take longer.','Eight orbiting worlds.']:combat?['Stop right there!','People need help!','Look down!','Move aside!','A trap!','Cover me!','Go now!','Thank you.']:drama?['I lost everything.','What happened?','I felt ashamed.','I understand.','Can you help?','Take one step.','Come with me?','Always.']:['Hear that?','Behind us!','Stay still.','Again!','Your bag!','It spoke!','Open it?','Together.']
   const chosen=beats[i===times.length-1?7:start]
   lines=[chosen[0].split(' ').length<=duration*2?chosen:[short[i===times.length-1?7:start]]]
  }
  if(lines.reduce((n,[line])=>n+Math.max(2,Math.ceil(line.split(' ').length/2)),0)>duration)fail('Too little speech time. Increase duration or use fewer lines in an authored board.')
  let at=0
  if(duration>=8&&lines.length===1&&!solar&&!conversation&&start<7){
   const prior=memory.at(-1)?.after
   const reply=combat?(prior==='danger revealed'?'I will keep it back.':start===0?'But how do we save '+stakes+'?':start===1?'That '+object+' could hurt them.':'Keep your distance!'):drama?(start===0?'You can tell me anything.':'I am listening.'):('Listen. It is getting closer.')
   if(!memory.some(m=>m.reply===reply))lines.push([reply,'response'])
  }
  shot.dialogue=lines.map(([text,state],j)=>{
   const len=Math.floor((j+1)*duration/lines.length)-at
   const cue={speaker:solar?a:(start+j)%2?b:a,at,duration:len,text}
   if(!solar)cue.delivery=({'fear disclosed':'hesitant','stakes named':'sad','offer':'confident','commitment':'happy','danger revealed':'shout','alliance':'confident','truce':'exhausted'})[state]
   at+=len;return cue
  })
  memory.push({reply:lines[1]?.[0],speakers:shot.dialogue.map(d=>d.speaker),before:memory.at(-1)?.after||'opening',after:beats[end-1][1]})
  return shot
 })
 warnings.push('Rule-based '+genre+' draft. Review the adapted dialogue and available artwork.')
 return {prompt:p,mode:'procedural',duration:times.reduce((a,b)=>a+b),characters:cast,scenes,direction:{genre,memory,roles}}

}
module.exports={compile,timing}
