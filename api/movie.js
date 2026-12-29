const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {digest,jobId,validateId,snapshot,progress,problem}=require('../reel/jobs.cjs')
const {put,get,issueSignedToken,presignUrl}=require('@vercel/blob')
const {waitUntil}=require('@vercel/functions')
const {render}=require('../reel/encode.cjs')
const {plan,places,InputError}=require('../reel/plan.cjs')

function store(){
 // On Vercel the SDK obtains OIDC from the active request context.
 const storeId=process.env.REELS_STORE_ID
 if(!storeId)throw Error('Private storage not configured')
 return {storeId,access:'private'}
}
const upload=(pathname,body,contentType)=>put(pathname,body,{
 ...store(),contentType,ttlDays:7,addRandomSuffix:false,allowOverwrite:false
})
const jobPath=id=>'jobs/'+id+'.json'
const writeJob=(job,allowOverwrite=true)=>put(jobPath(job.job_id),JSON.stringify(job),{
 ...store(),contentType:'application/json',ttlDays:7,addRandomSuffix:false,allowOverwrite
})
async function readJson(pathname){
 const record=await get(pathname,{...store(),useCache:false})
 return record?new Response(record.stream).json():null
}
async function readJob(id){
 validateId(id)
 const record=await readJson(jobPath(id))
 if(!record)throw new InputError('Unknown or expired render. Check your job ID.')
 return record
}
function speechCache(job){
 return async(key,load)=>{
  const file='speech/'+(job.root_id||job.job_id)+'/'+key+'.json'
  if(job.root_id){
   try{
    const cached=await readJson(file)
    if(cached)return cached
   }catch{console.warn('Speech checkpoint unavailable',job.job_id)}
  }
  const part=await load()
  try{
   await put(file,JSON.stringify(part),{...store(),contentType:'application/json',
    ttlDays:1,addRandomSuffix:false,allowOverwrite:false})
  }catch{console.warn('Speech checkpoint skipped',job.job_id)}
  return part
 }
}
async function signed(job){
 if(job.status!=='done')return job
 const validUntil=Date.now()+3600000
 async function link(ext){
  const pathname='reels/'+job.job_id+'.'+ext
  const grant=await issueSignedToken({...store(),pathname,operations:['get'],validUntil})
  return (await presignUrl(grant,{access:'private',operation:'get',pathname,validUntil})).presignedUrl
 }
 const [video_url,captions_url]=await Promise.all([link('mp4'),link('srt')])
 return {...job,video_url,download_url:video_url+'&download=1',captions_url:captions_url+'&download=1',links_expire:new Date(validUntil).toISOString()}
}
async function run(job,story,art){
 let dir,result
 try{
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'movie-'))
  let pixels=0
  for(const id of new Set(story.shots.filter(s=>!s.procedural).map(s=>s.location))){
   if(places.includes(id))continue
   const data=Buffer.from(art[id],'base64')
   if(data.length<32||data.toString('ascii',1,4)!=='PNG'||(pixels+=data.readUInt32BE(16)*data.readUInt32BE(20))>16000000)
    throw new InputError('Invalid or oversized PNG')
   fs.writeFileSync(path.join(dir,id+'.png'),data)
  }
  let started
  async function update(fields){
   Object.assign(job,fields,{updated:Date.now()})
   try{await writeJob(job)}catch{console.warn('Progress unavailable',job.job_id)}
  }
  await render(story,dir,async frames=>{
   started??=Date.now()
   const fields=progress(job,frames,started)
   if(frames===job.total_frames)Object.assign(fields,{stage:'encoding',estimated_remaining_seconds:null})
   await update(fields)
  },job.input?speechCache(job):undefined)
  await update({stage:'uploading',progress:95})
  const prefix='reels/'+job.job_id
  await upload(prefix+'.mp4',fs.createReadStream(path.join(dir,'reel.mp4')),'video/mp4')
  await upload(prefix+'.srt',fs.readFileSync(path.join(dir,'captions.srt')),'application/x-subrip')
  result={...job,status:'done',stage:'done',progress:100,render_ms:Date.now()-job.created,format:'mp4',width:720,height:1280,fps:24,warning:story.voiceWarning,
   bytes:fs.statSync(path.join(dir,'reel.mp4')).size}
 }catch(e){
  console.error('Render failed',job.job_id,e.code||e.name)
  result={...job,status:'failed',...problem(e),estimated_remaining_seconds:null}
  if(!job.input)result.retryable=false
 }finally{if(dir)fs.rmSync(dir,{recursive:true,force:true})}
 result.updated=Date.now()
 if(result.status==='done'||!result.retryable)delete result.input
 for(let attempt=0;;attempt++){
  try{await writeJob(result);break}catch(e){
   if(attempt===2)throw e
   await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)))
  }
 }
 console.log('Render',job.job_id,result.status)
 return snapshot(result)
}
async function prepare(body){
 let story,key,root_id,parent_id
 if(body.retry_job_id!==undefined){
  if(body.art||body.story)throw new InputError('Retry using only the job ID.')
  const prior=await readJob(body.retry_job_id)
  const current=snapshot(prior)
  if(current.status!=='failed'||!current.retryable||!prior.input)
   throw new InputError('Only interrupted or retryable failed renders can be retried.')
  story=prior.input
  parent_id=prior.job_id
  root_id=prior.root_id||parent_id
  key=['retry',parent_id]
 }else{
  story=plan(body.story,body.art)
  if(body.request_id!=null&&(typeof body.request_id!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(body.request_id)))
   throw new InputError('Invalid request_id. Use letters, digits, hyphens or underscores.')
  key=body.request_id?['request',body.request_id]:['story',story,body.art]
 }
 const fingerprint=digest([story,body.art])
 const job={job_id:jobId(key),fingerprint,root_id,parent_id,created:Date.now(),
  status:'rendering',stage:'audio',progress:5,frames_completed:0,total_frames:story.duration*24,
  current_scene:1,total_scenes:story.shots.length,duration:story.duration,mode:story.mode,
  scenes:story.shots.map(({start,duration,location,action,camera})=>({start,duration,location,action,camera}))}
 // Never persist arbitrary user artwork or expose the private storyboard in responses.
 if(!body.art)job.input=structuredClone(story)
 try{await writeJob(job,false)}catch(e){
  const existing=await readJson(jobPath(job.job_id))
  if(!existing)throw e
  if(existing.fingerprint!==fingerprint)throw new InputError('request_id already belongs to a different storyboard.')
  return {existing:snapshot(existing)}
 }
 return {job,story}
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST'||!process.env.WORKER_SECRET||req.headers.authorization!=='Bearer '+process.env.WORKER_SECRET)
  return res.status(401).json({error:'Worker authorization failed.',error_code:'UNAUTHORIZED',retryable:false})
 try{
  const body=req.body||{}
  if(body.job_id!==undefined)return res.status(200).json(await signed(snapshot(await readJob(body.job_id))))
  const {job,story,existing}=await prepare(body)
  if(existing)return res.status(existing.status==='rendering'?202:existing.status==='failed'&&!body.async&&!body.retry_job_id?422:200).json(await signed(existing))
  const task=run(job,story,body.art)
  if(body.async===true||body.retry_job_id!==undefined){
   waitUntil(task.catch(e=>console.error('Result persistence failed',job.job_id,e.name)))
   return res.status(202).json(snapshot(job))
  }
  const result=await task
  return res.status(result.status==='done'?200:422).json(await signed(result))
 }catch(e){
  const info=problem(e)
  if(!(e instanceof InputError))console.error('Movie request failed',e.code||e.name,info.error_code)
  return res.status(e instanceof InputError?400:503).json(info)
 }
}
