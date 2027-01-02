const test=require('node:test'),assert=require('node:assert/strict')
const Module=require('node:module')
test('hosted queue finishes a real MP4 through background dispatch, without polling or resume',async t=>{
 const rows=new Map(),messages=[],tasks=[]
 let rev=0
 const blob={
  list:async({prefix=''})=>({blobs:[...rows].filter(([k])=>k.startsWith(prefix)).map(([pathname,v])=>({pathname,uploadedAt:new Date(),size:v.data.length}))}),
  put:async(k,data,o)=>{
   if(o.ifMatch?rows.get(k)?.etag!==o.ifMatch:!o.allowOverwrite&&rows.has(k))throw Error('conflict')
   if(typeof data!=='string'&&!Buffer.isBuffer(data)){const parts=[];for await(const v of data)parts.push(v);data=Buffer.concat(parts)}
   const etag=String(++rev);rows.set(k,{data:Buffer.from(data),etag});return {etag}
  },
  get:async k=>rows.has(k)?{stream:rows.get(k).data,blob:{etag:JSON.stringify(rows.get(k).etag)}}:null,
  del:async(k,o)=>{if(o?.ifMatch&&o.ifMatch!==rows.get(k)?.etag)throw Error('changed');rows.delete(k)}
 }
 // The queue test validates a real MP4 using a fast FFmpeg source;
 // tools/qa-matrix.cjs separately exercises actual scene and audio rendering.
 const fs=require('node:fs'),{execFileSync}=require('node:child_process')
 const mocks={'../reel/encode.cjs':{render:async(story,dir,report)=>{
  const ff=require('@ffmpeg-installer/ffmpeg').path
  execFileSync(ff,['-v','error','-f','lavfi','-i','color=c=black:s=360x640:r=12','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','15','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-shortest',dir+'/reel.mp4'],{timeout:30000})
  fs.writeFileSync(dir+'/captions.srt','')
  story.captionCount=0
  story.verification={frames:180,audio_samples:720000,captions:0}
  story.audioReport={channels:2,sample_rate:48000,lines:0,warnings:[]}
  await report(180)
 }}},'@vercel/functions':{waitUntil:task=>tasks.push(task)},'@vercel/blob':blob,
  '@vercel/queue':{send:async(topic,body)=>messages.push({topic,body}),QueueClient:class{handleNodeCallback(fn){return fn}}}}
 const original=Module._load,env=process.env
 process.env={...env,VERCEL:'1',WORKER_SECRET:'fixture',REELS_STORE_ID:'fixture'}
 Module._load=function(n,...a){return mocks[n]||original.call(this,n,...a)}
 t.after(()=>{Module._load=original;process.env=env})
 const handle=require('../api/movie.js'),callback=require('../api/dispatch.js')
 const story={mode:'procedural',quality:'preview',prompt:'A river',duration:15,shots:[{duration:15,action:'landscape',location:'river'}]}
 const call=body=>handle({method:'POST',headers:{authorization:'Bearer fixture'},body},{setHeader(){},status(){return this},json(v){return v}})
 const body={async:true,story,request_id:'integration'}
 const first=await call(body),again=await call(body)
 assert.equal(first.status,'queued')
 assert.equal(first.queue_mode,'automatic')
 assert.equal(again.job_id,first.job_id)
 assert.equal(messages.length,1);assert.equal(tasks.length,1)
 assert.equal(messages[0].topic,'reel-render')
 assert.equal(messages[0].body.id,first.job_id)
 await Promise.all(tasks)
 const done=JSON.parse(rows.get('jobs/'+first.job_id+'.json').data)
 assert.equal(done.status,'done');assert.equal(done.frames_completed,180)
 assert.equal(done.attempts,1);assert.equal(done.input,undefined)
 assert.equal(messages[1].topic,'reel-expiry')
 const media=rows.get('reels/'+done.job_id+'-'+done.asset_id+'.mp4').data
 assert.equal(media.toString('ascii',4,8),'ftyp')
 assert.ok(![...rows.keys()].some(k=>k.startsWith('leases/')))
 const saved=rev
 await callback(messages[0].body,{deliveryCount:2})
 assert.equal(rev,saved)

 mocks['@vercel/queue'].send=async()=>{throw Error('queue offline')}
 for(let i=0;i<2;i++)await blob.put('leases/render-'+i+'.json',JSON.stringify({until:Date.now()+330000}),{})
 const manual=await call({...body,request_id:'manual'})
 assert.equal(manual.status,'queued')
 assert.equal(manual.queue_mode,'manual')
})
