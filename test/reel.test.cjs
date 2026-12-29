const test=require('node:test')
const assert=require('node:assert/strict')
const {plan}=require('../reel/plan.cjs')
const {cues,motion}=require('../reel/battle.cjs')
const {scene}=require('../reel/scene.cjs')
const acts=['Demon Awakening','Demonic Rampage','The Final Demon']
const story={duration:36,prompt:'Battle on the castle bridge',shots:acts.map(subtitle=>({subtitle,duration:12}))}
test('three timed acts and carried transformations',()=>{
 const {shots}=plan(story)
 assert.deepEqual(shots.map(s=>[s.start,s.action]),[[0,'transform'],[12,'clash'],[24,'transform']])
 assert.equal(motion(shots[0],143,0,cues(shots[0])).level,0)
 assert.equal(motion(shots[0],144,0,cues(shots[0])).level,1)
 assert.equal(motion(shots[2],145,1,cues(shots[2])).level,2)
 const hits=cues(shots[1])
 assert.ok(hits.length>=3)
 for(const f of hits)assert.equal(motion(shots[1],f,1,hits).burst,1)
})
test('timings are either exact or allocated to the last second',()=>{
 const {shots}=plan({duration:17,prompt:'A hero walks in a forest. Then she finds a crystal.'})
 assert.equal(shots[1].action,'discover')
 assert.equal(shots[1].location,'forest')
 assert.equal(shots[1].start+shots[1].duration,17)
 assert.throws(()=>plan({...story,duration:35}),/total 36/)
 assert.throws(()=>plan({...story,shots:[{subtitle:'Test',start:2}]}),/expected start 0/)
 assert.throws(()=>plan({duration:36,prompt:'The moon.'}),/supported location/)
 assert.throws(()=>plan({...story,shots:[{subtitle:'No',location:'../foo'}]}),/supported location/)
})
test('rendering is deterministic across repeated jobs',()=>{
 const {shots}=plan(story)
 const frame=scene(shots[1],null,1),f=cues(shots[1])[0]
 const a=frame(f)
 assert.equal(a.length,360*640*3)
 assert.deepEqual(a,frame(f))
 assert.ok(!a.equals(frame(f-10)))
 assert.ok(!a.equals(scene(shots[1],null,0)(f)))
})
test('other actions render without battle sprites',()=>{
 for(const action of ['walk','run','discover','landscape']){
  const shot=plan({prompt:'A forest',shots:[{action,subtitle:'A story.'}]}).shots[0]
  assert.equal(scene(shot)(24).length,691200)
 }
})
