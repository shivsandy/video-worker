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
test('director preserves named dialogue, typed delivery and exact duration',()=>{
 const p=draft('Rain on a street at night. 2 scenes.\nAda (hesitant): Keep the ticket.\nRui: Are you sure?\nAda: Both of them.',30).storyboard
 assert.deepEqual(p.scenes.flatMap(s=>s.dialogue.map(d=>d.text)),['Keep the ticket.','Are you sure?','Both of them.'])
 assert.equal(p.scenes[0].dialogue[0].delivery,'hesitant')
 assert.ok(p.scenes.every(s=>s.camera==='directed'&&s.effects.includes('rain')&&s.lighting==='night'))
 assert.equal(p.scenes.reduce((n,s)=>n+s.duration,0),30)
 const script=draft('Nia and Theo discuss moving away in the rain. 4 scenes.',30).storyboard
 assert.match(script.scenes[0].dialogue[0].text,/moving away/)
 assert.equal(script.scenes.at(-1).transition,'dissolve')
})
test('directed camera reacts after actual speech ends and remains deterministic',()=>{
 const {coverage,modes}=require('../reel/director.cjs')
 const cast=[{id:'a'},{id:'b'}],people=[{x:112,y:500},{x:248,y:500}]
 const shot={location:'city',lighting:'night',start:5,camera:'directed',action:'talk',duration:5,cast,dialogue:[{speaker:'a',at:0,duration:5}],spans:[{speaker:'a',at:.1,duration:1,delivery:'sad'}]}
 assert.equal(coverage(shot,.7,people,cast).mode,'detail')
 assert.equal(coverage(shot,1.4,people,cast).subject,1)
 const {scene}=require('../reel/procedural.cjs')
 for(const camera of modes){
  const render=scene({...shot,camera})
  const frame=Buffer.from(render(18))
  render(42)
  assert.ok(render(18).equals(frame))
 }
})
test('speaker styling is stable, wraps long tokens and blocks control sequences',()=>{
 const {track}=require('../reel/captions.cjs'),a=track()
 a.add(0,1,'nia','W'.repeat(45))
 a.add(1,2,'theo','{bad}')
 a.add(2,3,'nia','Again')
 const lines=a.serialize().split('\n').filter(l=>l.startsWith('Dialogue:'))
 assert.equal(lines.length,3)
 const colors=lines.map(l=>l.match(/&H(\w+)&/)[1])
 assert.notEqual(colors[0],colors[1])
 assert.equal(colors[2],colors[0])
 assert.ok(!lines[0].includes('W'.repeat(21)))
 assert.ok(!lines[1].includes('{bad}'))
})
