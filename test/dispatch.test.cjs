const test=require('node:test'),assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {deliver,publish,retry,Pending,older,queueMs}=require('../reel/dispatch.cjs')
const {snapshot}=require('../reel/jobs.cjs')
const {BusyError,leaseMs}=require('../reel/admission.cjs')
function setup(){
 const id=randomUUID(),generation=randomUUID(),message={id,generation}
 const ctx={now:100,claims:0,runs:0,releases:0,expiry:0,tag:1,job:{job_id:id,created:100,asset_id:generation,delivery_id:generation,queue_mode:'automatic',queue_until:100+queueMs,status:'queued',input:{prompt:'private'}}}
 const ops={now:()=>ctx.now,read:async()=>({job:structuredClone(ctx.job),etag:ctx.tag}),
  write:async(job,overwrite,etag)=>{
   if(!overwrite||etag!==ctx.tag)throw Error('conflict')
   ctx.job=job;return {etag:++ctx.tag}
  },
  acquire:async()=>++ctx.claims,capacity:async()=>{},release:async()=>ctx.releases++,
  older:async()=>false,expire:async()=>ctx.expiry++,
  run:async(job,story)=>{ctx.runs++;assert.equal(story.prompt,'private');ctx.job={...job,status:'done'}}
 }
 return {ctx,ops,message}
}
test('publish contains only opaque IDs and a stable idempotency key',async()=>{
 const {ctx,message}=setup()
 await publish(ctx.job,async(topic,body,opts)=>{
  assert.equal(topic,'reel-render');assert.deepEqual(body,message)
  assert.equal(opts.idempotencyKey,'render-'+message.generation)
 })
 assert.equal(snapshot(ctx.job,100).delivery_id,undefined)
 assert.equal(snapshot(ctx.job,100).input,undefined)
})
test('concurrent deliveries and redelivery after completion render once',async()=>{
 const {ctx,ops,message}=setup()
 const results=await Promise.allSettled([deliver(message,ops),deliver(message,ops)])
 assert.equal(results.filter(r=>r.status==='rejected').length,1)
 await deliver(message,ops)
 assert.equal(ctx.runs,1);assert.equal(ctx.claims,ctx.releases)
})
test('cancelled, manual, deleted or replaced jobs ignore old wakeups',async()=>{
 for(const update of [{status:'cancelled'},{queue_mode:'manual'},{delivery_id:randomUUID()},null]){
  const {ctx,ops,message}=setup()
  if(update)Object.assign(ctx.job,update);else ops.read=async()=>null
  await deliver(message,ops);assert.equal(ctx.claims,0)
 }
})
test('busy work defers, releases on capacity failure and honors queue deadline',async()=>{
 const {ctx,ops,message}=setup()
 await assert.rejects(deliver(message,{...ops,acquire:async()=>{throw new BusyError()}}),Pending)
 await assert.rejects(deliver(message,{...ops,capacity:async()=>{throw Error('storage')}}),/storage/)
 assert.equal(ctx.releases,1)
 ctx.now=ctx.job.queue_until
 await deliver(message,ops)
 assert.equal(ctx.job.error_code,'QUEUE_TIMEOUT');assert.equal(ctx.expiry,1);assert.equal(ctx.runs,0)
 assert.deepEqual(retry(new Pending(),{deliveryCount:30}),{afterSeconds:45})
})
test('a crashed worker gets one new asset after lease expiry, never a parallel render',async()=>{
 const {ctx,ops,message}=setup()
 Object.assign(ctx.job,{status:'rendering',started:100,attempts:1})
 ctx.now+=leaseMs-1
 assert.equal(snapshot(ctx.job,ctx.now).stage,'recovering')
 await assert.rejects(deliver(message,ops),Pending)
 ctx.now++
 await deliver(message,ops)
 assert.equal(ctx.runs,1);assert.equal(ctx.job.attempts,2)
 assert.notEqual(ctx.job.asset_id,message.generation)
 ctx.job.status='rendering';ctx.now+=leaseMs
 await deliver(message,ops)
 assert.equal(ctx.job.error_code,'RENDER_TIMEOUT');assert.equal(ctx.runs,1)
})
test('older pending jobs take priority across pages, finished jobs do not block',async()=>{
 const {ctx,ops,message}=setup(),id=randomUUID()
 const blob={list:async({cursor})=>cursor?{blobs:[{pathname:'jobs/'+id+'.json',uploadedAt:new Date()}]}:{blobs:[],cursor:'more',hasMore:true}}
 let status='queued'
 ops.older=job=>older(job,{},async()=>({job:{...ctx.job,job_id:id,status,created:10}}),blob,100)
 await assert.rejects(deliver(message,ops),Pending)
 status='done'
 await deliver(message,ops)
 assert.equal(ctx.runs,1)
})
test('a delivery arriving before the private record retries briefly',async()=>{
 const {ops,message}=setup()
 ops.read=async()=>null
 await assert.rejects(deliver(message,{...ops,deliveryCount:1}),Pending)
 await deliver(message,{...ops,deliveryCount:4})
})
