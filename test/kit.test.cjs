process.env.REEL_ALLOW_BASIC_VOICE='1' // Legacy fallback fixtures run only in isolated tests.
const test=require('node:test'),assert=require('node:assert/strict')
const {PNG}=require('pngjs')
const {inspect}=require('../reel/story.cjs')
const {plan}=require('../reel/plan.cjs')
const {attach,pack,restore,background}=require('../reel/kit.cjs')
const {tracks}=require('../reel/media.cjs')
const input={prompt:'Explain winter. No music.',mode:'procedural',duration:15,characters:[{id:'lea'}],scenes:[
 {location:'room',action:'talk',speaker:'lea',subtitle:'Our nights grow longer.',duration:7},
 {location:'room',action:'talk',speaker:'lea',subtitle:'The air cools.',duration:8}]}
const data=Buffer.alloc(3200,12).toString('base64')
const recording={kind:'voice',subject:'lea',line:0,data}
const png=new PNG({width:9,height:16})
png.data.fill(Buffer.from([20,42,74,255]))
const sky={kind:'environment',subject:'room',data:PNG.sync.write(png).toString('base64')}
const research=[{fact:'Earth is tilted.',source:'https://example.org/tilt'}]
const draft=asset_kit=>inspect('plan_pixel_story',{...input,asset_kit})
test('pause and resume without echoing raw media, distinguish two lines by one speaker',()=>{
 const files=[recording,sky]
 const {assets,storyboard}=draft({files,research})
 assert.equal(assets.ready,false)
 assert.deepEqual(assets.requests.find(r=>r.kind==='voice').missing_lines,[1])
 assert.equal(assets.requests.find(r=>r.kind==='research').state,'supplied')
 assert.ok(!JSON.stringify(assets).includes(data))
 assert.deepEqual(storyboard.asset_kit,{policy:'wait'})
 assert.throws(()=>inspect('validate_storyboard',storyboard),/assets are missing/)
 files.push({...recording,line:1})
 const result=draft({files,research,policy:'fallback'})
 assert.equal(result.assets.ready,true)
 assert.equal(result.assets.unique_media,2)
 assert.equal(result.assets.requests.find(r=>r.kind==='voice').state,'supplied')
 assert.equal(result.assets.requests.find(r=>r.kind==='character').state,'fallback')
})
test('reject invalid transfers before job creation',()=>{
 for(const f of [{...recording,line:8},{...recording,subject:'other'},{...recording,data:'https://example.org/'},{...recording,data:Buffer.alloc(3000).toString('base64')},{...sky,data},{kind:'sound',subject:'rain',data,at:15}]){
  assert.throws(()=>draft({files:[f]}))
 }
 assert.throws(()=>draft({files:[recording,recording]}),/Duplicate/)
 assert.throws(()=>draft({research:[{fact:'X',source:'file:///a'}]}),/HTTPS/)
 assert.throws(()=>draft({files:[{...recording,data:'a'.repeat(530000)}]}),/512/)
})
test('transferred effects and background apply at requested time and location',()=>{
 const story=plan({...input,shots:input.scenes})
 attach(story,{...input,asset_kit:{policy:'fallback',files:[sky,recording,{kind:'sound',subject:'rain',data,at:2}]}})
 const copy=pack(story)
 assert.equal(copy.shots[0].backdrop,undefined)
 restore(copy)
 const b=Buffer.alloc(12)
 background(copy.shots[0],b,2,2)
 assert.equal(b.readUIntBE(0,3),0x142a4a)
 const media=tracks(copy)
 assert.equal(media.voices.get(0).audio.length,4800*4)
 assert.equal(media.fx[95999],0)
 assert.ok(media.fx[96000]>0)
 assert.equal(copy.muteScore,true)
})
