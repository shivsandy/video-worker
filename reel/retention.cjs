const {mutationTag}=require('./version.cjs')
const lifetime=3*60*60*1000
const uuid='[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}'
const managed=new RegExp('^(?:jobs/'+uuid+'[.]json|reels/'+uuid+'(?:-'+uuid+')?[.](?:mp4|srt)|speech/(?:v[0-9]+/[a-f0-9]{64}|'+uuid+'/(?:script|[0-9.]+))[.]json|frames/v[0-9]+/[a-f0-9]{64}[.]bin)$')
async function sweep(store,before,blob=require('@vercel/blob')){
 const rows=[],seen=new Set()
 let cursor
 do{
  const page=await blob.list({...store,cursor,limit:1000})
  for(const item of page.blobs){
   if(item.etag&&managed.test(item.pathname)&&new Date(item.uploadedAt).getTime()<=before)rows.push(item)
  }
  if(page.hasMore&&(!page.cursor||seen.has(page.cursor)))throw Error('Storage listing incomplete')
  cursor=page.hasMore?page.cursor:undefined
  if(cursor)seen.add(cursor)
 }while(cursor)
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
   // Abandoned workers cannot remain active past their lease. Missing
   // timestamps and queued jobs stay protected.
   const started=job.started??job.created
   const active=job.status==='rendering'&&(!Number.isSafeInteger(started)||started<=0||started>before)
   // The completion record can be a few seconds newer than its MP4.
   // Include the exact expired version even when the listing cutoff missed it.
   const pathname='jobs/'+id+'.json'
   if(job.job_id===id&&job.status==='done'&&Number.isFinite(job.expires_at)&&job.expires_at<=now&&
    record.blob?.etag&&!listed.has(pathname))rows.push({pathname,etag:mutationTag(record.blob.etag)})
   if(job.job_id!==id||job.status==='queued'||active||
    job.status==='done'&&(!Number.isFinite(job.expires_at)||job.expires_at>now))protectedIds.add(id)
  }))
 }
 let removed=0
 for(let i=0;i<rows.length;i+=6){
  await Promise.all(rows.slice(i,i+6).map(async row=>{
   if(protectedIds.has(owner(row)))return
   try{await blob.del(row.pathname,{...store,ifMatch:row.etag});removed++}
   catch(e){if(!['BlobPreconditionFailedError','BlobNotFoundError'].includes(e.name))throw e}
  }))
 }
 return removed
}
async function schedule(at,send=require('@vercel/queue').send){
 return send('reel-expiry',{at},{delaySeconds:Math.max(0,Math.ceil((at-Date.now())/1000)),retentionSeconds:86400})
}
module.exports={sweep,schedule,lifetime}
