const {mutationTag}=require('./version.cjs')
const lifetime=45*60*1000
const {inventory,cachePattern,ownedPattern}=require('./inventory.cjs')
async function sweep(store,before,blob=require('./private-read.cjs')){
 const rows=[]
 for await(const item of inventory(store,blob.list)){
  if(item.etag&&(ownedPattern.test(item.pathname)||cachePattern.test(item.pathname))&&
   new Date(item.uploadedAt).getTime()<=before)rows.push(item)
 }
 // Resolve each candidate job once, before deleting anything in its group.
 // An upload can predate completion. A new owner can also have reused the ID.
 const now=before+lifetime,protectedIds=new Set()
 const owner=row=>/^(?:jobs|reels|speech)\/([a-f0-9-]{36})/.exec(row.pathname)?.[1]
 const listed=new Set(rows.map(row=>row.pathname))
 const ids=[...new Set(rows.map(owner).filter(Boolean))]
 for(let i=0;i<ids.length;i+=4){
  await Promise.all(ids.slice(i,i+4).map(async id=>{
   const record=await blob.get('jobs/'+id+'.json',{...store,useCache:false})
   if(!record)return
   const job=await new Response(record.stream).json()
   // Only retire an abandoned automatic queue after its admission
   // deadline plus a full retention window. Manual jobs stay resumable.
   const waiting=job.status==='queued'&&!(job.queue_mode==='automatic'&&
    Number.isSafeInteger(job.queue_until)&&job.queue_until>0&&job.queue_until<=before)
   const started=job.started??job.created
   const active=job.status==='rendering'&&(!Number.isSafeInteger(started)||started<=0||started>before)
   // The completion record can be a few seconds newer than its MP4.
   // Include the exact expired version even when the listing cutoff missed it.
   const pathname='jobs/'+id+'.json'
   if(job.job_id===id&&job.status==='done'&&Number.isFinite(job.expires_at)&&job.expires_at<=now&&
    record.blob?.etag&&!listed.has(pathname))rows.push({pathname,etag:mutationTag(record.blob.etag)})
   if(job.job_id!==id||waiting||active||
    job.status==='done'&&(!Number.isFinite(job.expires_at)||job.expires_at>now))protectedIds.add(id)
  }))
 }
 let removed=0
 for(let i=0;i<rows.length;i+=6){
  await Promise.all(rows.slice(i,i+6).map(async row=>{
   if(protectedIds.has(owner(row)))return
   try{await blob.del(row.pathname,{...store,ifMatch:mutationTag(row.etag)});removed++}
   catch(e){if(!['BlobPreconditionFailedError','BlobNotFoundError'].includes(e.name))throw e}
  }))
 }
 return removed
}
async function schedule(at,send=require('@vercel/queue').send){
 return send('reel-expiry',{at},{delaySeconds:Math.max(0,Math.ceil((at-Date.now())/1000)),retentionSeconds:86400})
}
module.exports={sweep,schedule,lifetime}
