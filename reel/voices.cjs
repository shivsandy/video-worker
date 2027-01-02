// One cast assignment per story, shared by script imports and generated shots.
const profiles={
 'en-US-GuyNeural':{gender:'male',variant:'m3',speed:176,pitch:50},
 'en-US-JennyNeural':{gender:'female',variant:'f3',speed:184,pitch:55},
 'en-US-ChristopherNeural':{gender:'male',variant:'m1',speed:158,pitch:38},
 'en-US-AriaNeural':{gender:'female',variant:'f2',speed:166,pitch:43}
}
const voices=Object.keys(profiles)
function assign(cast,scenes=[]){
 // Reserve explicit line choices before assigning unvoiced cast members.
 const preferred=new Map()
 for(const scene of scenes||[]){
  for(const cue of [scene,...(Array.isArray(scene?.dialogue)?scene.dialogue:[])]){
   if(cue?.speaker&&!preferred.has(cue.speaker)&&(voices.includes(cue.voice)||cue.voice==='en-US-DavisNeural'))preferred.set(cue.speaker,cue.voice)
  }
 }
 cast=cast.map(c=>preferred.has(c.id)&&!c.voice?{...c,voice:preferred.get(c.id)}:c)
 const used=new Set(cast.map(c=>c.voice==='en-US-DavisNeural'?'en-US-ChristopherNeural':c.voice))
 const result=cast.map(c=>({...c,gender:c.gender||role(c.id)}))
 for(const c of result.filter(c=>!c.voice).sort((a,b)=>Number(!!b.gender)-Number(!!a.gender))){
  const options=voices.filter(v=>!c.gender||profiles[v].gender===c.gender)
  c.voice=options.find(v=>!used.has(v))||options[0]
  used.add(c.voice)
 }
 return result
}
function role(id){
 const words=id.split('-')
 if(words.some(w=>['female','woman','mother','sister','mom','daughter','girl','queen'].includes(w)))return 'female'
 if(words.some(w=>['male','man','father','brother','dad','son','boy','king'].includes(w)))return 'male'
}
function roles(text){
 const result=[]
 for(const word of text.toLowerCase().match(/[a-z]+/g)||[]){
  if(word==='women'||word==='men'){
   const gender=word==='women'?'female':'male'
   result.push(gender,gender)
  }else if(role(word))result.push(role(word))
 }
 return result
}
module.exports={profiles,voices,assign,role,roles}
