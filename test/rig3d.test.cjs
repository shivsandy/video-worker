const test=require('node:test'),assert=require('node:assert/strict')
const {plan}=require('../reel/plan.cjs')
const {rig,solve,sub}=require('../reel/rig3d.cjs')
const {staging}=require('../reel/motion.cjs')
const {sample,hash}=require('../reel/voxel-world.cjs')
const {review}=require('../reel/choreography.cjs')
const characters=[{id:'a',style:'power'},{id:'b',style:'swift'}]
const shot=(extra={},renderer='3d')=>plan({prompt:'Test',mode:'procedural',renderer,duration:15,characters,shots:[{action:'standoff',location:'city',...extra}]}).shots[0]
const pose=(s,t,i=0)=>rig(s,t,s.cast,staging(s,t,s.cast.length),i,hash(s.cast[i].id))
const move=(action,defense)=>({actor:'a',target:'b',at:1,duration:2,action,defense})
const length=(a,b)=>Math.hypot(...sub(a,b))
function checkLinks(chain,a,b){
 assert.ok(Math.abs(length(chain[0],chain[1])-a)<1e-6)
 assert.ok(Math.abs(length(chain[1],chain[2])-b)<1e-6)
}
test('two-bone chains keep lengths at singularities, beyond reach and across authored motion',()=>{
 for(const point of [[0,0,0],[0,1,0],[0,0,-90],[18,8,13]])checkLinks(solve([0,0,0],point,[0,1,0],25,24),25,24)
 const s=shot({keyframes:[0,2].map(time=>({actor:'a',time,part:'leftArm',angles:[time,0,0,0,0,0,0,0]}))})
 for(let t=0;t<2.25;t+=.03){
  const a=pose(s,t)
  a.limbs.forEach((chain,i)=>checkLinks(chain,i<2?25:30,i<2?24:29))
 }
 assert.notDeepEqual(pose(s,1).limbs[0],pose(shot(),1).limbs[0])
 assert.deepEqual(pose(s,1).limbs[1],pose(shot(),1).limbs[1])
})
test('actual effector reaches body or guard even against an authored pose',()=>{
 for(const action of ['punch','kick','airkick','grab','throw','finisher'])for(const defense of [undefined,'block','dodge']){
  const s=shot({moves:[move(action,defense)],keyframes:[{time:2,actor:'a',angles:Array(8).fill(1)}]})
  const [row]=review([s])
  if(defense==='dodge'){
   assert.equal(s.impacts.length,0);assert.equal(row.outcome,'dodged');continue
  }
  assert.equal(row.contact_at,2)
  assert.ok(row.target_error<.01)
  assert.ok(s.contacts[0].spatial.gap<=0)
  if(defense==='block'){
   const hands=[0,1].map(i=>{const p=pose(s,2,i);return p.limbs[p.pins[0].index][2]})
   assert.ok(length(...hands)<.01)
  }
 }
})
test('throw has release, flight and landing compression and a deterministic impact cue',()=>{
 const s=shot({moves:[move('throw')]})
 const [row]=review([s])
 assert.ok(row.at>row.contact_at)
 const mid=(row.at+row.contact_at)/2
 assert.ok(pose(s,mid,1).hip[1]>105)
 assert.ok(pose(s,row.at,1).hip[1]<42)
 assert.deepEqual(sample(s,mid),sample(s,mid))
 assert.equal(s.impacts.length,1)
 assert.equal(s.impacts[0].landing,true)
})
test('counter uses defender style and keyframe clocks do not alter 2D results',()=>{
 const a=shot({moves:[move('punch','counter')]})
 assert.deepEqual(review([a]).map(r=>r.action),['punch','kick'])
 const b=shot({moves:[move('punch')]},'2d')
 assert.ok(!('spatial' in b.contacts[0]))
})
test('expression cues, speaking and listening are actor-specific',()=>{
 const s=shot({action:'talk',expressions:[{actor:'a',at:0,duration:1,expression:'confused'}]})
 s.visemeFps=24
 s.visemes=[{speaker:'b',active:true,face:'happy',open:.7,shape:'wide'}]
 assert.equal(pose(s,0).face,'confused')
 assert.equal(pose(s,0,1).face,'happy')
 assert.equal(pose(s,0).active,false)
 assert.equal(pose(s,0,1).active,true)
 assert.ok(!pose(s,.2,1).active)
})
test('contact preview samples fractional times without snapping backward',()=>{
 const {inspect}=require('../reel/story.cjs')
 const s=shot({moves:[{...move('punch'),duration:1.21}]})
 const at=s.contacts[0].at
 const preview=inspect('preview_scene',{mode:'procedural',prompt:'Test',renderer:'3d',duration:15,at,characters,
  scenes:[{location:'city',action:'standoff',moves:[{...move('punch'),duration:1.21}]}]})
 const {data}=require('pngjs').PNG.sync.read(Buffer.from(preview.png,'base64'))
 const rgb=require('../reel/voxel.cjs').scene(s)(at*24)
 for(let i=0;i<rgb.length/3;i+=13)assert.equal(rgb.readUIntBE(i*3,3),data.readUIntBE(i*4,3))
})
