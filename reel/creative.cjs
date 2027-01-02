const {InputError}=require('./plan.cjs')
const {timing}=require('./screenplay.cjs')
function authored(input){
 const {prompt,scenes}=input
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>4000)throw new InputError('Provide a prompt of 1–4000 characters.')
 if(!Array.isArray(scenes)||!scenes.length||scenes.length>18||scenes.some(s=>!s||typeof s!=='object'||Array.isArray(s)))throw new InputError('Supply 1–18 scene objects.')
 if(input.mode&&input.mode!=='procedural'&&input.characters?.length)throw new InputError('Use procedural mode for a custom cast.')
 const fixed=scenes.some(s=>s.duration!=null)
 if(fixed&&scenes.some(s=>!Number.isInteger(s.duration)||s.duration<2))throw new InputError("Use whole seconds for all scenes or omit all durations.")
 const duration=input.duration??(fixed?scenes.reduce((n,s)=>n+s.duration,0):undefined)
 const times=timing(prompt,{duration},scenes.length)
 if(times.length!==scenes.length)throw new InputError('Prompt and supplied scene count disagree.')
 const constrained=/\bscene\s+(?:\d+|one|two|three|four|five|six)\s*(?:lasts|for|:|[-–])?\s*\d+\s*(?:s|seconds?)\b|\bscenes?\s*(?:of|x|×)\s*\d+|\b\d+\s*(?:s|seconds?)\s+each/i.test(prompt)
 if(fixed&&constrained&&scenes.some((s,i)=>s.duration!==times[i]))throw new InputError('Scene timings disagree with the brief.')
 return {prompt,mode:input.mode??'procedural',characters:input.characters,duration:times.reduce((a,b)=>a+b,0),
  scenes:scenes.map((s,i)=>({...s,duration:fixed?s.duration:times[i]}))}
}
function renderer(input){
 const brief=typeof input.prompt==='string'?input.prompt:''
 const match=brief.replace(/\b(?:no|not|without)\s+(?:2\.5d|3d|voxel|2d)\b/gi,'').match(/\b(2\.5d|3d|voxel|2d)\b(?!\s+print)/i)?.[0]?.toLowerCase()
 if(/\b(?:photorealistic|photoreal|path.traced|blender cycles)\b/i.test(brief)&&(!input.renderer||input.renderer==='auto'))throw new InputError('Photorealistic rendering is unavailable. Select 2D, 2.5D or voxel 3D explicitly.')
 const requested=input.renderer??'auto'
 if(!['auto','2d','2.5d','3d','stylized3d'].includes(requested))throw new InputError('Choose auto, 2d, 2.5d, 3d or stylized3d.')
 const stylized=/\b(?:stylized|cinematic)\s+3d\b/i.test(brief)
 const selected=requested==='auto'?(stylized?'stylized3d':match==='voxel'?'3d':match||'2d'):requested
 return {requested,selected,available:['2d','2.5d','3d','stylized3d'],ready:true}
}
function blueprint(input,board,story,cast,warnings){
 const render=renderer(input)
 if(render.selected==='stylized3d')warnings.push('Smooth procedural mesh characters use the articulated 3D rig. Blender export is separate and requires a local installation.')
 else if(render.selected!=='2d')warnings.push('Articulated voxel actors use cast colors and sampled costumes. Review contact times, expressions and keyframes before rendering.')
 const direction=board.direction||{}
 const assets=new Map()
 function request(kind,subject,fallback){
  assets.set(JSON.stringify([kind,subject]),{kind,subject,source:kind==='research'?'assistant':story.generateFresh?'generated':'assistant',fallback})
 }
 if(input.roles!=null&&(!Array.isArray(input.roles)||input.roles.length>4||input.roles.some((r,i,a)=>!r||!cast.some(c=>c.id===r.id)||a.findIndex(v=>v.id===r.id)!==i||
  Object.entries(r).some(([key,v])=>!['id','goal','temperament','relationship'].includes(key)||typeof v!=='string'||!v.trim()||v.length>180))))throw new InputError('Supply unique cast roles with short goal, temperament or relationship notes.')
 const roles=cast.map(c=>{
  request('character',c.id,'procedural palette')
  const inferred=direction.roles?.find(r=>r.id===c.id)
  const notes=input.roles?.find(r=>r.id===c.id)
  return {id:c.id,voice:c.voice,goal:notes?.goal||inferred?.goal,temperament:notes?.temperament||inferred?.temperament,relationship:notes?.relationship}
 })
 const questions=[]
 for(const role of roles)if(!role.goal||!role.temperament)questions.push('What motivates '+role.id+' and how do they react?')
 const music=!story.muteScore&&!/\b(?:no|without) (?:background )?music\b/i.test(board.prompt)
 if(music)request('music','original score','local score')
 if(/\b(?:explain|tutorial|research|facts?|history)\b/i.test(board.prompt))request('research','verify factual statements','ask user')
 if(!render.ready)request('model',render.selected+' scene layout','wait for renderer support')
 const shots=story.shots.map((s,i)=>{
  const prev=direction.memory?.[i]
  const beat=story.shots.length===1?'complete':i===0?'setup':i===story.shots.length-1?'resolution':i===story.shots.length-2?'climax':'development'
  const lines=s.dialogue?.length?s.dialogue:s.subtitle?[{speaker:s.speaker||'narrator',at:0,duration:s.duration,text:s.subtitle}]:[]
  request('environment',s.location,'local background')
  for(const d of lines)request('voice',d.speaker,'configured speech engine')
  const cues=story.audio_mix?.ambience===0?[]:(s.effects||[]).map(effect=>({at:0,effect}))
  if(story.audio_mix?.effects!==0){
   if(s.action==='handshake')cues.push({at:s.duration*.25,effect:'handshake'})
   for(const event of require('./impact-audio.cjs').events(s))cues.push({at:event.at,effect:event.kind})
   for(const m of s.moves||[])if(!m.contact&&!m.defense)cues.push({at:m.at,effect:m.action,actor:m.actor})
  }
  if(story.audio_mix?.effects!==0&&!cues.length&&!['talk','idle','landscape'].includes(s.action))cues.push({at:0,effect:s.action})
  for(const c of cues)request('sound',c.effect,'local synthesis')
  const emotion=s.expression||lines[0]?.delivery||'neutral'
  return {scene:i+1,start:s.start,end:s.start+s.duration,beat,before:prev?.before,after:prev?.after,location:s.location,action:s.action,
   camera:s.camera,lighting:s.lighting||'day',emotion,dialogue:lines,score:music?require('./score.cjs').mood(s,story.audio_mix?.score):'off',cues}
 })
 const enhanced_prompt=[board.prompt.trim(),story.duration+'s vertical '+render.selected+' pixel art. Maintain cast identity and continuity.',
  ...roles.map(r=>[r.id,r.goal,r.temperament,r.relationship].filter(Boolean).join(' — ')),
  ...shots.map(s=>[s.start+'–'+s.end+'s',s.beat,s.location,s.action,s.after,s.emotion,s.camera,s.lighting,s.score].filter(Boolean).join(' · '))].join('\n')
 return {version:1,source:input.scenes?'authored':'local draft',renderer:render,genre:direction.genre,enhanced_prompt,roles,shots,questions,
  asset_requests:[...assets.values()],next_step:render.ready&&story.generateFresh?'Render directly. The worker generates fresh art, speech, score and effects for this job.':render.ready?'Gather assistant assets and refine the storyboard before rendering. Report unavailable assets and fallbacks.':'Wait for renderer support or explicit approval for 2d.'}
}
module.exports={authored,blueprint,renderer}
