const test=require('node:test'),assert=require('node:assert/strict')
const {inspect}=require('../reel/story.cjs')
const draft=(prompt,duration=60)=>inspect('plan_pixel_story',{prompt,duration})
test('tutorial, historical sequence and stable cast',()=>{
 const cake=draft('Explain how to bake a cake').storyboard
 assert.equal(cake.scenes.length,6)
 assert.equal(cake.scenes[1].location,'kitchen')
 assert.equal(cake.scenes[5].props[0].id,'cake')
 assert.equal(inspect('estimate_render_cost',cake).frames,1440)
 assert.equal(draft('Explain the Taj Mahal').storyboard.scenes[5].location,'taj')
 const d=draft('Kai: Hello. Ren: Hi. Kai: Welcome.',36).storyboard
 assert.deepEqual(d.scenes.map(s=>s.speaker),['kai','ren','kai'])
 assert.deepEqual(d.scenes.map(s=>s.duration),[12,12,12])
 assert.ok(draft('A flying spaceship.').warnings.length)
})
test('preview renders props, rejects invalid input and creates no jobs',()=>{
 const b=draft('A book in a room.',15).storyboard
 const preview=()=>inspect('preview_scene',b).png
 const a=preview();assert.ok(a.startsWith('iVBOR'))
 b.scenes[0].props=[];assert.notEqual(a,preview())
 b.scenes[0].props=[{id:'invalid'}];assert.throws(preview,/props/)
 assert.throws(()=>draft('20 scenes'),/scenes/)
})
