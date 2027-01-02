const test=require('node:test'),assert=require('node:assert/strict')
const {inspect}=require('../reel/story.cjs')
const kit=require('../reel/kit.cjs')
const {plan}=require('../reel/plan.cjs')
test('adventure, regeneration, explicit constraints and capability discovery',()=>{
 const draft=inspect('plan_pixel_story',{prompt:'A story about Mira searching for a lost kite in the garden',duration:36}).storyboard
 assert.equal(draft.scenes.length,6)
 assert.match(draft.scenes[0].subtitle,/Mira.*kite/)
 const copy=structuredClone(draft)
 const next=inspect('plan_pixel_story',{...draft,regenerate_scene:1}).storyboard
 assert.deepEqual(draft,copy)
 assert.notEqual(next.scenes[1].camera,draft.scenes[1].camera)
 assert.deepEqual(next.scenes.slice(2),draft.scenes.slice(2))
 assert.throws(()=>inspect('plan_pixel_story',{...draft,regenerate_scene:18}),/zero-based/)
 assert.throws(()=>inspect('plan_pixel_story',{prompt:'photorealistic 3D'}),/unavailable/)
 assert.equal(inspect('list_pixel_assets').capabilities.persistent_asset_cache,false)
})
test('battle and adventure generate unique motion and art without kits',()=>{
 for(const mode of ['battle','reel']){
  const input={mode,prompt:'A journey',duration:15,shots:[{location:'forest',action:mode==='battle'?'clash':'walk',subtitle:'Go!'}]}
  const story=plan(input)
  kit.attach(story,input)
  const frames=['alpha','beta','alpha'].map(root=>{
   const s=structuredClone(story)
   kit.generate(s,root)
   assert.ok(s.shots[0].procedural)
   return require('../reel/scene.cjs').scene(s.shots[0],'',0)(22)
  })
  assert.ok(frames[0].equals(frames[2]))
  assert.ok(!frames[0].equals(frames[1]))
 }
})
test('handshake meets at a shared point and releases',()=>{
 const b=inspect('plan_pixel_story',{prompt:'Two people shake hands in the garden.\nMira: Hello.\nLeo: Welcome home.',duration:36}).storyboard
 const shot=plan({...b,shots:b.scenes}).shots.at(-1)
 assert.equal(shot.action,'handshake')
 const at=t=>require('../reel/motion.cjs').staging(shot,t,2)
 assert.equal(at(0)[0].hand[2],0)
 assert.equal(at(9)[1].hand[2],1)
 assert.deepEqual(at(9)[0].hand,at(9)[1].hand)
 assert.equal(at(18)[0].hand[2],0)
})
test('book stays in hand until transfer and static objects remain scenery',()=>{
 const prompt='I find a book on the street. I walk to the market. I give her the book. I walk home.'
 const s=inspect('plan_pixel_story',{prompt,duration:36}).storyboard.scenes
 assert.deepEqual(s.map(x=>x.interaction?.prop),['book','book','book',undefined])
 assert.ok(s.every(x=>!x.props.some(p=>p.id==='book')))
})
