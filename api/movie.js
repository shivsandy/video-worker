const {mutationTag}=require('../reel/version.cjs')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {digest,jobId,validateId,snapshot,progress,problem}=require('../reel/jobs.cjs')
const {put,get,del,issueSignedToken,presignUrl}=require('@vercel/blob')
const {waitUntil}=require('@vercel/functions')
const {render}=require('../reel/encode.cjs')
const {plan,places,InputError}=require('../reel/plan.cjs')

const queue=require('../reel/dispatch.cjs')
const {finalize,retryTransient}=require('../reel/finalize.cjs')
const {lifetime,schedule}=require('../reel/retention.cjs')
const {profile}=require('../reel/profiles.cjs')
const {usage,history,remove,cleanup,mediaPath,jobPath}=require('../reel/storage.cjs')
const {randomUUID,timingSafeEqual,createHash}=require('node:crypto')
const {acquire,release,maxExport,estimatedBytes,slots,BusyError}=require('../reel/admission.cjs')
const hash=value=>createHash('sha256').update(typeof value==='string'?value:'').digest()
const authorized=value=>!!process.env.WORKER_SECRET&&timingSafeEqual(hash(value),hash('Bearer '+process.env.WORKER_SECRET))
function store(){
 // On Vercel the SDK obtains OIDC from the active request context.
 const storeId=process.env.REELS_STORE_ID
 if(!storeId)throw Error('Private storage not configured')
 return {storeId,access:'private'}
}
const upload=(pathname,body,contentType)=>put(pathname,body,{
 ...store(),contentType,ttlDays:1,cacheControlMaxAge:60,addRandomSuffix:false,allowOverwrite:false
})
const writeJob=(job,allowOverwrite=true,ifMatch)=>put(jobPath(job.job_id),JSON.stringify(job),{
 ...store(),contentType:'application/json',ttlDays:1,addRandomSuffix:false,allowOverwrite,ifMatch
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
 return async(key,load,legacy)=>{
  const file='speech/v2/'+key+'.json'
  try{
   const cached=await readJson(file)||(job.root_id&&legacy!==undefined&&await readJson('speech/'+job.root_id+'/'+legacy+'.json'))
   if(cached)return cached
  }catch{console.warn('Speech checkpoint unavailable',job.job_id)}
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
 const now=Date.now()
 if(job.expires_at&&now>=job.expires_at)return snapshot(job,now)
 const validUntil=Math.min(now+lifetime,job.expires_at||Infinity)
 async function link(ext){
  const pathname=mediaPath(job)+'.'+ext
  const grant=await issueSignedToken({...store(),pathname,operations:['get'],validUntil})
  return (await presignUrl(grant,{access:'private',operation:'get',pathname,validUntil})).presignedUrl
 }
 const [video_url,captions_url]=await Promise.all([link('mp4'),link('srt')])
 return {...job,video_url,download_url:video_url+'&download=1',captions_url:captions_url+'&download=1',links_expire:new Date(validUntil).toISOString()}
}
async function version(id,optional=false){
 validateId(id)
 const row=await get(jobPath(id),{...store(),useCache:false})
 if(!row&&optional)return null
 if(!row?.blob?.etag)throw new InputError('Job not available.')
 return {job:await new Response(row.stream).json(),etag:mutationTag(row.blob.etag)}
}
async function cancel(body){
 if(body.confirm!==true)throw new InputError('Confirm cancellation.')
 for(let i=0;i<3;i++){
  const {job,etag}=await version(body.job_id)
  if(job.created!==body.created)throw new InputError('Job creation time changed.')
  if(job.status==='cancelled')return snapshot(job)
  if(!['rendering','queued'].includes(snapshot(job).status))throw new InputError('Only active or queued jobs can be cancelled.')
  const stopped={...snapshot(job),fingerprint:job.fingerprint,status:'cancelled',stage:'cancelled',updated:Date.now(),retryable:false,estimated_remaining_seconds:null}
  try{await writeJob(stopped,true,etag);return snapshot(stopped)}catch(e){if(i===2)throw e}
 }
}
async function capacity(story){
 const space=await usage(store())
 if(!Number.isSafeInteger(space.used_bytes)||space.used_bytes<0||!Number.isSafeInteger(space.budget_bytes))throw Error('Storage counters unavailable')
 const reserve=story.cache_scenes?8000000:0
 if(space.state==='paused'||space.used_bytes+estimatedBytes(profile(story.quality).kbps,story.duration)+reserve+(slots-1)*(maxExport+8000000)>space.budget_bytes*.95)
  throw new InputError('Storage budget reached. Download and delete older reels or try preview.')
 return space
}
function diagnostic(e){
 // Only stack locations, never Blob URLs, job inputs or request headers.
 return String(e.stack||'').split('\n').filter(l=>/^ +at /.test(l)).slice(0,5).map(l=>l.split('?')[0].slice(0,125))
}
async function resume(id){
 const {job,etag}=await version(id)
 if(snapshot(job).status!=='queued')return {existing:snapshot(job)}
 if(job.queue_mode==='automatic'&&await queue.older(job,store(),version))return {existing:snapshot(job)}
 let lease
 try{
  lease=await acquire(store())
  await capacity(job.input)
  Object.assign(job,{status:'rendering',stage:'audio',progress:5,started:Date.now(),attempts:1})
  const saved=await writeJob(job,true,etag)
  return {job,story:structuredClone(job.input),lease,etag:saved.etag}
 }catch(e){
  await release(store(),lease)
  const current=await readJob(id)
  if(e instanceof BusyError||current.status!=='queued')return {existing:snapshot(current)}
  throw e
 }
}
async function run(job,story,art,etag){
 let dir,result,uploaded
 try{
  require('../reel/kit.cjs').restore(story)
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
  const timings={}
  const start=Date.now()
  async function update(fields){
   Object.assign(job,fields,{updated:Date.now()})
   try{etag=(await writeJob(job,true,etag)).etag}catch(e){
    const current=await retryTransient(()=>version(job.job_id))
    if(current.job.status!=='rendering'||current.job.asset_id!==job.asset_id)throw e
    etag=current.etag
   }
  }
  await render(story,dir,async frames=>{
   if(!started){started=Date.now();timings.audio_ms=started-start}
   const fields=progress(job,frames,started)
   if(frames===job.total_frames)Object.assign(fields,{stage:'encoding',estimated_remaining_seconds:null})
   await update(fields)
  },job.input?speechCache(job):undefined,story.cache_scenes?require('../reel/cache.cjs').cache(store(),timings):null,update)
  if(job.frames_completed!==job.total_frames||!fs.statSync(path.join(dir,'reel.mp4')).size)
   throw Error('Incomplete video export')
  const encoded=Date.now()
  timings.video_ms=encoded-started
  await update({stage:'uploading',progress:95})
  const prefix=mediaPath(job)
  await upload(prefix+'.mp4',fs.createReadStream(path.join(dir,'reel.mp4')),'video/mp4')
  uploaded=prefix+'.mp4'
  await upload(prefix+'.srt',fs.readFileSync(path.join(dir,'captions.srt')),'application/x-subrip')
  timings.upload_ms=Date.now()-encoded
  const expires_at=Date.now()+lifetime
  // Allow the final metadata write to finish before sweeping by upload time.
  if(process.env.VERCEL==='1')await retryTransient(()=>schedule(expires_at+2000))
  result={...job,status:'done',stage:'done',progress:100,render_ms:Date.now()-(job.started||job.created),queue_ms:(job.started||job.created)-job.created,format:'mp4',expires_at,timings,verification:story.verification,audio:story.audioReport,warning:story.voiceWarning,
   bytes:fs.statSync(path.join(dir,'reel.mp4')).size}
 }catch(e){
  if(uploaded)try{await del([uploaded,uploaded.replace(/\.mp4$/,'.srt')],store())}catch{console.warn('Partial upload expires automatically',job.job_id)}
  console.error('Render failed',job.job_id,e.code||e.name)
  if(process.env.VERCEL==='1')await retryTransient(()=>schedule(Date.now()+lifetime)).catch(()=>console.warn('Expiry queue unavailable'))
  result={...job,status:'failed',...problem(e),estimated_remaining_seconds:null}
  if(!job.input)result.retryable=false
 }finally{if(dir)fs.rmSync(dir,{recursive:true,force:true})}
 result.updated=Date.now()
 if(result.status==='done'||!result.retryable)delete result.input
 const persisted=await finalize(result,etag,{
  write:writeJob,
  read:()=>version(job.job_id,true),
  discard:async()=>{
   if(uploaded)await del([uploaded,uploaded.replace(/\.mp4$/,'.srt')],store())
  }
 })
 console.log('Render',job.job_id,persisted.status)
 return snapshot(persisted)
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
  if(body.story&&!require('../reel/creative.cjs').renderer(body.story).ready)throw new InputError('Only 2d export is available. Plan with plan_pixel_story or explicitly choose renderer 2d for an adaptation.')
  story=plan(body.story,body.art)
  require('../reel/kit.cjs').attach(story,body.story)
  const quality=body.story.quality??'standard'
  profile(quality)
  if(body.story.cache_scenes===true&&story.mode==='procedural'&&!body.art)story.cache_scenes=true
  if(quality!=='standard')story.quality=quality
  if(body.request_id!=null&&(typeof body.request_id!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(body.request_id)))
   throw new InputError('Invalid request_id. Use letters, digits, hyphens or underscores.')
  key=body.request_id?['request',body.request_id]:['story',story,body.art]
 }
 const fingerprint=digest([story,body.art])
 const quality=story.quality||'standard'
 const {width,height,fps,kbps}=profile(quality)
 const id=jobId(key)
 function reuse(existing){
  if(existing.fingerprint!==fingerprint)throw new InputError('request_id already belongs to a different storyboard.')
  return {existing:snapshot(existing)}
 }
 const previous=await readJson(jobPath(id))
 if(previous)return reuse(previous)
 let lease
 const automatic=process.env.VERCEL==='1'&&!body.art&&(body.async===true||!!parent_id)
 try{if(!automatic)lease=await acquire(store())}catch(e){
  const existing=await readJson(jobPath(id))
  if(existing)return reuse(existing)
  if(!(e instanceof BusyError)||body.art||!(body.async===true||parent_id))throw e
 }
 try{
 const afterClaim=await readJson(jobPath(id))
 if(afterClaim){await release(store(),lease);return reuse(afterClaim)}
 const space=await capacity(story)
 const job={job_id:id,asset_id:randomUUID(),fingerprint,root_id,parent_id,created:Date.now(),
  quality,width,height,fps,storage_state:space.state,
  status:'rendering',stage:'audio',progress:5,frames_completed:0,total_frames:story.duration*fps,
  current_scene:1,total_scenes:story.shots.length,duration:story.duration,mode:story.mode,
  scenes:story.shots.map(({start,duration,location,action,camera})=>({start,duration,location,action,camera}))}
 // Never persist arbitrary user artwork or expose the private storyboard in responses.
 if(!body.art)job.input=require('../reel/kit.cjs').pack(story)
 if(!lease)Object.assign(job,{status:'queued',stage:'queued',progress:0})
 if(automatic)Object.assign(job,{queue_mode:'automatic',delivery_id:job.asset_id,queue_until:job.created+queue.queueMs,attempts:0})
 // Publish before exposing a queued record. Losing the storage acknowledgement
 // must never strand an accepted job without a wake-up.
 if(automatic){
  try{await retryTransient(()=>queue.publish(job))}
  catch{
   job.queue_mode='manual'
   delete job.queue_until
   delete job.delivery_id
   console.warn('Queue unavailable, using manual fallback',id)
  }
 }
 let saved
 try{saved=await writeJob(job,false)}catch(e){
  const existing=await readJson(jobPath(job.job_id))
  if(!existing)throw e
  await release(store(),lease)
  return reuse(existing)
 }
 if(job.queue_mode==='manual')return resume(id)
 // Start immediately on spare capacity. The durable message covers a busy
 // slot or interrupted request. Both paths use the same conditional claim.
 if(automatic){
  const wake={id,generation:job.delivery_id}
  waitUntil(module.exports.dispatch(wake,1).catch(e=>{
   if(!(e instanceof queue.Pending))console.warn('Immediate dispatch deferred',id,e.name,diagnostic(e))
  }))
 }
 return lease?{job,story,lease,etag:saved.etag}:{existing:snapshot(job)}
 }catch(e){try{await release(store(),lease)}catch{console.warn('Render lease will expire')}throw e}
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST'||!authorized(req.headers?.authorization))
  return res.status(401).json({error:'Worker authorization failed.',error_code:'UNAUTHORIZED',retryable:false})
 try{
  const body=req.body
  if(!body||typeof body!=='object'||Array.isArray(body))throw new InputError('Send a JSON object.')
  const kinds=[body.operation,body.job_id!==undefined&&!['delete','cancel','resume'].includes(body.operation)?body.job_id:undefined,body.retry_job_id,body.story].filter(v=>v!==undefined)
  if(kinds.length!==1)throw new InputError('Choose exactly one render, lookup, retry or storage operation.')
  if(['plan_pixel_story','validate_storyboard','estimate_render_cost','list_pixel_assets','preview_scene'].includes(body.operation))return res.status(200).json(require('../reel/story.cjs').inspect(body.operation,body.input))
  if(body.operation==='usage')return res.status(200).json(await usage(store()))
  if(body.operation==='cleanup_preview')return res.status(200).json(await cleanup(store(),readJson,false))
  if(body.operation==='cleanup'){if(body.confirm!==true)throw new InputError('Confirm cleanup after preview.');return res.status(200).json(await cleanup(store(),readJson,true,body.cleanup_token))}
  if(body.operation==='list')return res.status(200).json(await history(store(),readJson,body.offset??0))
  if(body.operation==='delete')return res.status(200).json(await remove(store(),body.job_id,body.created,body.confirm))
  if(body.operation==='cancel')return res.status(200).json(await cancel(body))
  if(body.operation!==undefined&&body.operation!=='resume')throw new InputError('Unknown operation.')
  if(body.job_id!==undefined&&!body.operation)return res.status(200).json(await signed(snapshot(await readJob(body.job_id))))
  const {job,story,existing,lease,etag}=body.operation==='resume'?await resume(body.job_id):await prepare(body)
  if(existing){
   const failedSync=['failed','expired'].includes(existing.status)&&!body.async&&!body.retry_job_id
   return res.status(existing.status==='rendering'?202:failedSync?422:200).json(await signed(existing))
  }
  const task=run(job,story,body.operation?undefined:body.art,etag).finally(async()=>{try{await release(store(),lease)}catch{console.warn('Render lease will expire',job.job_id)}})
  if(body.operation==='resume'||body.async===true||body.retry_job_id!==undefined){
   waitUntil(task.catch(e=>console.error('Result persistence failed',job.job_id,e.name)))
   return res.status(202).json(snapshot(job))
  }
  const result=await task
  return res.status(result.status==='done'?200:422).json(await signed(result))
 }catch(e){
  const info=problem(e)
  if(!(e instanceof InputError))console.error('Movie request failed',e.code||e.name,info.error_code,diagnostic(e))
  return res.status(e instanceof InputError?400:503).json(info)
 }
}


module.exports.dispatch=(message,deliveryCount)=>queue.deliver(message,{
 deliveryCount,
 read:version,write:writeJob,capacity,run,
 older:job=>queue.older(job,store(),version),
 acquire:()=>acquire(store()),release:lease=>release(store(),lease),
 expire:()=>schedule(Date.now()+lifetime+2000)
})
