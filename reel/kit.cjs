// Stateless assistant handoff. Raw references and notes stay out of the receipt.
const {PNG}=require('pngjs')
const {createHash}=require('node:crypto')
const {lines}=require('./dialogue.cjs')
function fail(message){throw new (require('./plan.cjs').InputError)(message)}
function image(bytes){
 if(bytes.length<33||bytes.length>49152||bytes.readUInt32BE(16)>512||bytes.readUInt32BE(20)>1024||bytes[24]!==8||bytes[28]!==0)fail('Use an 8-bit noninterlaced PNG at most 512x1024 and 48 KiB.')
 try{return PNG.sync.read(bytes)}catch{fail('Invalid PNG reference.')}
}
// Each occupied cell stores the RGB color and an estimated depth interval.
// Side and back silhouettes constrain a visual hull, never inferred hidden detail.
function hull(views){
 const grid=(p,x,y)=>4*(Math.floor((y+.5)*p.height/32)*p.width+Math.floor((x+.5)*p.width/16))
 const spans=[]
 for(let y=0;y<32;y++)for(let x=0;x<16;x++){
  const i=grid(views.front,x,y)
  if(views.front.data[i+3]<128||views.back&&views.back.data[grid(views.back,15-x,y)+3]<128)continue
  let start=-1
  for(let z=0;z<=16;z++){
   const occupied=z<16&&(views.side?views.side.data[grid(views.side,z,y)+3]>=128:z>=6&&z<10)
   if(occupied&&start<0)start=z
   if(!occupied&&start>=0){spans.push([x,y,start,z-start,views.front.data.readUIntBE(i,3)]);start=-1}
  }
 }
 if(!spans.length)fail('Reference silhouettes do not overlap.')
 return spans
}
function prepare(story,kit,planning=false){
 if(kit==null)return
 if(typeof kit!=='object'||Array.isArray(kit)||JSON.stringify(kit).length>524288)fail('Use an asset kit under 512 KiB including base64.')
 const {files=[],research=[],policy='wait'}=kit
 if(policy!=='wait'&&process.env.REEL_ALLOW_BASIC_VOICE!=='1')fail('Fresh assistant assets are required; fallback to built-in assets is disabled.')
 if(!Array.isArray(files)||files.length>48||!Array.isArray(research)||research.length>8||!['wait','fallback'].includes(policy))fail('Invalid asset kit.')
 const sources=research.map(r=>{
  if(!r||typeof r.fact!=='string'||!r.fact.trim()||r.fact.length>500||typeof r.source!=='string'||r.source.length>500||!URL.canParse(r.source)||new URL(r.source).protocol!=='https:'||new URL(r.source).username||new URL(r.source).password)fail('Supply a short fact and public HTTPS source.')
  return {fact:r.fact,source:r.source}
 })
 const cast=new Map(story.shots.flatMap(s=>(s.cast||[]).map(c=>[c.id,c])))
 const locations=new Set(story.shots.map(s=>s.location))
 const dialogue=lines(story),bindings=[],library=new Map(),views=new Map(),targets=new Set()
 const supplied=new Set(),models=[]
 for(const f of files){
  if(!f||typeof f.subject!=='string'||!f.subject.trim()||f.subject.length>80||typeof f.data!=='string'||!f.data.length)fail('Each asset needs a subject and base64 data.')
  const {kind,subject,data}=f
  const bytes=Buffer.from(data,'base64')
  if(bytes.toString('base64')!==data)fail('Invalid base64 asset.')
  const id=createHash('sha256').update(bytes).digest('hex')
  const slot=JSON.stringify([kind,subject,kind==='character'?f.view||'front':kind==='voice'?f.line:kind==='sound'?f.at:null])
  if(targets.has(slot))fail('Duplicate asset target.')
  targets.add(slot)
  if(kind==='character'){
   const view=f.view||'front'
   if(!cast.has(subject)||!['front','side','back'].includes(view))fail('Unknown cast member or reference view.')
   if(!views.has(subject))views.set(subject,{})
   const p=image(bytes)
   views.get(subject)[view]=p
   if(view==='front'){
    const ch=cast.get(subject)
    try{Object.assign(ch,require('./cutout.cjs').rig({...ch,sprite:data,spriteMode:'cutout'}))}catch{fail('Use a transparent upright full-body front reference for '+subject+'.')}
    supplied.add('character:'+subject)
   }
   continue
  }
  if(kind==='environment'){
   if(story.mode!=='procedural'||!locations.has(subject))fail('Unknown procedural background.')
   const p=image(bytes)
   if(p.width*16!==p.height*9)fail('Background must be 9:16.')
  }else{
   if(!['voice','sound','music'].includes(kind)||bytes.length%2||bytes.length<1600||bytes.length>320000)fail('Use 0.05–10 seconds of mono 16 kHz signed PCM16LE per audio asset.')
   let peak=0
   for(let i=0;i<bytes.length;i+=2)peak=Math.max(peak,Math.abs(bytes.readInt16LE(i)))
   if(peak<80)fail('Audio asset is silent.')
   if(kind==='voice'){
    const line=dialogue[f.line]
    if(!Number.isInteger(f.line)||!line||subject!==(line.speaker||'narrator')||bytes.length/32000>line.duration-.15)fail('Check the zero-based voice line, speaker and recording duration.')
   }
   if(kind==='sound'&&(!Number.isFinite(f.at)||f.at<0||f.at+bytes.length/32000>story.duration))fail('Sound must fit the video at its absolute start time.')
   if(kind==='music'&&(subject!=='original score'||story.muteScore))fail('Use original score for music and enable music in the brief.')
  }
  library.set(id,data)
  bindings.push({id,kind,subject,...(kind==='voice'?{line:f.line}:kind==='sound'?{at:f.at}:{})})
  supplied.add(kind+':'+subject)
 }
 for(const [subject,v] of views){
  if(!v.front)fail('Include a front reference with optional side and back views.')
  const spans=hull(v)
  if(story.renderer){
   // Compact spatial samples once per actor. Keep the full hull only in planning.
   const torso=spans.filter(([x,y])=>x>=4&&x<12&&y>=10&&y<20)
   const voxels=torso.filter(([x,y])=>x%2===0&&y%2===0).slice(0,32)
   ;(story.voxelCostumes??=[]).push({id:subject,voxels})
  }
  if(planning)models.push({subject,views:Object.keys(v),size:[16,32,16],spans})
 }
 for(const ch of cast.values())if(ch.sprite)supplied.add('character:'+ch.id)
 if(sources.length)supplied.add('research:verify factual statements')
 if(bindings.length)story.media={library:Object.fromEntries(library),bindings}
 return {policy,models,sources,supplied,bindings,unique_files:library.size}
}
function receipt(b,kit,story){
 const dialogue=lines(story)
 const requests=b.asset_requests.map(r=>{
  const indices=r.kind==='voice'?dialogue.flatMap((d,i)=>(d.speaker||'narrator')===r.subject?[i]:[]):[]
  const missing=indices.filter(i=>!kit.bindings.some(f=>f.kind==='voice'&&f.line===i))
  const ready=kit.supplied.has(r.kind+':'+r.subject)&&!missing.length
  return {...r,state:ready?'supplied':kit.policy==='fallback'?'fallback':'missing',...(indices.length?{lines:indices,missing_lines:missing}:{})}
 })
 return {requests,ready:b.renderer.ready&&!requests.some(r=>r.state==='missing'),models:kit.models,research:kit.sources,unique_media:kit.unique_files}
}
function restore(story){
 if(story.voxelCostumes)for(const shot of story.shots)shot.costumes=story.voxelCostumes
 if(story.sprites){
  for(const shot of story.shots)for(const c of shot.cast||[])if(Number.isInteger(c.sprite))c.sprite=story.sprites[c.sprite]
  delete story.sprites
 }
 for(const f of story.media?.bindings||[])if(f.kind==='environment'){
  for(const shot of story.shots)if(shot.location===f.subject)shot.backdrop=story.media.library[f.id]
 }
}
function pack(story){
 const copy=structuredClone(story)
 if(copy.sprites)return copy
 const sprites=new Map()
 for(const shot of copy.shots)for(const c of shot.cast||[])if(typeof c.sprite==='string'){
  if(!sprites.has(c.sprite))sprites.set(c.sprite,sprites.size)
  c.sprite=sprites.get(c.sprite)
 }
 if(sprites.size)copy.sprites=[...sprites.keys()]
 return copy
}
function background(shot,b,w,h){
 if(!shot.backdrop)return
 const p=image(Buffer.from(shot.backdrop,'base64'))
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=4*(Math.floor(y*p.height/h)*p.width+Math.floor(x*p.width/w))
  if(p.data[i+3]>=128)b.writeUIntBE(p.data.readUIntBE(i,3),3*(y*w+x),3)
 }
}
module.exports={prepare,receipt,restore,pack,background}

