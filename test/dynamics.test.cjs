const test=require('node:test'),assert=require('node:assert/strict')
const {dynamics}=require('../tools/dynamics.cjs')
test('hair and cloth use per-shot state, fixed roots and bounded stretch',()=>{
 for(const fps of [12,24,30]){
  const d=dynamics(fps),root=[0,120,0]
  let p
  for(let i=0;i<fps*3;i++)p=d.strand('cape',root,9,8,130,-220)
  assert.deepEqual(p[0],root)
  assert.ok(p[8][2]<-5)
  for(let i=1;i<p.length;i++)assert.ok(Math.abs(Math.hypot(...p[i].map((x,k)=>x-p[i-1][k]))-9)<1)
  assert.notDeepEqual(p,dynamics(fps).strand('cape',root,9,8,130,-220))
 }
})
test('cloth grid follows shoulder anchors and stays behind the torso',()=>{
 const {cloth}=require('../tools/surfaces.cjs'),step=cloth(9,13,5,6)
 const r={spine:[0,100,0],frame:[[1,0,0],[0,1,0],[0,0,1]],wind:5,clock:0}
 let p
 for(let i=0;i<36;i++){r.clock=i/12;r.spine[0]=i;p=step(r,12)}
 assert.equal(p.length,117);assert.deepEqual(p[4],[35,100,-19])
 assert.ok(p.flat().every(Number.isFinite));assert.ok(p.every(v=>v[1]>0))
 assert.ok(p.filter(v=>v[1]>46&&Math.abs(v[0]-35)<24).every(v=>v[2]<=-17))
})
test('water disturbances propagate and decay without crossing jobs',()=>{
 const {pond}=require('../tools/surfaces.cjs'),step=pond(12)
 const peak=a=>Math.max(...a.map(Math.abs))
 const a=step([[0,0]]),b=step([])
 assert.ok(peak(a)>0);assert.notDeepEqual(a,b)
 assert.equal(peak(pond(12)([])),0)
 for(let i=0;i<150;i++)step([])
 assert.ok(peak(step([]))<peak(a))
})
test('stylized coast leaves the sea horizon open with low banks',()=>{
 const {terrain}=require('../reel/voxel-world.cjs')
 const boxes=terrain({location:'beach',renderer:'stylized3d',environment:{seed:78}})
 assert.ok(boxes.length>30)
 assert.ok(boxes.every(([x,y,z,w,h])=>h<200&&!(z<0&&Math.abs(x)<500)))
})
