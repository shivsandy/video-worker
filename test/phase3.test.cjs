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
test('group travel moves both characters and attacks close the actor-target gap',()=>{
 const walking={duration:10,action:'walk',cast:[{id:'a'},{id:'b'}]}
 const start=staging(walking,0,2),end=staging(walking,9,2)
 assert.ok(end.every((p,i)=>p.x>start[i].x+90))
 assert.equal(start[1].x-start[0].x,end[1].x-end[0].x)
 const shot={duration:10,cast:[{id:'a'},{id:'b'}],moves:[{actor:'a',target:'b',action:'punch',at:1,duration:2},{actor:'b',target:'a',action:'kick',at:5,duration:2}]}
 for(const time of [2,6]){
  const poses=staging(shot,time,2)
  assert.ok(Math.abs(poses[1].x-poses[0].x)<90)
  assert.ok(poses[0].x<poses[1].x)
 }
})
test('actor expression cues are validated, independent and time bounded',()=>{
 const {expressionAt}=require('../reel/motion.cjs')
 const input=structuredClone(fixture)
 input.shots[0].expressions=[{actor:'a',at:0,duration:2,expression:'sad'},{actor:'b',at:0,duration:3,expression:'happy'},{actor:'a',at:2,duration:2,expression:'fear'}]
 const shot=plan(input).shots[0]
 assert.equal(expressionAt(shot,'a',1,'neutral'),'sad')
 assert.equal(expressionAt(shot,'b',1,'neutral'),'happy')
 assert.equal(expressionAt(shot,'a',2,'neutral'),'fear')
 assert.equal(expressionAt(shot,'b',4,'neutral'),'neutral')
 assert.notDeepEqual(scene(shot)(24),scene({...shot,expressions:[]})(24))
 const bad=structuredClone(input);bad.shots[0].expressions[2].at=1
 assert.throws(()=>plan(bad),/overlapping/)
})
test('explicit empty cast renders without default characters or tracking error',()=>{
 const input=structuredClone(fixture)
 input.shots[0]={location:'room',duration:5,action:'talk',characters:[],camera:'track'}
 const shot=plan(input).shots[0],f=scene(shot)
 assert.equal(f(24).length,360*640*3)
 assert.notDeepEqual(f(24),scene({...shot,explicitCast:false})(24))
})
