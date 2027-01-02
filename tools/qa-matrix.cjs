// No real Blob writes or remote voice requests. Runs the HTTP handler and actual FFmpeg.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process'),Module=require('node:module')
const {profile}=require('../reel/profiles.cjs'),fixtures=require('./qa-fixtures.cjs')
const rows=new Map(),load=Module._load,tasks=[]
let revision=0
const mock={
 list:async({prefix=''})=>({blobs:[...rows].filter(([k])=>k.startsWith(prefix)).map(([pathname,v])=>({pathname,size:v.data.length,uploadedAt:new Date()})),hasMore:false}),
 get:async k=>rows.has(k)?{stream:rows.get(k).data,blob:{etag:rows.get(k).etag}}:null,
 put:async(k,v,o)=>{assert.equal(o.access,'private');if(o.ifMatch&&rows.get(k)?.etag!==o.ifMatch)throw Error('Precondition failed');if(rows.has(k)&&!o.allowOverwrite&&!o.ifMatch)throw Error('Taken')
  if(typeof v!=='string'&&!Buffer.isBuffer(v)){const chunks=[];for await(const chunk of v)chunks.push(chunk);v=Buffer.concat(chunks)}
  const etag=String(++revision);rows.set(k,{data:Buffer.from(v),days:o.ttlDays,etag});return {etag}},
 del:async(keys,o)=>{for(const k of [keys].flat()){if(o?.ifMatch&&rows.get(k)?.etag!==o.ifMatch)throw Error('Precondition failed');rows.delete(k)}},
 issueSignedToken:async()=>'',presignUrl:async()=>({presignedUrl:'https://example.test/?qa'})
}
Module._load=function(n,...a){
 if(n==='@vercel/blob')return mock
 if(n==='@vercel/functions')return {waitUntil:p=>tasks.push(p)}
 if(n==='node-edge-tts')return {EdgeTTS:class{async *streamAudio(){throw Error('Offline fixture')}}}
 return load.call(this,n,...a)
}
process.env.REEL_ALLOW_BASIC_VOICE='1' // Deterministic synthesis for network-free CI only.
process.env.WORKER_SECRET='local-fixture';process.env.REELS_STORE_ID='local-fixture'
const handler=require('../api/movie.js')
Module._load=load
const call=(body,auth='local-fixture')=>handler({method:'POST',body,headers:{authorization:'Bearer '+auth}},{setHeader(){},status(){return this},json(x){return x}})
async function run(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phase4-'))
 try{
  assert.equal((await call({operation:'usage'},'wrong')).error_code,'UNAUTHORIZED')
  assert.equal((await call({story:{duration:99}})).error_code,'INVALID_INPUT')
  const plan=await call({operation:'plan_pixel_story',input:{prompt:'A 3D battle in a storm',duration:30}})
  assert.equal(plan.blueprint.renderer.ready,true)
  assert.equal((await call({story:{...plan.storyboard,renderer:'invalid',shots:plan.storyboard.scenes}})).error_code,'INVALID_INPUT')
  assert.equal(rows.size,0)
  const fixture=fixtures[0]
  const blocked=await call({story:{...fixture,shots:fixture.scenes,asset_kit:{policy:'wait'}}})
  assert.equal(blocked.error_code,'ASSET_INPUT')
  assert.equal(rows.size,0)
  // Exercise the supplied voice path with real offline fixture speech.
  const {PNG}=require('pngjs')
  const sky=new PNG({width:90,height:160})
  sky.data.fill(Buffer.from([30,120,190,255]))
  const files=[{kind:'environment',subject:'room',data:PNG.sync.write(sky).toString('base64')}]
  for(const [line,d] of fixture.scenes[0].dialogue.entries()){
   const [part]=await require('../reel/speech.cjs').narrate({shots:[{subtitle:d.text,duration:5}]})
   const data=execFileSync(require('@ffmpeg-installer/ffmpeg').path,['-v','error','-f','f32le','-ar','48000','-ac','1','-i','pipe:0','-ar','16000','-f','s16le','pipe:1'],{input:part.audio}).toString('base64')
   files.push({kind:'voice',subject:d.speaker,line,data})
  }
  fixtures.push({...fixture,name:'supplied',request_id:'supplied-kit',asset_kit:{policy:'fallback',files}})
  fixtures.push({...fixtures[1],renderer:'3d',name:'voxel',request_id:'voxel-orbit',scenes:fixtures[1].scenes.map((s,i)=>({...s,camera:['orbit','duel','low'][i]}))})
  fixtures.push({...fixtures[1],renderer:'stylized3d',name:'stylized',request_id:'mesh-orbit',scenes:fixtures[1].scenes.map(s=>({...s,camera:'dolly'}))})
  fixtures.push({...fixture,renderer:'2.5d',name:'depth',request_id:'ortho'})
  for(const f of fixtures){
   const story={...f,shots:f.scenes}
   const start=Date.now(),job=await call({story,request_id:f.request_id,async:true})
   assert.equal(job.status,'rendering')
   const duplicate=await call({story,request_id:f.request_id,async:true})
   assert.equal(duplicate.job_id,job.job_id)
   await tasks.at(-1)
   const done=await call({job_id:job.job_id})
   assert.equal(done.status,'done',JSON.stringify(done))
   assert.ok(Date.parse(done.links_expire)<=done.expires_at)
   assert.equal(done.verification.frames,done.total_frames)
   assert.ok(Math.abs(done.verification.audio_samples-48000*f.duration)<1024)
   const media=[...rows].find(([k])=>k.startsWith('reels/'+done.job_id)&&k.endsWith('.mp4'))
   const captions=[...rows].find(([k])=>k.startsWith('reels/'+done.job_id)&&k.endsWith('.srt'))
   const file=path.join(dir,f.name+'.mp4');fs.writeFileSync(file,media[1].data)
   const {streams}=JSON.parse(execFileSync(require('@ffprobe-installer/ffprobe').path,['-v','error','-show_entries','stream=codec_name,channels,sample_rate,width,height,nb_frames,duration,r_frame_rate','-of','json',file]))
   const video=streams.find(s=>s.codec_name==='h264'),audio=streams.find(s=>s.codec_name==='aac'),p=profile(f.quality)
   assert.equal(video.width,p.width);assert.equal(video.height,p.height);assert.equal(+video.nb_frames,p.fps*f.duration);assert.equal(+video.duration,f.duration);assert.ok(audio&&Math.abs(+audio.duration-f.duration)<.05)
   assert.equal(audio.channels,2);assert.equal(+audio.sample_rate,48000);assert.equal(done.audio.channels,2)
   assert.equal(video.r_frame_rate,p.fps+'/1');assert.equal(done.total_frames,done.frames_completed)
   assert.ok(Math.abs(done.expires_at-done.updated-2700000)<10000)
   assert.equal(tasks.length,fixtures.indexOf(f)+1)
   assert.ok(![...rows.keys()].some(k=>k.startsWith('leases/')))
   if(f.renderer)assert.equal(done.renderer,f.renderer)
   if(f.name==='voxel')assert.ok(Object.keys(done.audio.mix.impacts).length)
   if(f.name==='supplied'){
    assert.deepEqual(done.audio.providers,['supplied'])
    assert.ok(!rows.get('jobs/'+job.job_id+'.json').data.toString().includes(files[1].data))
   }
   if(f.name==='long'){assert.equal(done.audio.lines,6);assert.equal(+video.nb_frames,2700)}
   assert.equal(media[1].days,1)
   assert.equal(captions[1].days,1)
   if(['silent','combat','voxel','stylized'].includes(f.name))assert.equal(captions[1].data.toString().trim(),'')
   else assert.ok(captions[1].data.toString().includes('-->'))
   assert.ok((await call({operation:'list'})).jobs.some(j=>j.job_id===job.job_id))
   assert.equal((await call({operation:'delete',job_id:job.job_id,created:job.created,confirm:false})).error_code,'INVALID_INPUT')
   assert.equal((await call({operation:'delete',job_id:job.job_id,created:job.created,confirm:true})).status,'deleted')
   assert.equal((await call({job_id:job.job_id})).error_code,'INVALID_INPUT')
   console.log(JSON.stringify({name:f.name,quality:f.quality,duration:f.duration,frames:+video.nb_frames,bytes:done.bytes,ms:Date.now()-start,warning:done.warning}))
  }
  assert.equal((await call({operation:'usage'})).bytes.media,0)
  assert.equal([...rows.keys()].filter(k=>k.startsWith('leases/')).length,0)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1})
