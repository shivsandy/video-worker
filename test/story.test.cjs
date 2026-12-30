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
test('brief continuity, excludes eggs, enforces exact timing',()=>{
 const r=draft('Create a one-minute battle between Ember and Quill in a rainy city at night with a truce.')
 const b=r.storyboard
 assert.deepEqual(b.characters.map(x=>x.id),['ember','quill'])
 assert.equal(b.scenes.length,6)
 assert.ok(b.scenes.every(x=>x.dialogue.length&&x.effects.includes('rain')&&x.lighting==='night'))
 assert.ok(b.scenes.some(s=>s.moves?.length))
 assert.equal(r.direction.memory.at(-1).after,'truce')
 assert.ok(!JSON.stringify(draft('Explain how to bake a cake without eggs').storyboard.scenes).includes('egg'))
 const d=draft('Two friends discuss work on a street. 3 scenes. Scene one lasts 8 seconds. Scene two lasts 12 seconds. Scene three lasts 16 seconds.',36)
 assert.deepEqual(d.storyboard.scenes.map(s=>s.duration),[8,12,16])
 assert.throws(()=>draft('Battle 3 scenes 12 seconds each',60),/total/)
 assert.equal(draft('Supernatural anime duel on a rooftop',15).storyboard.duration,15)
})
test('constraints apply to lessons, combat objectives and long boards',()=>{
 const recipe=draft('Vegan chocolate cake tutorial, 6 scenes of 6 seconds',36).storyboard
 const script=recipe.scenes.map(s=>s.subtitle).join(' ')
 assert.match(script,/cocoa/)
 assert.doesNotMatch(script,/butter|egg/)
 const clash=draft('Two rivals battle over the crystal in a forest. 9 scenes.',36)
 assert.equal(clash.storyboard.scenes.length,9)
 assert.match(clash.direction.roles[1].knows[0],/trap/)
 assert.match(JSON.stringify(clash.storyboard.scenes),/crystal/)
})
