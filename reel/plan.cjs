const places=['commission','foundation','marble','dome','inlay','taj','forest','cave','tower','meadow','desert','snow','beach','castle','village','storm']
const battle=['standoff','dash','clash','transform','finisher']
const other=['walk','run','discover','landscape']
const proceduralActions=[...battle,...other,'talk','idle']
const locations=[
 [/taj mahal|agra/i,'taj'],[/castle|fortress|bridge|citadel/i,'castle'],[/cave|lava|volcan/i,'cave'],
 [/forest|woodland|woods|jungle/i,'forest'],[/snow|ice|winter/i,'snow'],[/ocean|beach|sea\b|shore/i,'beach'],
 [/desert|dune/i,'desert'],[/tower|shrine/i,'tower'],[/storm|rain\b|lightning/i,'storm'],
 [/meadow|valley|flower|dawn/i,'meadow'],[/village|town|market/i,'village']
]
function setting(text){return locations.find(([pattern])=>pattern.test(text))?.[1]}
function infer(text,combat,index,count){
 if(combat){
  if(/final strike|finish|defeat|last blow/i.test(text))return 'finisher'
  if(/awaken|transform|final demon|evolv|change.*form/i.test(text))return 'transform'
  if(/dash|rush|lunge/i.test(text))return 'dash'
  if(/clash|rampage|strike|duel|attack/i.test(text))return 'clash'
  return index===count-1?'finisher':index?'clash':'standoff'
 }
 if(/crystal|gem\b|shard|kneel/i.test(text))return 'discover'
 if(/runs?\b|ran\b|sprint|flees?|fled|escape/i.test(text))return 'run'
 return /knight|hero|travell?er|guardian|walk|journey|crosses/i.test(text)?'walk':'landscape'
}
class InputError extends Error{}
function check(ok,msg){if(!ok)throw new InputError(msg)}
function plan(story,art={}){
 check(story&&typeof story==='object','A storyboard is required.')
 const prompt=story.prompt??''
 check(typeof prompt==='string'&&prompt.length<=4000,'Use a story under 4000 characters.')
 const duration=story.duration??60
 check(Number.isInteger(duration)&&duration>=15&&duration<=60,'Use a duration from 15 to 60 whole seconds.')
 let scenes=story.shots
 if(scenes==null){
  const lines=prompt.split(/\n+|(?<=[.!?])\s+/).map(s=>s.trim()).filter(Boolean)
  scenes=lines.map(subtitle=>({subtitle}))
 }
 check(Array.isArray(scenes)&&scenes.length&&scenes.length<=Math.min(18,duration/2),'Use 1 to 18 scenes, with at least 2 seconds per scene.')
 check(scenes.every(s=>s&&typeof s==='object'&&typeof s.subtitle==='string'),'Each scene needs a spoken subtitle.')
 check(story.mode==null||['battle','reel','procedural'].includes(story.mode),'Select reel, battle or procedural mode.')
 const procedural=story.mode==='procedural'
 const cast=story.characters??[]
 if(procedural){
  check(Array.isArray(cast)&&cast.length<=4,'Use at most four characters.')
  const ids=new Set()
  for(const ch of cast){
   check(ch&&typeof ch.id==='string'&&/^[a-z0-9_-]{1,32}$/.test(ch.id)&&!ids.has(ch.id),'Character IDs must be unique slugs.')
   ids.add(ch.id)
   for(const key of ['skin','hair','outfit','eyes'])check(ch[key]==null||typeof ch[key]==='string'&&/^#[0-9a-f]{6}$/i.test(ch[key]),'Character colors must be #RRGGBB.')
  }
 }
 const combat=story.mode==='battle'||(story.mode==null&&(scenes.some(s=>battle.includes(s.action))||/demon|battle|duel|rampage|sword fight/i.test(prompt)))
 const timed=scenes.some(s=>s.duration!=null)
 const weights=scenes.map(s=>s.subtitle.trim().split(/\s+/).length)
 const total=weights.reduce((a,b)=>a+b,0)
 let cursor=0,weight=0,previous=setting(prompt)||(combat?'castle':null)
 const shots=scenes.map((s,i)=>{
  const label='Scene '+(i+1)+': '
  const subtitle=s.subtitle.replace(/\s+/g,' ').trim()
  check(subtitle&&subtitle.length<=600&&!/[{}\\<>\x00-\x1f]/.test(subtitle),label+'use plain narration without markup, up to 600 characters.')
  const start=cursor
  check(s.start==null||s.start===start,label+'expected start '+start+' seconds.')
  weight+=weights[i]
  const len=timed?s.duration:2*(i+1)+Math.floor((duration-2*scenes.length)*weight/total)-start
  check(Number.isInteger(len)&&len>=2,label+'use whole seconds, minimum 2. Supply every duration or omit them all.')
  cursor+=len
  check(weights[i]<=3*len,label+'shorten narration to at most '+3*len+' words, ideally '+2*len+'.')
  const location=s.location??setting(subtitle)??previous??(procedural?'city':null)
  const custom=typeof location==='string'&&/^art-[a-z0-9-]{1,32}$/.test(location)&&typeof art?.[location]==='string'
  check(places.includes(location)||custom||(procedural&&['city','street','room','kitchen'].includes(location)),label+'choose a supported location. Available: '+places.join(', ')+'.')
  previous=location
  const camera=s.camera??['push','pan','pull'][i%3]
  check(['push','pull','pan'].includes(camera),label+'camera must be push, pan or pull.')
  const action=s.action??(places.slice(0,6).includes(location)||custom?'landscape':infer(subtitle,combat,i,scenes.length))
  check((procedural?proceduralActions:combat?battle:other).includes(action),label+'choose '+(combat?battle:other).join(', ')+'.')
  const extra={}
  if(procedural){
   const ids=s.characters??cast.map(ch=>ch.id)
   check(Array.isArray(ids)&&ids.length<=4&&new Set(ids).size===ids.length&&ids.every(id=>cast.some(ch=>ch.id===id)),label+'unknown or duplicate character.')
   const effects=s.effects??[]
   check(Array.isArray(effects)&&effects.length<=4&&effects.every(e=>['rain','fire','lightning','smoke'].includes(e)),label+'unsupported effects.')
   check(s.speaker==null||ids.includes(s.speaker),label+'speaker must be in the scene.')
   check(s.voice==null||['en-US-AriaNeural','en-US-GuyNeural','en-US-JennyNeural'].includes(s.voice),label+'unsupported voice.')
   Object.assign(extra,{procedural:true,cast:ids.map(id=>cast.find(ch=>ch.id===id)),effects,speaker:s.speaker,voice:s.voice})
  }
  return {start,duration:len,location,subtitle,camera,action,...extra}
 })
 check(cursor===duration,'Scenes total '+cursor+' seconds. Match '+duration+' seconds or omit all scene timings.')
 return {duration,mode:procedural?'procedural':combat?'battle':'reel',shots}
}
module.exports={plan,places,InputError}
