const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {direct}=require('../reel/direct.cjs')
const input={prompt:'A traveler walks through a forest.',duration:15,quality:'preview',renderer:'stylized3d'}
const res={status(){return this},json(v){return v}}
test('direct mode isolates workspaces, removes failures and refuses supplied kits',async()=>{
 const dirs=[],seeds=[]
 async function render(s,dir){
  dirs.push(dir);seeds.push(s.generationSeed)
  fs.writeFileSync(dir+'/reel.mp4',Buffer.alloc(2048))
  s.verification={frames:180,audio_samples:720000,captions:s.captionCount}
 }
 const a=await direct(input,res,true,render),b=await direct(input,res,true,render)
 assert.notEqual(a.generation,b.generation);assert.notEqual(seeds[0],seeds[1])
 await assert.rejects(direct(input,res,true,async(s,d)=>{dirs.push(d);throw Error('fixture')}),/fixture/)
 assert.equal(new Set(dirs).size,3);assert.ok(dirs.every(d=>!fs.existsSync(d)))
 await assert.rejects(direct({...input,asset_kit:{}},res,true),/kit/)
 assert.equal(require('../reel/jobs.cjs').problem(Error('Vercel Blob: This store has been suspended.')).error_code,'STORAGE_SUSPENDED')
})
test('direct retry repeats its design in a separate folder, changes isolate generations',async()=>{
 const paths=[],seeds=[]
 const request={...input,direct_id:require('node:crypto').randomUUID(),quality:'auto'}
 async function render(s,d){
  paths.push(d);seeds.push(s.generationSeed)
  fs.writeFileSync(d+'/reel.mp4',Buffer.alloc(2048))
  s.verification={frames:360,audio_samples:720000,captions:s.captionCount}
 }
 const a=await direct(request,res,true,render)
 const b=await direct(request,res,true,render)
 const c=await direct({...request,prompt:'Walk on the beach.'},res,true,render)
 assert.equal(a.generation,b.generation);assert.equal(seeds[0],seeds[1])
 assert.notEqual(a.generation,c.generation);assert.notEqual(seeds[0],seeds[2])
 assert.equal(new Set(paths).size,3)
 assert.ok(paths.every(p=>!fs.existsSync(p)))
 await assert.rejects(direct({...request,direct_id:'bad'},res,true,render),/Invalid direct/)
})
test('streaming releases the workspace on success and client disconnect',async()=>{
 const {Writable}=require('node:stream')
 let dir
 async function render(story,d){
  dir=d
  fs.writeFileSync(d+'/reel.mp4',Buffer.alloc(2048))
  story.verification={frames:180,audio_samples:720000,captions:story.captionCount}
 }
 for(const fail of [true,false]){
  const headers={}
  const out=new Writable({write(_,enc,done){done(fail?Error('client gone'):undefined)}})
  out.setHeader=(k,v)=>{headers[k]=v}
  const job=direct(input,out,false,render)
  if(fail)await assert.rejects(job,/client gone/)
  else await job
  assert.equal(headers['X-Reel-Bytes'],'2048')
  assert.equal(fs.existsSync(dir),false)
 }
})
