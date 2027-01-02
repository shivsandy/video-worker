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
