const {test}=require('node:test')
const assert=require('node:assert/strict')
const {inspect}=require('../reel/story.cjs')
const plan=input=>inspect('plan_pixel_story',input)
const brief={prompt:'36 seconds, 3 scenes of 12 seconds each. Two friends talk on a rainy street. No music.',
 characters:[{id:'lea'},{id:'kai'}],
 roles:[{id:'lea',goal:'Tell the truth',temperament:'nervous',relationship:'sister'}],
 scenes:['I sold the shop.','What about our promise?','We can start again.'].map((text,i)=>({location:'street',action:'talk',effects:['rain'],dialogue:[{speaker:i===1?'kai':'lea',at:1,duration:5,text}]}))}
test('assistant dialogue, exact timing, cast notes and deduplicated requests survive planning',()=>{
 const {storyboard,blueprint:b}=plan(brief)
 assert.deepEqual(b.shots.map(s=>[s.start,s.end]),[[0,12],[12,24],[24,36]])
 assert.equal(b.shots[1].dialogue[0].text,'What about our promise?')
 assert.equal(b.roles[0].relationship,'sister')
 assert.equal(b.asset_requests.filter(a=>a.kind==='voice').length,2)
 assert.equal(b.asset_requests.filter(a=>a.subject==='rain').length,1)
 assert.ok(b.asset_requests.every(a=>a.source==='assistant'&&a.kind!=='music'))
 assert.equal(b.questions.length,1)
 assert.equal(storyboard.roles,undefined)
 assert.equal(brief.scenes[0].duration,undefined)
 assert.equal(inspect('validate_storyboard',storyboard).valid,true)
})
test('reject conflicting timing and unknown or duplicate roles',()=>{
 assert.throws(()=>plan({...brief,duration:30}),/disagree/)
 assert.throws(()=>plan({...brief,scenes:brief.scenes.slice(1)}),/count/)
 for(const roles of [[{id:'stranger'}],[{id:'lea'},{id:'lea'}],'bad'])assert.throws(()=>plan({...brief,roles}),/roles/)
})
test('supported formats are ready and explicit adaptation survives handoff',()=>{
 for(const format of ['3D','2.5D','voxel']){
  const prompt='A '+format+' battle in a storm.'
  assert.equal(plan({prompt}).blueprint.renderer.ready,true)
  assert.equal(plan({prompt}).blueprint.renderer.selected,format==='2.5D'?'2.5d':'3d')
  const adapted=plan({prompt,renderer:'2d'})
  assert.equal(plan(adapted.storyboard).blueprint.renderer.ready,true)
 }
 assert.throws(()=>plan({prompt:'Rain',renderer:'unknown'}),/Choose auto/)
})
test('draft direction covers every export length without gaps',()=>{
 for(const duration of [15,30,36,60,90]){
  const {blueprint:b}=plan({prompt:'Explain the solar system.',duration})
  assert.ok(b.asset_requests.some(a=>a.kind==='research'))
  assert.equal(b.shots.at(-1).end,duration)
  assert.ok(b.shots.every((s,i)=>s.start===(b.shots[i-1]?.end||0)))
 }
})
