const test=require('node:test')
const assert=require('node:assert/strict')
const {snapshot,progress,jobId,problem}=require('../reel/jobs.cjs')
const fs=require('node:fs')

test('old records, timeouts and actual frame progress',()=>{
 const record={status:'rendering',input:{private:true},created:1,total_frames:360,scenes:[{start:0,duration:5},{start:5,duration:10}]}
 assert.equal(snapshot(record,310002).retryable,true)
 assert.equal(snapshot({...record,input:null},310002).retryable,false)
 assert.equal(snapshot(record,100).input,undefined)
 assert.equal(progress(record,180,100,4100).estimated_remaining_seconds,4)
 assert.equal(progress(record,180,100).current_scene,2)
 assert.equal(jobId({a:1,b:2}),jobId({b:2,a:1}))
})

test('worker claims only once, separates reads and retries, resumes speech after failure',async t=>{
 const blobs=new Map(),etags=new Map(),tasks=[]
 let revision=0
 let renders=0,voices=0
 const mock={
  list:async()=>({blobs:[],hasMore:false}),
  put:async(k,v,opts)=>{
   assert.equal(opts.access,'private')
   if(opts.ifMatch&&etags.get(k)!==opts.ifMatch)throw Error('Precondition failed')
   if(!opts.allowOverwrite&&!opts.ifMatch&&blobs.has(k))throw Error('Blob exists')
   if(typeof v!=='string')for await(const chunk of v){}
   blobs.set(k,v);const etag=String(++revision);etags.set(k,etag);return {etag}
  },
  get:async k=>blobs.has(k)?{stream:blobs.get(k),blob:{etag:etags.get(k)}}:null,
  del:async(k,o)=>{if(o.ifMatch&&etags.get(k)!==o.ifMatch)throw Error('Precondition failed');blobs.delete(k);etags.delete(k)},
  issueSignedToken:async()=>'',presignUrl:async()=>({presignedUrl:'https://example.test/?signed'})
 }
 const env=process.env
 process.env={...env,WORKER_SECRET:'test',REELS_STORE_ID:'test'}
 const Module=require('node:module'),original=Module._load
 const mocks={'@vercel/functions':{waitUntil:p=>tasks.push(p)},'@vercel/blob':mock,
  '../reel/encode.cjs':{render:async(story,dir,report,cache)=>{
   renders++
   await cache('script',async()=>{voices++;return {mp3:'audio'}})
   await report(0)
   if(renders===1)throw Error('interrupted')
   await report(360)
   story.verification={frames:360,audio_samples:720000,captions:story.captionCount}
    fs.writeFileSync(dir+'/reel.mp4',Buffer.alloc(2048,1))
    fs.writeFileSync(dir+'/captions.srt','fixture')
  }}}
 Module._load=function(name,...args){return mocks[name]||original.call(this,name,...args)}
 const handler=require('../api/movie.js')
 Module._load=original
 t.after(()=>{process.env=env})
 async function call(body,token='test'){
  const res={setHeader(){},status(n){this.code=n;return this},json(data){return data}}
  return handler({method:'POST',headers:{authorization:'Bearer '+token},body},res)
 }
 const create={story:{duration:15,prompt:'Walk through the forest.'},async:true,request_id:'one'}
 assert.equal((await call(create,'wrong')).error_code,'UNAUTHORIZED')
 assert.equal((await call({...create,job_id:'ambiguous'})).error_code,'INVALID_INPUT')
 assert.equal((await call([])).error_code,'INVALID_INPUT')
 const [a,b]=await Promise.all([call(create),call(create)])
 assert.equal(a.job_id,b.job_id)
 assert.equal(a.input,undefined)
 await Promise.all(tasks)
 assert.equal((await call({...create,story:{...create.story,duration:16}})).error_code,'INVALID_INPUT')
 const failed=await call({job_id:a.job_id})
 assert.equal(failed.retryable,true)
 assert.equal(renders,1)
 const retry={retry_job_id:a.job_id}
 const [c,d]=await Promise.all([call(retry),call(retry)])
 assert.equal(c.job_id,d.job_id)
 assert.notEqual(c.job_id,a.job_id)
 await Promise.all(tasks)
 const done=await call({job_id:c.job_id})
 assert.equal(done.progress,100)
 assert.ok(done.download_url)
 assert.equal(done.input,undefined)
 assert.equal(voices,2) // speech is generated again for the retry, never shared across jobs
 assert.equal(renders,2)
 assert.equal([...blobs.keys()].filter(k=>k.startsWith('leases/')).length,0)
 assert.equal((await call({retry_job_id:c.job_id})).error_code,'INVALID_INPUT')
 for(let i=0;i<2;i++)blobs.set('leases/render-'+i+'.json',JSON.stringify({until:Date.now()+60000}))
 const queued=await call({...create,request_id:'waiting'})
 assert.equal(queued.status,'queued')
 assert.equal(queued.input,undefined)
 const resume={operation:'resume',job_id:queued.job_id}
 assert.equal((await call(resume)).status,'queued')
 const cancel={operation:'cancel',job_id:queued.job_id,created:queued.created}
 assert.equal((await call(cancel)).error_code,'INVALID_INPUT')
 assert.equal((await call({...cancel,confirm:true})).status,'cancelled')
 assert.equal((await call(resume)).status,'cancelled')
 const next=await call({...create,request_id:'next'})
 for(let i=0;i<2;i++)blobs.delete('leases/render-'+i+'.json')
 await Promise.all([1,2].map(()=>call({...resume,job_id:next.job_id})))
 await Promise.all(tasks)
 assert.equal(renders,3)
 assert.equal((await call({job_id:next.job_id})).status,'done')
 const active=await call({...create,request_id:'stop'})
 await call({...cancel,job_id:active.job_id,created:active.created,confirm:true})
 await Promise.all(tasks)
 assert.equal((await call({job_id:active.job_id})).status,'cancelled')
})

test('storage failures report provider status without private URLs',()=>{
 const e=new Error('Vercel Blob: Failed to fetch blob: 403 https://private.example/?token=secret')
 const value=problem(e)
 assert.equal(value.error_code,'STORAGE_ERROR')
 assert.match(value.error,/Vercel Blob private read failed \(HTTP 403\)/)
 assert.doesNotMatch(value.error,/token|secret|https/)
})
