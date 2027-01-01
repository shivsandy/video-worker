// Jobs are durable private records. Messages contain no prompts, media or tokens.
const {randomUUID}=require('node:crypto')
const {validateId}=require('./jobs.cjs')
const {leaseMs,BusyError}=require('./admission.cjs')
const topic='reel-render'
const queueMs=20*60*1000
class Pending extends Error{}
function publish(job,send=require('@vercel/queue').send){
 const payload={id:job.job_id,generation:job.delivery_id}
 return send(topic,payload,{idempotencyKey:'render-'+job.delivery_id,delaySeconds:2,retentionSeconds:3600})
}
function retry(error,meta){
 if(error instanceof Pending)return {afterSeconds:Math.min(45,5*2**Math.min(4,meta.deliveryCount-1))}
 return {afterSeconds:30}
}
function active(job,now){
 return job.status==='queued'&&job.queue_mode==='automatic'&&job.queue_until>now
}
// Only inspect jobs in the finite admission window. No permanent worker or cron.
async function older(job,store,read,blob=require('@vercel/blob'),now=Date.now()){
 const seen=new Set()
 let cursor
 do{
  const page=await blob.list({...store,prefix:'jobs/',cursor,limit:1000})
  for(const row of page.blobs){
   const id=row.pathname.slice(5,-5)
   if(id===job.job_id||!/^jobs\/[a-f0-9-]{36}\.json$/.test(row.pathname)||new Date(row.uploadedAt).getTime()<now-queueMs)continue
   // A stale or inaccessible unrelated row must not stall the whole queue.
   const prior=await read(id,true).catch(()=>null)
   if(!prior||!active(prior.job,now))continue
   const p=prior.job
   if(p.created<job.created||p.created===job.created&&p.job_id<job.job_id)return true
  }
  if(page.hasMore&&(!page.cursor||seen.has(page.cursor)))throw Error('Incomplete queue listing')
  cursor=page.hasMore?page.cursor:undefined
  if(cursor)seen.add(cursor)
 }while(cursor)
 return false
}
async function deliver(message,ops){
 const {id,generation}=message||{}
 try{validateId(id);validateId(generation)}catch{return}
 const row=await ops.read(id,true)
 // A delivery can beat the initial conditional write. Retry a missing
 // record briefly, then acknowledge an orphan or an already deleted job.
 if(!row){
  if(ops.deliveryCount<=3)throw new Pending('Awaiting job record')
  return
 }
 if(row.job.delivery_id!==generation||row.job.job_id!==id)return
 const {job,etag}=row
 if(!['queued','rendering'].includes(job.status)||job.queue_mode!=='automatic')return
 const now=ops.now?.()??Date.now()
 const recovering=job.status==='rendering'
 if(recovering&&now-job.started<leaseMs)throw new Pending('Original worker may still be active')
 if((!recovering&&now>=job.queue_until)||(recovering&&(job.attempts>=2||now-job.started>=2*leaseMs))){
  const reason=recovering?'RENDER_TIMEOUT':'QUEUE_TIMEOUT'
  await ops.write({...job,status:'failed',stage:'failed',updated:now,error_code:reason,
   error:'Background processing timed out. Retry this job explicitly.',retryable:!!job.input},true,etag)
  await ops.expire()
  return
 }
 if(!recovering&&await ops.older(job))throw new Pending('Earlier submission waiting')
 let lease
 try{
  lease=await ops.acquire()
  await ops.capacity(job.input)
  const next={...job,status:'rendering',stage:'audio',progress:5,audio_lines_completed:0,audio_lines_total:null,frames_completed:0,current_scene:1,
   started:ops.now?.()??Date.now(),attempts:(job.attempts||0)+1,estimated_remaining_seconds:null}
  if(recovering)next.asset_id=randomUUID()
  // Compare-and-swap fences duplicate deliveries, cancellations and manual resumes.
  const saved=await ops.write(next,true,etag)
  await ops.run(next,structuredClone(next.input),undefined,saved.etag)
 }catch(e){
  if(e instanceof BusyError)throw new Pending('No render slot')
  throw e
 }finally{
  if(lease)await ops.release(lease)
 }
}
module.exports={deliver,publish,retry,older,queueMs,Pending,topic}
