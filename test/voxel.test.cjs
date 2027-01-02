const test=require('node:test'),assert=require('node:assert/strict')
const {plan}=require('../reel/plan.cjs')
const {inspect}=require('../reel/story.cjs')
const {scene}=require('../reel/scene.cjs')
const {sample}=require('../reel/voxel-world.cjs')
const board={prompt:'A 3D walk',mode:'procedural',duration:15,characters:[{id:'sky'}],scenes:[{camera:'orbit',action:'walk',duration:15,location:'forest'}]}
function shot(renderer='auto',extra={}){
 return plan({...board,renderer,shots:[{...board.scenes[0],...extra}]}).shots[0]
}
test('auto, explicit 2D and voxel cameras share the storyboard contract',()=>{
 assert.equal(shot().renderer,'3d')
 assert.equal(shot('2d').renderer,undefined)
 assert.ok(sample(shot('2.5d'),1).camera.ortho)
 assert.equal(sample(shot(),15).camera.angle,Math.PI*2)
 assert.throws(()=>shot('3d',{diagram:'orbits'}),/2d/)
 assert.throws(()=>plan({...board,mode:'battle',shots:board.scenes}),/procedural/)
})
test('deterministic voxel frames support random seeking and fine-grid output',()=>{
 const s=shot(),frame=scene(s)
 const a=frame(40)
 assert.equal(a.length,360*640*3)
 assert.ok(!a.equals(frame(180)))
 assert.ok(frame(40).equals(a))
 const buf=Buffer.alloc(540*960*3)
 assert.equal(scene({...s,fineGrid:true})(64,buf),buf)
 assert.ok(buf.some(x=>x>100))
})
test('preview matches the same frame, and lighting, weather and projection change the view',()=>{
 const p=inspect('preview_scene',{...board,at:1})
 const png=require('pngjs').PNG.sync.read(Buffer.from(p.png,'base64'))
 const a=scene(shot())(24)
 assert.equal(png.data.readUIntBE(4*115380,3),a.readUIntBE(3*115380,3))
 for(const b of [shot('2.5d'),shot('3d',{lighting:'night'}),shot('3d',{effects:['rain']}),shot('3d',{location:'city'})])assert.ok(!scene(b)(24).equals(a))
})
test('four-person high angle and empty landscape geometry stay finite',()=>{
 for(const characters of [[],['a','b','c','d'].map(id=>({id}))]){
  const s=plan({...board,characters,shots:[{location:'city',camera:'high',action:characters.length?'talk':'landscape',characters:characters.map(c=>c.id)}]}).shots[0]
  const f=sample(s,1)
  assert.ok(f.boxes.flat(Infinity).every(Number.isFinite))
  assert.ok(Number.isFinite(f.camera.d))
 }
})
