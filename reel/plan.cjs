const {settings,accessories,views,interactions}=require('./stage.cjs')
const places=['commission','foundation','marble','dome','inlay','taj','forest','cave','tower','meadow','desert','snow','beach','castle','village','storm']
const battle=['standoff','dash','clash','transform','finisher']
const other=['walk','run','discover','landscape']
const {actions:proceduralActions,attacks}=require('./motion.cjs')
const {voices,assign}=require('./voices.cjs')
const validVoice=v=>voices.includes(v)||v==='en-US-DavisNeural'
const emotions=['neutral','happy','sad','angry','fear','surprised','confused','determined','exhausted']
/** @type {Array<[RegExp,string]>} */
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
 const engine=story.speech_engine??'auto'
 check(['auto','kokoro','edge'].includes(engine),'Select auto, kokoro or edge speech.')
 const prompt=story.prompt??''
 check(typeof prompt==='string'&&prompt.length<=4000,'Use a story under 4000 characters.')
 const format=require('./creative.cjs').renderer(story).selected
 if(format!=='2d')check(story.mode==='procedural','Voxel and depth exports require procedural scenes.')
 const mix=require('./score.cjs').setup(story)
 const muteScore=mix.score==='off'||!mix.music||/\b(?:no|without) (?:background )?music\b/i.test(prompt)
 const duration=story.duration??60
 check(Number.isInteger(duration)&&duration>=15&&duration<=90,'Use a duration from 15 to 90 whole seconds.')
 let scenes=story.shots
 if(scenes==null){
  const lines=prompt.split(/\n+|(?<=[.!?])\s+/).map(s=>s.trim()).filter(Boolean)
  scenes=lines.map(subtitle=>({subtitle}))
 }
 check(Array.isArray(scenes)&&scenes.length&&scenes.length<=Math.min(18,duration/2),'Use 1 to 18 scenes, with at least 2 seconds per scene.')
 check(scenes.every(s=>s&&typeof s==='object'&&(s.subtitle==null||typeof s.subtitle==='string')),'Scenes must be objects with optional plain subtitle text.')
 check(story.mode==null||['battle','reel','procedural'].includes(story.mode),'Select reel, battle or procedural mode.')
 const procedural=story.mode==='procedural'
 let cast=story.characters??[]
 if(procedural){
  check(Array.isArray(cast)&&cast.length<=4,'Use at most four characters.')
  const ids=new Set()
  for(const ch of cast){
   check(ch&&typeof ch.id==='string'&&/^[a-z0-9_-]{1,32}$/.test(ch.id)&&!ids.has(ch.id),'Character IDs must be unique slugs.')
   ids.add(ch.id)
   check(ch.style==null||['balanced','power','swift'].includes(ch.style),'Invalid combat style.')
   check(ch.spriteMode==null||ch.sprite&&['strip','rig','layered','cutout'].includes(ch.spriteMode),'Sprite mode requires a sprite strip.')
   check(ch.ability==null||['shockwave','flame','electric'].includes(ch.ability),'Invalid finisher ability.')
   if(ch.sprite!=null&&ch.spriteMode!=='cutout')check(require('./visual.cjs').valid(ch.sprite),'Use a 256 by 128 PNG sprite strip up to 48 KiB.')
   check(ch.accessory==null||accessories.includes(ch.accessory),'Invalid accessory.')
   check(ch.build==null||['slim','athletic','stocky'].includes(ch.build),'Unsupported character build.')
   check(ch.hairstyle==null||['short','spiky','long'].includes(ch.hairstyle),'Unsupported hairstyle.')
   check(ch.gender==null||['male','female'].includes(ch.gender),'Invalid voice gender.')
   check(ch.voice==null||validVoice(ch.voice),'Unsupported character voice.')
   for(const key of ['skin','hair','outfit','eyes'])check(ch[key]==null||typeof ch[key]==='string'&&/^#[0-9a-f]{6}$/i.test(ch[key]),'Character colors must be #RRGGBB.')
  }
  cast=assign(cast,scenes).map(ch=>{
   if(ch.spriteMode!=='cutout')return require('./reference.cjs').rig(ch)
   try{return require('./cutout.cjs').rig(ch)}
   catch(e){
    const hint=/^(Expected one|Center the|Use transparent|Use a base64|Use an 8-bit)/.test(e.message)?e.message:'Use one transparent upright PNG up to 512 × 1024 and 48 KiB.'
    throw new InputError('Invalid cutout for '+ch.id+'. '+hint)
   }
  })
 }
 const combat=story.mode==='battle'||(story.mode==null&&(scenes.some(s=>battle.includes(s.action))||/demon|battle|duel|rampage|sword fight/i.test(prompt)))
 const timed=scenes.some(s=>s.duration!=null)
 const weights=scenes.map(s=>Math.max(1,(s.dialogue?.length&&Array.isArray(s.dialogue)?s.dialogue.map(d=>d?.text||'').join(' '):s.subtitle||'').trim().split(/\s+/).length))
 const total=weights.reduce((a,b)=>a+b,0)
 let cursor=0,weight=0,previous=setting(prompt)||(combat?'castle':null)
 const shots=scenes.map((s,i)=>{
  const label='Scene '+(i+1)+': '
  const subtitle=(s.subtitle||'').replace(/\s+/g,' ').trim()
  check(subtitle.length<=600&&!/[{}\\<>\x00-\x1f]/.test(subtitle),label+'use plain narration without markup, up to 600 characters.')
  const start=cursor
  check(s.start==null||s.start===start,label+'expected start '+start+' seconds.')
  weight+=weights[i]
  const len=timed?s.duration:2*(i+1)+Math.floor((duration-2*scenes.length)*weight/total)-start
  check(Number.isInteger(len)&&len>=2,label+'use whole seconds, minimum 2. Supply every duration or omit them all.')
  cursor+=len
  check(weights[i]<=3*len,label+'shorten narration to at most '+3*len+' words, ideally '+2*len+'.')
  const location=s.location??setting(subtitle)??previous??(procedural?'city':null)
  const custom=typeof location==='string'&&/^art-[a-z0-9-]{1,32}$/.test(location)&&typeof art?.[location]==='string'
  check(places.includes(location)||(!procedural&&custom)||(procedural&&['city','street','room','kitchen',...settings].includes(location)),label+'choose a supported location. Available: '+places.join(', ')+'.')
  previous=location
  const camera=s.camera??(procedural&&(s.dialogue||s.moves||s.speaker)?'directed':['push','pan','pull'][i%3])
  check((procedural?['push','pull','pan','track','close','static','portrait','orbit','reverse','duel',...(format!=='2d'?['dolly','crane']:[]),...require('./director.cjs').modes]:['push','pull','pan']).includes(camera),label+'camera must be push, pan or pull.')
  const action=s.action??(places.slice(0,6).includes(location)||custom?'landscape':infer(subtitle,combat,i,scenes.length))
  check((procedural?proceduralActions:combat?battle:other).includes(action),label+'choose '+(procedural?proceduralActions:combat?battle:other).join(', ')+'.')
  const extra={}
  if(s.cinema!=null){
   check(format!=='2d'&&typeof s.cinema==='object'&&!Array.isArray(s.cinema)&&Object.keys(s.cinema).every(k=>['lens','light','focus'].includes(k)),label+'cinema settings require a 3D renderer.')
   for(const [k,min,max] of [['lens',.8,1.6],['light',.4,1.5],['focus',.5,1.5]])
    check(s.cinema[k]==null||Number.isFinite(s.cinema[k])&&s.cinema[k]>=min&&s.cinema[k]<=max,label+'invalid cinema '+k+'.')
   extra.cinema={...s.cinema}
  }
  if(s.environment!==undefined){
   check(procedural&&s.environment&&typeof s.environment==='object'&&!Array.isArray(s.environment),label+'environment requires procedural mode and an object.')
   extra.environment=structuredClone(s.environment)
  }
  if(s.props!=null){
   check(procedural&&Array.isArray(s.props)&&s.props.length<=4&&s.props.every(p=>p&&require("./assets.cjs").props.includes(p.id)&&[["x",16,344],["y",32,640]].every(([k,min,max])=>p[k]===undefined||Number.isInteger(p[k])&&p[k]>=min&&p[k]<=max)),label+"invalid procedural props.")
   extra.props=s.props.map(({id,x,y})=>({id,x,y}))
  }
  if(s.delivery!=null){
   check(typeof s.delivery==='string'&&Object.hasOwn(require('./direction.cjs').directions,s.delivery),label+'unsupported delivery.')
   extra.delivery=s.delivery
  }
  check(s.captions==null||typeof s.captions==='boolean',label+'captions must be boolean.')
  if(s.captions===false)extra.captions=false
  if(s.transition!=null){check(['cut','fade','wipe','dissolve'].includes(s.transition),label+'unsupported transition.');extra.transition=s.transition}
  if(!procedural)check(s.view==null&&s.interaction==null&&s.dialogue==null&&s.moves==null&&s.keyframes==null&&s.expression==null&&s.expressions==null&&s.lighting==null,label+'advanced controls need procedural mode.')
  if(procedural){
   const ids=s.characters??cast.map(ch=>ch.id)
   check(Array.isArray(ids)&&ids.length<=4&&new Set(ids).size===ids.length&&ids.every(id=>cast.some(ch=>ch.id===id)),label+'unknown or duplicate character.')
   if(s.diagram!=null){check(['orbits','baking'].includes(s.diagram),label+'invalid diagram');extra.diagram=s.diagram}
   if(s.view!=null){check(views.includes(s.view),label+'invalid view.');extra.view=s.view}
   if(s.interaction!=null){
    const a=s.interaction
    check(ids.includes(a.actor)&&interactions.includes(a.kind)&&require('./assets.cjs').props.includes(a.prop)&&action!=='landscape',label+'invalid actor, interaction or held prop.')
    extra.interaction={actor:a.actor,kind:a.kind,prop:a.prop}
   }
   const effects=s.effects??[]
   check(Array.isArray(effects)&&effects.length<=4&&effects.every(e=>['rain','fire','lightning','smoke','snow','sparks','leaves','fog'].includes(e)),label+'unsupported effects.')
   check(s.speaker==null||ids.includes(s.speaker),label+'speaker must be in the scene.')
   check(s.voice==null||validVoice(s.voice),label+'unsupported voice.')
   check(s.expression==null||emotions.includes(s.expression),label+'unsupported expression.')
   check(s.lighting==null||['day','dusk','night','fire'].includes(s.lighting),label+'unsupported lighting.')
   if(action==='handshake')check(ids.length===2&&format==='2d'&&!s.moves&&!s.interaction&&!s.keyframes,label+'handshake requires two actors in 2D with free arms.')
   const members=ids.map(id=>cast.find(ch=>ch.id===id))
   if(s.dialogue!=null){
    check(!subtitle&&Array.isArray(s.dialogue)&&s.dialogue.length>=1&&s.dialogue.length<=8,label+'use either subtitle or up to eight dialogue lines.')
    let end=0
    extra.dialogue=s.dialogue.map(d=>{
     check(d&&ids.includes(d.speaker)&&Number.isFinite(d.at)&&Number.isFinite(d.duration)&&d.at>=end&&d.duration>=1&&d.at+d.duration<=len,label+'dialogue must be ordered, nonoverlapping and within scene.')
     check(typeof d.text==='string'&&d.text.trim()&&d.text.length<=600&&!/[{}\\<>\x00-\x1f]/.test(d.text)&&d.text.trim().split(/\s+/).length<=3*d.duration,label+'invalid dialogue text or timing.')
     check(d.delivery==null||typeof d.delivery==='string'&&Object.hasOwn(require('./direction.cjs').directions,d.delivery),label+'unsupported delivery.')
     check(d.voice==null||validVoice(d.voice),label+'unsupported dialogue voice.')
     end=d.at+d.duration
     return {speaker:d.speaker,delivery:d.delivery,at:d.at,duration:d.duration,text:d.text.trim(),voice:d.voice||members.find(c=>c.id===d.speaker)?.voice}
    })
   }
   if(s.moves!=null){
    check(Array.isArray(s.moves)&&s.moves.length>=1&&s.moves.length<=24,label+'use 1–24 choreography moves.')
    let end=0
    extra.moves=s.moves.map(m=>{
     check(m&&ids.includes(m.actor)&&proceduralActions.includes(m.action)&&Number.isFinite(m.at)&&Number.isFinite(m.duration)&&m.at>=end-1e-9&&m.at>=0&&m.duration>=.25&&m.at+m.duration<=len+1e-9,label+'invalid move timing or actor.')
     check(m.target==null||ids.includes(m.target)&&m.target!==m.actor,label+'invalid move target.')
     if(attacks.includes(m.action))check(m.target!=null,label+'attack requires target.')
     check(m.defense==null||attacks.includes(m.action)&&(['block','dodge'].includes(m.defense)||m.defense==='counter'&&m.duration>=1),label+'invalid defense.')
     check(m.toX==null||require('./blocking.cjs').travel.includes(m.action)&&Number.isFinite(m.toX)&&m.toX>=46&&m.toX<=314,label+'invalid travel destination.')
     check(m.stride==null||require('./blocking.cjs').travel.includes(m.action)&&['short','regular','long'].includes(m.stride),label+'invalid travel stride.')
     end=m.at+m.duration
     return {...(m.stride?{stride:m.stride}:{}),...(m.toX==null?{}:{toX:m.toX}),at:m.at,duration:m.duration,defense:m.defense,actor:m.actor,target:m.target,action:m.action}
    })
   }
   if(s.expressions!=null){
    check(Array.isArray(s.expressions)&&s.expressions.length<=32,label+'use at most 32 expression cues.')
    const ends=Object.create(null)
    extra.expressions=s.expressions.map(e=>{
     check(e&&ids.includes(e.actor)&&emotions.includes(e.expression)&&Number.isFinite(e.at)&&Number.isFinite(e.duration)&&e.at>=(ends[e.actor]??0)&&e.duration>=.25&&e.at+e.duration<=len,label+'invalid or overlapping actor expression cue.')
     ends[e.actor]=e.at+e.duration
     return {actor:e.actor,at:e.at,duration:e.duration,expression:e.expression}
    })
   }
   if(s.keyframes!=null){
    check(Array.isArray(s.keyframes)&&s.keyframes.length<=64,label+'maximum 64 keyframes.')
    const last=Object.create(null)
    extra.keyframes=s.keyframes.map(k=>{
     check(k&&ids.includes(k.actor)&&Number.isFinite(k.time)&&k.time>=0&&k.time<=len&&Array.isArray(k.angles)&&k.angles.length===8&&k.angles.every(a=>Number.isFinite(a)&&Math.abs(a)<=Math.PI),label+'invalid keyframe; eight joint angles in radians.')
     check(k.easing==null||['smooth','linear','hold'].includes(k.easing),label+'invalid keyframe easing.')
     check(k.part==null||['body','arms','legs','leftArm','rightArm','leftLeg','rightLeg'].includes(k.part),label+'invalid keyframe part.')
     const times=last[k.actor]??=Array(4).fill(-1)
     require('./reference.cjs').parts(k.part).forEach((active,i)=>{
      if(active){
       check(k.time>times[i],label+'keyframe times must increase on each limb.')
       times[i]=k.time
      }
     })
     return {actor:k.actor,time:k.time,angles:k.angles,...(k.part?{part:k.part}:{}),...(k.easing?{easing:k.easing}:{})}
    })
   }
   Object.assign(extra,{expression:s.expression,lighting:s.lighting,procedural:true,cast:ids.map(id=>cast.find(ch=>ch.id===id)),explicitCast:s.characters!=null,effects,speaker:s.speaker,voice:s.voice||members.find(c=>c.id===s.speaker)?.voice})
  }
  return {start,duration:len,location,subtitle,camera,action,...extra}
 })
 check(cursor===duration,'Scenes total '+cursor+' seconds. Match '+duration+' seconds or omit all scene timings.')
 check(shots.reduce((n,s)=>n+(s.dialogue?.length|| (s.subtitle?1:0)),0)<=48,'Use at most 48 spoken lines per video.')
 if(procedural){
  require('./contact.cjs').prepare(shots,format!=='2d')
  require('./environment.cjs').compile(shots,InputError)
 }
 if(format!=='2d')for(const shot of shots){
  check(!shot.diagram,'Diagrams require the 2d renderer.')
  shot.renderer=format
  if(/\borbit(?:al|ing)?\b|360[- °]/i.test(prompt)&&shot.camera==='directed')shot.camera='orbit'
 }
 return {duration,...(story.audio_mix?{audio_mix:mix}:{}),...(muteScore?{muteScore:true}:{}),...(format==='2d'?{}:{renderer:format}),...(engine==='auto'?{}:{speech_engine:engine}),mode:procedural?'procedural':combat?'battle':'reel',shots}
}
module.exports={plan,places,InputError}

