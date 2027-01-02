// Pure story operations. Never store a draft or fetch media.
const {InputError}=require('./plan.cjs')
function vary(input){
 const index=input.regenerate_scene
 if(index==null)return input
 if(!Number.isInteger(index)||index<0||!Array.isArray(input.scenes)||!input.scenes[index])
  throw new InputError('Select an existing zero-based scene to regenerate.')
 const scenes=input.scenes.slice(),s={...scenes[index]}
 const moving=['walk','run','sprint','dash'].includes(s.action)
 const cameras=input.mode&&input.mode!=='procedural'?['push','pan','pull']:
  s.moves?['duel','low','track']:moving?['track','pan','pull']:s.dialogue||s.speaker?['directed','portrait','reverse','close']:['push','pan','pull','static']
 s.camera=cameras[(cameras.indexOf(s.camera)+1)%cameras.length]
 s.transition=s.transition==='dissolve'?'cut':'dissolve'
 if(!input.mode||input.mode==='procedural'){
  s.environment={...s.environment,seed:((s.environment?.seed??0)+7919)%65536}
  if(!s.moves&&!s.interaction&&!s.keyframes&&!s.diagram&&['gesture','talk'].includes(s.action))
   s.action=s.action==='talk'?'gesture':'talk'
 }
 scenes[index]=s
 return {...input,scenes}
}
function journey(input,locations,warnings){
 const p=input.prompt
 if(!/\b(?:story|adventure|journey|quest)\b/i.test(p)||/\n|:|\b(?:battle|fight|vs|cake|Taj Mahal|solar system|conversation|discuss|horror|comedy|mystery|drama|friends)\b/i.test(p))return
 const goal=p.match(/\b(?:find|finds|finding|seeks?|looking for|search(?:es|ing)? for|recover|recovering|rescue|restore|save)\s+(?:the |a |an )?([\w -]+)/i)
 if(!goal)return
 const target=goal[1].split(/\s+(?:in|at|on|before|after|while|from|with|and|through|near|under|across|during|for|by|to)\s+/i)[0].trim()
 if(!target||target.split(/\s+/).length>5)return
 const name=p.match(/\b(?:named|called|about)\s+([A-Z][a-z]{1,20})\b/)?.[1]||'the traveler'
 const loc=locations.find(l=>new RegExp('\\b'+l+'\\b','i').test(p))||'forest'
 const times=require('./screenplay.cjs').timing(p,input,6)
 if(input.characters!=null&&!Array.isArray(input.characters))throw new InputError('Provide a character array.')
 if(times.length>6)return
 const cast=input.characters?.length?input.characters:[{id:name.toLowerCase().replace(' ','-'),accessory:'scarf'}]
 const beats=[
  [name[0].toUpperCase()+name.slice(1)+' followed a trail toward the '+target+'.','walk','track','determined'],
  ['A distant sound broke the silence.','turn','push','surprised'],
  ['The trail ended at a steep drop.','idle','close','fear'],
  ['Then a narrow path appeared below.','gesture','pull','determined'],
  ['One last climb brought the '+target+' into view.','run','track','surprised'],
  ['The '+target+' was safe at last.','discover','push','happy']]
 const scenes=times.map((duration,i)=>{
  const j=times.length===1?5:Math.round(i*5/(times.length-1))
  const [line,action,camera,expression]=beats[j]
  const subtitle=line.split(' ').length<=duration*2.3?line:['Follow the trail.','Listen.','A dead end.','Another way!','Almost there.','Safe at last.'][j]
  return {location:loc,duration,subtitle,action,camera,expression,transition:i===0?'cut':i===times.length-1?'dissolve':'cut',
   lighting:/night/i.test(p)?'night':'dusk',effects:/\brain\b/i.test(p)&&!/no rain/i.test(p)?['rain']:[]}
 })
 warnings.push('Adventure draft. Named objects are narrated and may not have dedicated artwork.')
 return {prompt:p,mode:'procedural',duration:times.reduce((a,b)=>a+b),characters:cast,scenes,direction:{genre:'adventure',roles:[{id:cast[0]?.id,goal:target,temperament:'determined'}]}}
}
function prepare(story,input){
 if(!story.shots?.length||input.asset_kit!=null)return
 if(story.shots.some(s=>s.location?.startsWith('art-')))return
 if(['battle','reel'].includes(story.mode)){
  const cast=story.mode==='battle'?[{id:'guardian',accessory:'cape'},{id:'rival',accessory:'vest'}]:[{id:'traveler',accessory:'scarf'}]
  for(const shot of story.shots){
   shot.procedural=true
   shot.cast=shot.action==='landscape'?[]:cast
   shot.explicitCast=true
   shot.effects=shot.location==='storm'?['rain','lightning']:[]
   if(story.mode==='battle'&&['clash','finisher'].includes(shot.action))
    shot.moves=require('./choreography.cjs').exchange(cast,shot.duration,shot.action==='finisher',false)
  }
  require('./contact.cjs').prepare(story.shots,false)
  require('./environment.cjs').compile(story.shots,InputError)
 }
 if(!['battle','reel','procedural'].includes(story.mode))return
 story.generateFresh=true
 story.designBrief=require('node:crypto').createHash('sha256').update(String(input.prompt||'')).digest('hex')
}
module.exports={vary,journey,prepare}
