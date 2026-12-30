const test=require('node:test'),assert=require('node:assert/strict')
const {steps,duck,normalize,ambience}=require('../reel/sound.cjs')
const {plan}=require('../reel/plan.cjs')
test('90 seconds with automatic distinct voices and explicit override',()=>{
 const input={mode:'procedural',prompt:'A city',duration:90,characters:['a','b','c','d'].map(id=>({id})),shots:[{location:'city',action:'talk',dialogue:['a','b','c','d'].map((speaker,i)=>({speaker,at:5*i,duration:4,text:'Hello there'}))}]}
 assert.equal(new Set(plan(input).shots[0].dialogue.map(d=>d.voice)).size,4)
 input.characters[0].voice='en-US-DavisNeural'
 assert.equal(plan(input).shots[0].dialogue[0].voice,input.characters[0].voice)
 assert.throws(()=>plan({...input,duration:91}))
 assert.equal(require('../reel/story.cjs').inspect('plan_pixel_story',{prompt:'90 seconds of friends walking in a city',quality:'cinematic'}).estimate.frames,2700)
})
test('ducking recovers after a line, normalization caps peaks and keeps silence',()=>{
 const mono=new Float32Array(96000)
 mono.fill(.25,4800,9600)
 const gain=duck(mono)
 assert.equal(gain[0],1);assert.ok(gain[19]<.24&&gain[199]>.99)
 mono[5000]=10;normalize(mono,.14,.82)
 assert.ok(mono[5000]<=.821);assert.equal(mono[0],0)
})
test('steps track movement and weather differs from dry ambience',()=>{
 const shot={procedural:true,action:'walk',duration:5}
 assert.ok(steps(shot).length>2)
 assert.equal(steps({...shot,action:'talk'}).length,0)
 assert.ok(ambience({...shot,effects:['rain']})(0,1,0)>0)
})
test('Piper uses local settings and stdin only, never on Vercel',()=>{
 const piper=require('../reel/piper.cjs'),env={PIPER_BIN:'piper',PIPER_MODEL_GUY:'Guy.onnx'}
 const run=(exe,args,opts)=>{assert.equal(args[1],'Guy.onnx');assert.equal(opts.input,'Hello\n');return Buffer.from('RIFF')}
 assert.ok(piper('Hello','en-US-GuyNeural',env,run))
 assert.equal(piper('Hello','en-US-GuyNeural',{...env,VERCEL:'1'},run),undefined)
})
test('interruption after 120 frames reuses the completed chunk on retry',async t=>{
 const fs=require('node:fs'),path=require('node:path')
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'recover-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const rows=new Map(),stats={}
 const cache=()=>require('../reel/cache.cjs').cache({},stats,{get:async k=>rows.has(k)?{stream:rows.get(k)}:null,put:async(k,v)=>rows.set(k,v)})
 const story={duration:11,quality:'preview',shots:[{procedural:true,location:'room',start:0,action:'idle',duration:11,camera:'static'}]}
 const run=(name,open)=>{
  const dir=path.join(root,name);fs.mkdirSync(dir)
  return require('../reel/encode.cjs').render(story,dir,undefined,undefined,open)
 }
 const first=cache()
 await assert.rejects(run('first',(s,...rest)=>{
  if(s.chunk)throw Error('interrupted')
  return first(s,...rest)
 }),/interrupted/)
 assert.equal(rows.size,1)
 await run('retry',cache())
 assert.equal(stats.scene_hits,1)
 assert.equal(stats.scene_writes,1)
})
