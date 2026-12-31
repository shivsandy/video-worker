const {mutationTag}=require('./version.cjs')
const {list,del,get}=require('@vercel/blob')
const {snapshot,validateId,digest}=require('./jobs.cjs')
const {InputError}=require('./plan.cjs')
const jobPath=id=>'jobs/'+id+'.json'
const mediaPath=job=>'reels/'+job.job_id+(job.asset_id?'-'+job.asset_id:'')
const budget=1000000000
async function inventory(store,prefix){
 const rows=[]
 let cursor
 do{
  const page=await list({...store,prefix,cursor,limit:1000})
  rows.push(...page.blobs)
  const next=page.hasMore?page.cursor:undefined
  if(page.hasMore&&(!next||next===cursor))throw Error('Storage listing incomplete')
  cursor=next
 }while(cursor)
 return rows
}
async function usage(store){
 const rows=await inventory(store)
 const bytes={media:0,speech:0,jobs:0,other:0}
 for(const row of rows){
  const group=row.pathname.split('/')[0]
  bytes[group==='reels'?'media':group==='speech'?'speech':group==='jobs'?'jobs':'other']+=row.size
 }
 const used=Object.values(bytes).reduce((sum,x)=>sum+x,0)
 return {used_bytes:used,budget_bytes:budget,bytes,objects:rows.length,
  percent:Math.round(used/budget*1000)/10,
  state:used>=budget*.95?'paused':used>=budget*.85?'cleanup':used>=budget*.6?'warning':'ok'}
}
async function history(store,read,offset=0){
 if(!Number.isSafeInteger(offset)||offset<0)throw new InputError('Invalid history offset.')
 const rows=(await inventory(store,'jobs/')).filter(r=>/^jobs\/[a-f0-9-]{36}\.json$/.test(r.pathname))
 rows.sort((a,b)=>b.uploadedAt-a.uploadedAt||a.pathname.localeCompare(b.pathname))
 const jobs=[]
 // Bound private Blob reads. Never return story text or signed URLs.
 const page=rows.slice(offset,offset+10)
 for(let i=0;i<page.length;i+=5){
  const batch=await Promise.all(page.slice(i,i+5).map(row=>read(row.pathname)))
  for(const record of batch){
   if(!record)continue
   const {job_id,created,status,duration,quality,bytes,expires_at,render_ms,timings,queue_ms}=snapshot(record)
   jobs.push({job_id,created,status,duration,quality:quality||'standard',bytes,expires_at,render_ms,timings,queue_ms})
  }
 }
 return {jobs,next_offset:rows.length>offset+10?offset+10:null}
}
async function remove(store,id,created,confirm){
 validateId(id)
 if(confirm!==true||!Number.isSafeInteger(created))throw new InputError('Confirm deletion with the job creation timestamp.')
 const record=await get(jobPath(id),{...store,useCache:false})
 if(!record)throw new InputError('Job already removed or expired.')
 const job=await new Response(record.stream).json()
 if(job.job_id!==id||job.created!==created||!record.blob?.etag)throw new InputError('Job changed. Refresh history before deleting.')
 if(['rendering','queued'].includes(snapshot(job).status))throw new InputError('Cannot delete an active render.')
 const prefix=mediaPath(job)
 // Media paths include a per-attempt nonce. Never delete shared voice cache or other jobs.
 await del([prefix+'.mp4',prefix+'.srt'],store)
 await del(jobPath(id),{...store,ifMatch:mutationTag(record.blob.etag)})
 return {job_id:id,status:'deleted'}
}
// Cleanup is deliberately restricted to stale managed objects, not job history or arbitrary files.
const day=86400000
const uuid='[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}'
const mediaPattern=new RegExp('^reels/('+uuid+')-('+uuid+')\\.(mp4|srt)$')
async function eligible(row,read,now){
 const age=now-new Date(row.uploadedAt).getTime()
 if(!Number.isFinite(age)||!row.etag||!Number.isSafeInteger(row.size)||row.size<0)return false
 if(/^speech\/v2\/[a-f0-9]{64}\.json$/.test(row.pathname))return age>=2*day
 const m=mediaPattern.exec(row.pathname)
 if(!m||age<3*day)return false
 const job=await read(jobPath(m[1]))
 // Missing job: old nonce-specific media can no longer be accessed. Never touch legacy media.
 if(!job)return true
 return job.job_id===m[1]&&job.asset_id===m[2]&&snapshot(job,now).status==='expired'
}
async function cleanupPlan(store,read,now=Date.now()){
 const rows=await inventory(store)
 const selected=[]
 for(const row of rows.sort((a,b)=>a.pathname.localeCompare(b.pathname))){
  if(selected.length===50)break
  if(await eligible(row,read,now))selected.push({pathname:row.pathname,etag:row.etag,size:row.size,uploadedAt:row.uploadedAt})
 }
 const token=digest(selected.map(({pathname,etag,size})=>[pathname,etag,size]))
 return {selected,cleanup_token:token,eligible_objects:selected.length,eligible_bytes:selected.reduce((n,r)=>n+r.size,0),batch_limit:50}
}
async function cleanup(store,read,confirm,token){
 const plan=await cleanupPlan(store,read)
 const {selected,...summary}=plan
 if(confirm!==true)return {...summary,status:'preview'}
 if(typeof token!=='string'||token!==plan.cleanup_token)throw new InputError('Cleanup candidates changed. Preview again before confirming.')
 let deleted=0,deleted_bytes=0,skipped=0
 for(const row of selected){
  // Refresh the job immediately before conditional deletion; never delete a changed blob.
  if(!await eligible(row,read,Date.now())){skipped++;continue}
  try{await del(row.pathname,{...store,ifMatch:row.etag});deleted++;deleted_bytes+=row.size}
  catch{skipped++}
 }
 return {status:skipped?'partial':'done',deleted,deleted_bytes,skipped}
}
module.exports={usage,history,remove,cleanup,mediaPath,jobPath}
