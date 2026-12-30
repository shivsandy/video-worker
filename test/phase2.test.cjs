const test=require('node:test')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {narrate}=require('../reel/speech.cjs')
const {profile}=require('../reel/profiles.cjs')
const {snapshot,progress}=require('../reel/jobs.cjs')
const {scene}=require('../reel/procedural.cjs')
test('frame reuse matches independent frames and quality has correct timing',()=>{
 const frame=scene({duration:3,action:'talk',location:'room',camera:'push'})
 const rgb=Buffer.allocUnsafe(360*640*3)
 for(const f of [0,1.6,30,71]){
  const reference=frame(f)
  assert.equal(frame(f,rgb),rgb)
  assert.deepEqual(reference,rgb)
 }
 assert.throws(()=>profile('constructor'))
 for(const quality of ['preview','standard','cinematic']){
  const {fps}=profile(quality)
  assert.equal(progress({fps,total_frames:15*fps,scenes:[{start:0,duration:5},{start:5,duration:10}]},5*fps+1,0,1000).current_scene,2)
 }
 assert.equal(snapshot({status:'done',expires_at:100},100).status,'expired')
 assert.equal(snapshot({status:'done'},100).status,'done')
})
test('two simultaneous voices, repeated dialogue shared, local fallback only for failed lines',async()=>{
 const sample=execFileSync(require('@ffmpeg-installer/ffmpeg').path,['-loglevel','error','-f','lavfi','-i','sine=frequency=400:duration=0.3','-f','mp3','pipe:1'])
 let current=0,max=0,requests=0
 class Voice{
  async *streamAudio(text){
   requests++
   max=Math.max(++current,max)
   await new Promise(r=>setTimeout(r,10))
   current--
   if(text==='Unavailable')throw Error('failed')
   yield sample
  }
 }
 const shots=['One','Two','One','Unavailable'].map((subtitle,i)=>({subtitle,voice:'en-US-AriaNeural',start:i*5}))
 const parts=await narrate({shots},null,Voice)
 assert.equal(requests,4)
 assert.equal(max,2)
 assert.equal(parts[0],parts[2])
 assert.ok(parts[1].audio.length)
 assert.ok(parts[3].offline&&parts[3].audio.length)
})
test('private usage pagination, safe history and conditional deletion',async t=>{
 const id='11111111-1111-1111-1111-111111111111'
 const job={job_id:id,asset_id:'abc',created:Date.now(),status:'rendering',input:{script:'hidden'}}
 const path='jobs/'+id+'.json',deleted=[]
 const mock={
  list:async({cursor})=>cursor?{blobs:[{pathname:path,size:200,uploadedAt:new Date()}],hasMore:false}:
   {blobs:[{pathname:'reels/one.mp4',size:950000000}],hasMore:true,cursor:'second'},
  get:async()=>({stream:JSON.stringify(job),blob:{etag:'rev1'}}),
  del:async(...args)=>deleted.push(args)
 }
 const Module=require('node:module'),old=Module._load
 Module._load=function(name,...args){return name==='@vercel/blob'?mock:old.call(this,name,...args)}
 const {usage,history,remove}=require('../reel/storage.cjs')
 Module._load=old
 const store={access:'private'}
 assert.equal((await usage(store)).state,'paused')
 const result=await history(store,async()=>job)
 assert.equal(result.jobs[0].job_id,id)
 assert.ok(!JSON.stringify(result).includes('hidden'))
 await assert.rejects(remove(store,id,job.created,true),/active/)
 job.status='done'
 await assert.rejects(remove(store,id,job.created,false),/Confirm/)
 await assert.rejects(remove(store,id,job.created-1,true),/changed/)
 assert.equal(deleted.length,0)
 await remove(store,id,job.created,true)
 assert.deepEqual(deleted[0][0],['reels/'+id+'-abc.mp4','reels/'+id+'-abc.srt'])
 assert.equal(deleted[1][0],path)
 assert.equal(deleted[1][1].ifMatch,'rev1')
})
test('four roles keep distinct male and female voices for the same sentence',async t=>{
 const {inspect}=require('../reel/story.cjs')
 const board=inspect('plan_pixel_story',{prompt:'Mother: The light is on.\nFather: The light is on.\nSister: The light is on.\nBrother: The light is on.',duration:20}).storyboard
 const cast=board.characters
 assert.deepEqual(cast.map(c=>c.voice),['Jenny','Guy','Aria','Christopher'].map(v=>'en-US-'+v+'Neural'))
 const shots=require('../reel/plan.cjs').plan({...board,shots:board.scenes}).shots
 assert.deepEqual(shots.map(s=>s.voice),cast.map(c=>c.voice))
 const env=process.env
 process.env={...env,REEL_OFFLINE:'1',PIPER_BIN:'',VERCEL:''}
 t.after(()=>{process.env=env})
 const parts=await narrate({shots})
 assert.equal(new Set(parts.map(p=>require('node:crypto').createHash('sha256').update(p.audio).digest('hex'))).size,4)
})
test('prompt roles are respected when a woman speaks first',()=>{
 const {inspect}=require('../reel/story.cjs')
 const {characters}=inspect('plan_pixel_story',{prompt:'A woman and a man talking about their jobs.',duration:30}).storyboard
 assert.deepEqual(characters.map(c=>c.voice),['en-US-JennyNeural','en-US-GuyNeural'])
})
