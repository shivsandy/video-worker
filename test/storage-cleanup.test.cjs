const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module')
test('cleanup preview is read-only and removes only stale managed objects with matching ETags',async()=>{
 const now=Date.now(),day=86400000,old=new Date(now-4*day),recent=new Date(now-1000)
 const id='11111111-1111-1111-1111-111111111111',active='22222222-2222-2222-2222-222222222222',asset='33333333-3333-3333-3333-333333333333',orphan='44444444-4444-4444-4444-444444444444'
 const row=(pathname,uploadedAt,size=100)=>({pathname,uploadedAt,size,etag:'etag-'+pathname})
 const rows=[
  row('reels/'+id+'-'+asset+'.mp4',old),row('reels/'+active+'-'+asset+'.mp4',old),
  row('reels/'+orphan+'-'+asset+'.srt',old),row('reels/'+id+'.mp4',old),
  row('speech/v2/'+'a'.repeat(64)+'.json',old),row('speech/v2/'+'b'.repeat(64)+'.json',recent),
  row('jobs/'+id+'.json',old),row('unknown/old',old)
 ]
 const records=new Map([
  ['jobs/'+id+'.json',{job_id:id,asset_id:asset,status:'done',expires_at:now-day}],
  ['jobs/'+active+'.json',{job_id:active,asset_id:asset,status:'done',expires_at:now+day}]
 ])
 const deleted=[]
 const mock={list:async()=>({blobs:rows.slice(),hasMore:false}),del:async(path,options)=>{
  assert.equal(options.ifMatch,rows.find(r=>r.pathname===path).etag)
  deleted.push(path)
 },get:async()=>null}
 const load=Module._load;Module._load=function(n,...a){return n==='@vercel/blob'?mock:load.call(this,n,...a)}
 const {cleanup}=require('../reel/storage.cjs');Module._load=load
 const read=async path=>records.get(path)||null
 const preview=await cleanup({},read,false);assert.equal(preview.eligible_objects,3);assert.equal(preview.eligible_bytes,300);assert.equal(deleted.length,0)
 assert.ok(!JSON.stringify(preview).includes('reels/'))
 await assert.rejects(cleanup({},read,true,'wrong'),/Preview again/)
 assert.equal(deleted.length,0)
 const done=await cleanup({},read,true,preview.cleanup_token)
 assert.equal(done.deleted,3);assert.equal(done.deleted_bytes,300)
 assert.deepEqual(deleted.sort(),[rows[0].pathname,rows[2].pathname,rows[4].pathname].sort())
 // Changed ETag invalidates the previous cleanup approval.
 rows[0].etag='changed'
 await assert.rejects(cleanup({},read,true,preview.cleanup_token),/Preview again/)
})
test('three hour cutoff, conditional removal and scheduling',async()=>{
 const {lifetime,schedule,sweep}=require('../reel/retention.cjs')
 assert.equal(lifetime,10800000)
 const now=Date.now(),id='11111111-1111-1111-1111-111111111111',key='f'.repeat(64)
 const paths=['jobs/'+id+'.json','reels/'+id+'-'+id+'.mp4','reels/'+id+'.srt','frames/v3/'+key+'.bin','speech/v2/'+key+'.json']
 const rows=[...paths,'foreign/x','leases/render-0.json'].map(pathname=>({pathname,uploadedAt:new Date(now-lifetime),etag:'old'}))
 rows.push({...rows[0],uploadedAt:new Date(now-lifetime+1),etag:'new'})
 const removed=[]
 await sweep({},now-lifetime,{get:async()=>null,list:async()=>({blobs:rows}),del:async(path,o)=>{assert.equal(o.ifMatch,'old');removed.push(path)}})
 assert.deepEqual(removed,paths)
 await schedule(Date.now()+lifetime,async(topic,payload,options)=>{assert.equal(topic,'reel-expiry');assert.equal(options.delaySeconds,10800)})
})
test('expiry protects active jobs and media until completion plus three hours',async()=>{
 const {lifetime,sweep}=require('../reel/retention.cjs')
 const id='11111111-1111-1111-1111-111111111111',now=Date.now()
 const rows=['jobs/'+id+'.json','reels/'+id+'.mp4','reels/'+id+'.srt'].map(pathname=>({pathname,etag:'a',uploadedAt:new Date(now-lifetime-5000)}))
 for(const [status,expires_at,count] of [['queued',0,0],['rendering',0,0],['done',now+5,0],['done',now,3]]){
  const result=await sweep({},now-lifetime,{list:async()=>({blobs:rows}),get:async()=>({stream:JSON.stringify({job_id:id,status,expires_at})}),del:async()=>{}})
  assert.equal(result,count)
 }
})
