const test=require('node:test'),assert=require('node:assert/strict')
const {plan}=require('../reel/plan.cjs')
const {scene}=require('../reel/procedural.cjs')
const {ik,interpolate,impactTimes,staging}=require('../reel/motion.cjs')
const {mouthFrames,lines}=require('../reel/dialogue.cjs')
const fixture={mode:'procedural',duration:15,characters:[
 {id:'a',build:'athletic',hairstyle:'spiky',voice:'en-US-GuyNeural'},
 {id:'b',build:'slim',hairstyle:'long',voice:'en-US-JennyNeural'}],shots:[
 {location:'room',action:'talk',duration:5,dialogue:[{speaker:'a',at:0,duration:2,text:'Hello.'},{speaker:'b',at:2.5,duration:2,text:'Welcome.'}]},
 {location:'street',action:'clash',duration:10,captions:false,expression:'angry',lighting:'night',camera:'track',moves:[{actor:'a',target:'b',action:'punch',at:1,duration:2},{actor:'b',target:'a',action:'kick',at:4,duration:2}]}]}
test('timed dialogue, silence and continuity',()=>{
 const p=plan(fixture)
 assert.deepEqual(p.shots[0].cast,p.shots[1].cast)
 assert.deepEqual(lines(p).map(l=>[l.start,l.speaker,l.voice]),[[0,'a','en-US-GuyNeural'],[2.5,'b','en-US-JennyNeural']])
 assert.equal(p.shots[1].subtitle,'')
 assert.deepEqual(impactTimes(p.shots[1]),[2,5])
 const a=staging(p.shots[1],2,2),b=staging(p.shots[1],5,2)
 assert.equal(a[0].action,'punch');assert.equal(b[1].action,'kick')
 for(const modify of [
  v=>v.shots[0].dialogue[1].at=1,
  v=>v.shots[1].moves[0].target='a',
  v=>v.shots[1].moves[1].at=2,
  v=>v.shots[1].keyframes=[{actor:'a',time:1,angles:[99]}]
 ]){const v=structuredClone(fixture);modify(v);assert.throws(()=>plan(v))}
})
test('joint reach and interpolation',()=>{
 const [mid,end]=ik([0,0],[100,0],25,20)
 assert.ok(Math.abs(Math.hypot(...mid)-25)<.001)
 assert.ok(Math.abs(Math.hypot(end[0]-mid[0],end[1]-mid[1])-20)<.001)
 assert.deepEqual(interpolate([{time:0,angles:Array(8).fill(0)},{time:2,angles:Array(8).fill(2)}],1),Array(8).fill(1))
})
test('visemes are time- and speaker-bound and rest during silence',()=>{
 const pcm=Buffer.alloc(48000*4)
 for(let i=0;i<24000;i++)pcm.writeFloatLE(.25,i*4)
 const frames=mouthFrames('oh',[],pcm,1,1,'a')
 assert.equal(frames[0].shape,'round');assert.equal(frames[0].speaker,'a');assert.equal(frames[23].open,0)
})
test('choreography, lighting and camera visibly change deterministic frames',()=>{
 const shot=plan(fixture).shots[1],frame=scene(shot)
 const a=frame(48),b=frame(120)
 assert.equal(a.length,360*640*3);assert.notDeepEqual(a,b);assert.deepEqual(a,frame(48))
 assert.notDeepEqual(a,scene({...shot,camera:'static'})(48))
 assert.notDeepEqual(a,scene({...shot,lighting:'day'})(48))
})
