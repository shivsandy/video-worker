const {plan,places,InputError}=require('./plan.cjs')
const {characters,props}=require('./assets.cjs')
const {actions}=require('./motion.cjs')
const {profile}=require('./profiles.cjs')
const {estimatedBytes}=require('./admission.cjs')
const {settings,interactions,accessories,views}=require('./stage.cjs')
const locations=[...settings,...places,'city','street','room','kitchen']
const catalog={capabilities:{renderers:['2d','2.5d','3d','stylized3d'],depth:'voxel and rounded mesh rendering',blender:{backend:'local',engines:['workbench','eevee','cycles'],styles:['classic','feature','realistic'],advanced_engine:'cycles',cloud:false,limitations:'Procedural stylized characters; realistic materials are not photorealistic human animation.'},automatic_assets:['procedural','battle','reel'],speech:['kokoro','edge','auto'],seconds:[15,90],max_scenes:18,scene_regeneration:'plan_pixel_story.regenerate_scene',persistent_asset_cache:false},interactions,accessories,views,characters,props,locations,actions}
const fail=message=>{throw new InputError(message)}
function draft(input,warnings){
 const prompt=input.prompt
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>4000)fail('Provide 1–4000 characters.')
 const directed=require('./script.cjs').read(input,locations,warnings)||require('./sequence.cjs').journey(input,locations,warnings)||require('./screenplay.cjs').compile(input,locations,warnings)
 if(directed)return directed

 const taj=/taj mahal/i.test(prompt),cake=/cake|baking/i.test(prompt)
 const tutorial=cake&&/how to|explain|tutorial/i.test(prompt)
 let lines=prompt.trim().split(/\n+|(?<=[.!?])\s+/).filter(Boolean)

 if(taj&&lines.length===1)lines=['A monument was commissioned in Agra.','Workers prepared the foundation.','White marble arrived at the site.','Builders raised the dome.','Artisans added intricate inlay.','The Taj Mahal stood complete.']
 const eggFree=tutorial&&/egg.free|without eggs?|no eggs?|vegan/i.test(prompt)
 if(tutorial){
  const dry=/chocolate/i.test(prompt)?'flour, cocoa and sugar':'flour and sugar'
  const fat=/vegan|dairy.free|without butter/i.test(prompt)?'vegetable oil':'softened butter'
  const finish=/frost|icing/i.test(prompt)?'Cool completely before adding icing.':'Let the cake cool before serving.'
  lines=['Start with '+dry+'.',eggFree?'Mash a ripe banana for binding.':'Break eggs into a bowl.','Mix in '+fat+'.','Stir the batter until smooth.','Bake until golden.',finish]
 }
 const times=require('./screenplay.cjs').timing(prompt,input,lines.length)
 const duration=times.reduce((a,b)=>a+b,0)
 const n=times.length
 if(n<1||n>18||n*2>duration)fail('Choose 1–18 scenes with at least two seconds each.')
 if(n!==lines.length)warnings.push('Check scene allocation. Extra shots are silent and long sections are grouped.')
 if(/fly|flying|spaceship|planet|underwater|dinosaur|driv(e|ing)/i.test(prompt))warnings.push('Requested setting or motion has no dedicated asset. Edit the suggested shots.')
 if(!tutorial&&/pick up|hammer|pour|stir|mixing/i.test(prompt))warnings.push('Props are staged sprites. Hands do not manipulate them.')
 if(input.characters!=null&&!Array.isArray(input.characters))fail('Use a character array.')
 const cast=input.characters?.length?structuredClone(input.characters):[]
 if(!Array.isArray(cast))fail('Use a character array.')
 const names=new Map()
 for(const line of lines){
  const name=line.match(/^([a-z][a-z -]{0,25}):\s*/i)?.[1]?.toLowerCase().replace(/ +/g,'-')
  if(name&&!names.has(name)){
   names.set(name,name)
   if(!cast.some(c=>c?.id===name))cast.push({...characters[cast.length%4],id:name,gender:require('./voices.cjs').role(name),voice:undefined})
  }
 }
 if(!cast.length&&!taj)cast.push(characters[cake?0:/builder|hammer/i.test(prompt)?2:3])
 let carryingBook=false
 let location=cake?'kitchen':'city'
 const scenes=Array.from({length:n},(_,i)=>{
  const from=Math.ceil(i*lines.length/n),to=Math.ceil((i+1)*lines.length/n)
  const line=lines.slice(from,to).join(' ')
  const speaker=line.match(/^([a-z][a-z -]{0,25}):\s*/i)?.[1]?.toLowerCase().replace(/ +/g,'-')
  const subtitle=line.replace(/^[a-z][a-z -]{0,25}:\s*/i,'').replace(/\b(?:exactly\s+)?\d+\s+scenes?\b/ig,'').trim()
  location=taj?places[Math.floor(i*6/n)]:locations.find(l=>new RegExp('\\b'+l+'s?\\b','i').test(line))||location
  const action=taj?'landscape':speaker?'talk':actions.find(a=>new RegExp('\\b'+a+'(?:s|ing)?\\b','i').test(line))||'talk'
  const shot={location,action,subtitle,duration:times[i],camera:['push','pan','pull'][i%3]}
  if(!taj){
   if(!speaker&&!tutorial){
    Object.assign(shot,require('./environment.cjs').direction(line))
    const effects=['rain','snow','fog','lightning','leaves','smoke'].filter(e=>
     new RegExp('\\b'+e+'[a-z]*','i').test(line)&&!line.toLowerCase().includes('no '+e))
    if(/\b(?:downpour|drizzle)\b/i.test(line)&&!effects.includes('rain'))effects.push('rain')
    if(effects.length)shot.effects=effects.slice(0,4)
    if(/\b(?:night|midnight)\b/i.test(line))shot.lighting='night'
    else if(/\b(?:dusk|sunset)\b/i.test(line))shot.lighting='dusk'
   }
   if(speaker)shot.speaker=speaker
   shot.props=props.filter(p=>line.toLowerCase().includes(p)).slice(0,4).map(id=>({id}))
   if(tutorial&&cast[0]){
    const kind=['lift','crack','pour','stir','hold','hold'][Math.min(i,5)]
    shot.interaction={actor:cast[0].id,kind:eggFree&&i===1?'stir':kind,prop:i===1&&!eggFree?'egg':i===3?'bowl':i>=4?'cake':'bowl'}
    shot.props=i===1&&!eggFree||i===2?[{id:'bowl',x:156}]:i===5?[{id:'cake'}]:[]
    if(i===4){shot.diagram='baking';delete shot.interaction;shot.camera='static'}
    if(i===5)delete shot.interaction
   }else if(/hammer/i.test(line)){shot.interaction={actor:cast[0].id,kind:'hammer',prop:'hammer'};shot.props=[]}
   if(!shot.interaction&&!cake&&cast[0]&&action!=='landscape'){
    const book=/\bbook\b/i.test(line)
    if(book&&/\b(find|found|carr(?:y|ies|ying)|take|took|pick(?:s|ed)? up|open|read|hold|turn|give|hand)\b/i.test(line))carryingBook=true
    if(carryingBook){
     shot.interaction={actor:cast[0].id,kind:/\b(?:read|open|page|map|turn)\b/i.test(line)?'open':'hold',prop:'book'}
     shot.props=shot.props.filter(p=>p.id!=='book')
     if(/\b(?:give|return|drop|leave|put down|hand)\b/i.test(line))carryingBook=false
    }
   }
   if(cake&&!tutorial&&!shot.props.length)shot.props=[{id:i===n-1?'cake':'bowl'}]
  }
  return shot
 })
 if(!taj&&!cake&&!names.size)warnings.push('Rule-based draft. Review narration, cast and setting before rendering.')
 return {prompt,mode:taj?'reel':'procedural',duration,characters:cast,scenes}
}
function inspect(operation,input={}){
 if(operation==='list_pixel_assets')return catalog
 if(!input||typeof input!=='object')fail('Provide storyboard fields.')
 const warnings=[]
 if(operation!=='plan_pixel_story'&&(!Array.isArray(input.scenes)||!input.prompt?.trim?.()||!input.mode||!Number.isInteger(input.duration)))fail('Provide prompt, duration, mode and scenes.')
 const planning=operation==='plan_pixel_story'
 if(planning)input=require('./sequence.cjs').vary(input)
 const board=planning?(input.scenes!=null?require('./creative.cjs').authored(input):draft(input,warnings)):input
 const quality=input.quality??'standard',p=profile(quality)
 const story=plan({...board,audio_mix:input.audio_mix,renderer:input.renderer,speech_engine:input.speech_engine,shots:board.scenes})
 const assets=require('./kit.cjs').attach(story,{...input,prompt:board.prompt},planning)
 const frames=story.duration*p.fps
 const estimate={frames,estimated_seconds:Math.ceil(2+(story.renderer==='stylized3d'?2.8:story.renderer?1.65:1)*story.duration*({preview:.18,standard:.45,cinematic:.85}[quality])),reserved_bytes:estimatedBytes(p.kbps,story.duration)}
 if(operation==='estimate_render_cost')return estimate
 if(operation==='preview_scene'){
  const index=input.scene_index??0,at=input.at??0
  const shot=story.shots[index]
  if(!Number.isInteger(index)||!shot||!Number.isFinite(at)||at<0||at>=shot.duration)fail('Use a valid zero-based scene index and time within the scene.')
  const level=Math.min(2,story.shots.slice(0,index).filter(s=>s.action==='transform').length)
  const rgb=require('./scene.cjs').scene(shot,'',level)(shot.renderer?at*24:Math.floor(at*24))
  const {PNG}=require('pngjs')
  const png=new PNG({width:360,height:640})
  for(let i=0,j=0;i<rgb.length;i+=3,j+=4){png.data[j]=rgb[i];png.data[j+1]=rgb[i+1];png.data[j+2]=rgb[i+2];png.data[j+3]=255}
  return {scene_index:index,at,png:PNG.sync.write(png).toString('base64')}
 }
 const combat=require('./choreography.cjs').review(story.shots)
 for(const m of combat)if(m.outcome==='missed')warnings.push('Scene '+m.scene+' at '+m.at+'s: '+m.actor+' missed '+m.target+'.')
 const cast=require('./voices.cjs').assign(board.characters||[],board.scenes)
 const blueprint=planning?require('./creative.cjs').blueprint(input,board,story,cast,warnings):undefined
 if(assets&&blueprint){
  blueprint.asset_requests=assets.requests
  if(!assets.ready)blueprint.next_step='Pause before rendering. Supply missing assets or approve fallbacks, then plan again.'
  if(assets.requests.some(r=>r.state==='fallback'))warnings.push('Using fallback assets. Review the asset list before rendering.')
 }
 return {valid:true,assets,blueprint,combat,warnings,estimate,direction:board.direction,storyboard:{...(story.audio_mix?{audio_mix:story.audio_mix}:{}),...(input.asset_kit?{asset_kit:{policy:"wait"}}:{}),...(input.renderer?{renderer:input.renderer}:{}),...(input.speech_engine?{speech_engine:input.speech_engine}:{}),prompt:board.prompt,mode:story.mode,duration:story.duration,quality,characters:cast,scenes:board.scenes||story.shots.map(({duration,location,action,camera,subtitle})=>({duration,location,action,camera,subtitle}))}}
}
module.exports={inspect}
