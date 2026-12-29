const {list,del,get}=require('@vercel/blob')
const {snapshot,validateId}=require('./jobs.cjs')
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
  cursor=page.hasMore?page.cursor:undefined
  if(page.hasMore&&!cursor)throw Error('Storage listing incomplete')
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
   const {job_id,created,status,duration,quality,bytes,expires_at,render_ms}=snapshot(record)
   jobs.push({job_id,created,status,duration,quality:quality||'standard',bytes,expires_at,render_ms})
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
 if(snapshot(job).status==='rendering')throw new InputError('Cannot delete an active render.')
 const prefix=mediaPath(job)
 // Media paths include a per-attempt nonce. Never delete shared voice cache or other jobs.
 await del([prefix+'.mp4',prefix+'.srt'],store)
 await del(jobPath(id),{...store,ifMatch:record.blob.etag})
 return {job_id:id,status:'deleted'}
}
module.exports={usage,history,remove,mediaPath,jobPath}
