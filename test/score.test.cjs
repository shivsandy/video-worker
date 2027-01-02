const test=require('node:test')
const assert=require('node:assert/strict')
const {setup,compose,loop}=require('../reel/score.cjs')
const {bus,impact}=require('../reel/impact-audio.cjs')
const {assign,voices}=require('../reel/voices.cjs')
const {inspect}=require('../reel/story.cjs')
test('scene score responds to the action, crossfades and honors mute over supplied music',()=>{
 const plan={shots:[{}, {expression:'fear'},{impacts:[{}]},{expression:'happy'}].map((s,i)=>({...s,start:i*3,duration:3}))}
 const auto=compose(plan,null,setup({}))
 assert.deepEqual(auto.moods,['quiet','tension','action','hopeful'])
 for(const j of [144000,288000,432000])assert.ok(Math.abs(auto.sample(j-1)-auto.sample(j))<.01)
 assert.deepEqual(compose(plan,null,{score:'quiet',music:1}).moods,Array(4).fill('quiet'))
 assert.equal(compose(plan,[1,1],{score:'off'}).sample(1),0)
 assert.equal(loop([0,0,0,0,0,0,0,0,1,1])(9),.5)
})
test('director carries mix settings and validates gains',()=>{
 const input={prompt:'Two friends walk in a forest',duration:15,audio_mix:{music:0,ambience:.3}}
 const board=inspect('plan_pixel_story',input).storyboard
 assert.equal(board.audio_mix.music,0)
 assert.equal(inspect('validate_storyboard',board).storyboard.audio_mix.ambience,.3)
 for(const mix of [{score:'invalid'},{effects:1.1},{other:true},{music:'1'}])assert.throws(()=>setup({audio_mix:mix}))
})
test('impact bus follows confirmed contacts and replaces only aligned supplied hits',()=>{
 const shot={procedural:true,start:4,impacts:[{at:1,blocked:true,point:[65,0]}]}
 const hit=bus(shot)
 hit.tick(47999,1,1)
 assert.equal(hit.left,0)
 hit.tick(48000,1,1)
 assert.ok(hit.left>hit.right)
 assert.notEqual(impact('kick',.02,1,1),impact('block',.02,1,1))
 for(const at of [5,5.2]){
  const custom=bus(shot,[{kind:'sound',subject:'block',at}])
  custom.tick(48000,1,1)
  assert.equal(custom.left===0,at===5)
 }
 assert.deepEqual(bus({procedural:true,moves:[{action:'dodge'}]}).list,[])
})
test('line voice is reserved across scenes and explicit cast choices win',()=>{
 const cast=['a','b','c','d'].map(id=>({id}))
 const result=assign(cast,[{dialogue:[{speaker:'b',voice:voices[0]}]}])
 assert.equal(result[1].voice,voices[0])
 assert.equal(new Set(result.map(c=>c.voice)).size,4)
 assert.equal(assign(result,[{speaker:'b',voice:voices[1]}])[1].voice,voices[0])
})
test('silence requires deliberate opt-in and returns finite JSON',()=>{
 const {validate}=require('../reel/stereo.cjs')
 const args=[new Float32Array(96000),1,[],[],new Set()]
 assert.throws(()=>validate(...args),/empty/)
 assert.equal(validate(...args,true).peak_db,null)
})
