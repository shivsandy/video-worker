const test=require('node:test'),assert=require('node:assert/strict')
const {finalize,retryTransient}=require('../reel/finalize.cjs')
const {sweep,lifetime}=require('../reel/retention.cjs')
const job={job_id:'11111111-1111-1111-1111-111111111111',asset_id:'generation',status:'done'}
const fail=async()=>{throw Error('ack lost')}
const wait=async()=>{}
test('lost final acknowledgement returns committed record without another write',async()=>{
 let writes=0,reads=0
 const output=await finalize(job,'a',{write:()=>{writes++;return fail()},read:async()=>{
  if(!reads++)throw Error('network')
  return {job:{...job,bytes:42},etag:'c'}
 },discard:assert.fail,wait})
 assert.equal(output.bytes,42);assert.equal(writes,1);assert.equal(reads,2)
})
test('progress race refreshes the conditional write version only on the same generation',async()=>{
 const tags=[]
 const out=await finalize(job,'a',{write:async(_,overwrite,tag)=>{
  assert.ok(overwrite);tags.push(tag);if(tag==='a')throw Error('conflict')
 },read:async()=>({job:{...job,status:'rendering'},etag:'b'}),discard:assert.fail,wait})
 assert.equal(out,job);assert.deepEqual(tags,['a','b'])
})
test('cancel, delete and replacement win over late completion',async()=>{
 for(const current of [null,{job:{...job,status:'cancelled'}},{job:{...job,asset_id:'replacement',status:'rendering'}}]){
  let discarded=0
  const result=await finalize(job,'a',{write:fail,read:async()=>current,discard:async()=>{discarded++},wait})
  assert.equal(discarded,1);assert.notEqual(result.status,'done')
 }
})
test('failed expiry scheduling is bounded and retries transient failures',async()=>{
 const delays=[]
 await assert.rejects(retryTransient(fail,async ms=>delays.push(ms)),/ack lost/)
 assert.deepEqual(delays,[250,500])
 let tries=0
 assert.equal(await retryTransient(async()=>++tries===1?fail():true,wait),true)
})
test('invalid pagination never deletes a partial inventory',async()=>{
 await assert.rejects(sweep({},0,{list:async()=>({blobs:[],cursor:'stuck',hasMore:true}),del:assert.fail}),/incomplete/)
})
test('abandoned workers expire after the recovery window, resumed workers remain protected',async()=>{
 const before=Date.now()-lifetime
 for(const [started,count] of [[before-1,1],[Date.now(),0]]){
  const row={pathname:'jobs/'+job.job_id+'.json',etag:'old',uploadedAt:new Date(before-1)}
  const removed=await sweep({},before,{list:async()=>({blobs:[row]}),get:async()=>({stream:JSON.stringify({...job,status:'rendering',started})}),del:async()=>{}})
  assert.equal(removed,count)
 }
})
test('slow final metadata does not miss the media expiry sweep',async()=>{
 const now=Date.now(),before=now-lifetime,mp4='reels/'+job.job_id+'.mp4'
 const deleted=[]
 await sweep({},before,{
  list:async()=>({blobs:[{pathname:mp4,uploadedAt:new Date(before-50),etag:'media'}]}),
  get:async()=>({blob:{etag:'final'},stream:JSON.stringify({...job,expires_at:now})}),
  del:async(path,o)=>deleted.push([path,o.ifMatch])
 })
 assert.deepEqual(deleted,[[mp4,'media'],['jobs/'+job.job_id+'.json','final']])
})