// Never cache generated frames or audio. A retry can reproduce its own design.
function generate(story,root){
 const bytes=key=>createHash('sha256').update(JSON.stringify([root,story.designBrief,key])).digest()
 story.generationSeed=bytes('audio').readUInt32BE()
 const seen=new Set()
 for(const shot of story.shots){
  const env=shot.environment||{}
  shot.environment={...env,seed:bytes(['location',shot.location,env.seed??0]).readUInt16BE()}
  if(!shot.cast?.length&&!shot.explicitCast&&shot.action!=='landscape')shot.cast=[{id:'narrator'}]
  for(const c of shot.cast||[]){
   if(seen.has(c))continue
   seen.add(c)
   const palette=bytes(['actor',c.id])
   for(const [i,key] of ['outfit','hair','eyes'].entries()){
    const base=c[key]||['#397cb2','#322742','#506777'][i]
    c[key]='#'+base.slice(1).match(/../g).map((v,j)=>
     Math.max(0,Math.min(255,parseInt(v,16)+(palette[i*3+j]%43)-21)).toString(16).padStart(2,'0')).join('')
   }
   c.build??=['slim','athletic','stocky'][palette[12]%3]
   c.accessory??=['vest','cap','scarf','none','cape'][palette[13]%5]
   c.trim=palette.readUIntBE(14,3)
   c.hairstyle??=['short','spiky','long'][palette[10]%3]
  }
 }
}
module.exports.generate=generate

function attach(story,input,planning=false){
 if(/\b(?:no|without) (?:background )?music\b/i.test(input.prompt||''))story.muteScore=true
 require('./sequence.cjs').prepare(story,input)
 if(story.generateFresh)return
 if(input.asset_kit==null){if(planning||process.env.REEL_ALLOW_BASIC_VOICE==='1')return;fail('Supply fresh assistant-generated character, environment, voice, music and sound assets for this request.')}
 const kit=prepare(story,input.asset_kit,planning)
 const cast=[...new Map(story.shots.flatMap(s=>(s.cast||[]).map(c=>[c.id,c]))).values()]
 const b=require('./creative.cjs').blueprint({renderer:input.renderer,prompt:input.prompt},{prompt:String(input.prompt||'')},story,cast,[])
 const result=receipt(b,kit,story)
 if(!planning&&!result.ready)fail('Fresh assistant assets are missing. Request the missing assets from the connected assistant before rendering.')
 if(planning)restore(story)
 return result
}
module.exports.attach=attach
