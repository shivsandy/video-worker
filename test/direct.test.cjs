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
