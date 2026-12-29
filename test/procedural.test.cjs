const test=require('node:test')
const assert=require('node:assert/strict')
const {plan}=require('../reel/plan.cjs')
const {scene}=require('../reel/procedural.cjs')
const story={mode:'procedural',duration:15,characters:[{id:'hero',hair:'#ff0000',outfit:'#123456'}],shots:[{duration:7,location:'city',action:'walk',subtitle:'Walk.'},{duration:8,location:'room',action:'talk',subtitle:'Talk.',effects:['rain']}]}
test('procedural cast survives scene changes and frames are deterministic',()=>{
 const {shots}=plan(story)
 assert.deepEqual(shots[0].cast,shots[1].cast)
 assert.equal(shots[1].start,7)
 const frame=scene(shots[0])
 assert.equal(frame(0).length,360*640*3)
 assert.deepEqual(frame(0),frame(0))
 assert.notDeepEqual(frame(0),frame(24))
})
test('reject invalid palettes and unknown characters',()=>{
 assert.throws(()=>plan({...story,characters:[{id:'hero',hair:'bad'}]}),/colors/)
 assert.throws(()=>plan({...story,shots:[{...story.shots[0],characters:['missing']},story.shots[1]]}),/unknown/)
})
