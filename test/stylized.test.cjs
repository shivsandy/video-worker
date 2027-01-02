const test=require('node:test'),assert=require('node:assert/strict')
const {inspect}=require('../reel/story.cjs'),{plan}=require('../reel/plan.cjs')
const b={prompt:'A stylized 3D explorer walks in a garden.',duration:15,mode:'procedural',renderer:'stylized3d',characters:[{id:'mira'}],scenes:[{location:'garden',action:'walk',camera:'crane',duration:15,cinema:{lens:1.1,light:1.2,focus:.9}}]}
test('stylized renderer supports actual round meshes and camera motion',()=>{
 const shot=plan({...b,shots:b.scenes}).shots[0]
 const {sample}=require('../reel/voxel-world.cjs')
 const a=sample(shot,0),z=sample(shot,10)
 assert.ok(a.boxes.some(x=>x[9]==='head'))
 assert.notEqual(a.camera.pitch,z.camera.pitch)
 assert.equal(z.camera.lens,1.1)
 const frame=require('../reel/scene.cjs').scene(shot,'')
 assert.notDeepEqual(frame(0),frame(100))
 assert.deepEqual(frame(0),frame(0))
 assert.ok(inspect('preview_scene',b).png.startsWith('iVBOR'))
 assert.throws(()=>plan({...b,shots:[{...b.scenes[0],cinema:{lens:99}}]}),/invalid cinema/)
 assert.equal(inspect('plan_pixel_story',{prompt:b.prompt,duration:15}).blueprint.renderer.selected,'stylized3d')
})

test('Blender frame partition waits for all workers and retries only failed ranges',async()=>{
 const {retryRanges}=require('../tools/blender-export.cjs')
 const calls=[]
 await retryRanges([[0,10],[10,20]],async ([a])=>{
  calls.push(a)
  if(a===0&&calls.filter(v=>v===0).length===1)throw Error('interrupted')
  if(a===10)await new Promise(r=>setTimeout(()=>{calls.push('finished');r()},15))
 })
 assert.deepEqual(calls,[0,10,'finished',0])
})
