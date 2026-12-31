const test=require('node:test'),assert=require('node:assert/strict')
const {sample,contacts}=require('../reel/gait.cjs')
const {plan}=require('../reel/plan.cjs')
const {staging}=require('../reel/motion.cjs')
const {speechWeight,body}=require('../reel/acting.cjs')
const {steps}=require('../reel/sound.cjs')
const build=m=>plan({mode:'procedural',duration:15,characters:[{id:'a'}],shots:[
 {duration:15,action:'idle',location:'city',moves:[{actor:'a',action:'walk',at:1,duration:3,toX:260,...m}]}]}).shots[0]
test('forward and reverse steps lock the support ankle and settle both feet',()=>{
 for(const to of [48,180,181,257,310])for(const stride of ['short','regular','long']){
  const key={from:180,to,stride,at:1,duration:3}
  let prior
  const samples=60*(contacts(key).length||1)
  for(let i=0;i<=samples;i++){
   const x=180+(to-180)*i/samples
   const {feet}=sample(key,x)
   assert.ok(feet.some(f=>f[1]===0))
   if(prior)assert.ok(feet.some(([dx,dy],j)=>dy<1e-8&&prior[j][1]<1e-8&&Math.abs(x+dx-prior[j][0])<1e-7))
   prior=feet.map(([dx,dy])=>[x+dx,dy])
   if(!i||i===samples)for(const f of feet)assert.ok(Math.hypot(...f)<1e-8)
  }
 }
})
test('cadence matches visible landings, neutral holds and serialized previews',()=>{
 for(const stride of ['short','regular','long']){
  const shot=build({stride}),key=shot.marks[0].keys[0]
  assert.deepEqual(steps(shot),contacts(key))
  for(const t of steps(shot).slice(0,-1)){
   const p=staging(shot,t,1)[0]
   assert.ok(p.gait.feet.every(f=>f[1]<.001))
   assert.deepEqual(staging(JSON.parse(JSON.stringify(shot)),t,1)[0],p)
  }
  assert.equal(staging(shot,5,1)[0].action,'idle')
  assert.equal(staging(shot,5,1)[0].x,260)
 }
 assert.ok(steps(build({stride:'short'})).length>steps(build({stride:'long'})).length)
 assert.throws(()=>build({stride:'bad'}),/stride/)
 assert.throws(()=>build({stride:'short',action:'jump',toX:undefined}),/stride/)
})
test('jump loads, lifts knees, compresses and recovers',()=>{
 const at=phase=>body({phase,action:'jump',side:1},phase,1,'neutral')
 assert.ok(at(.07).drop>0&&at(.07).rise===0)
 assert.ok(at(.5).tuck>.99&&at(.5).rise>60)
 assert.ok(at(.92).drop>10&&at(.92).rise===0)
 assert.ok(at(1).drop<1e-8)
})
test('fitted speech eases gestures only for the active actor',()=>{
 const shot={visemes:Array.from({length:40},(_,i)=>({active:i>=10&&i<25,speaker:'a'}))}
 const weight=f=>speechWeight(shot,'a',0,f/24)
 assert.ok(weight(5)===0&&weight(9)>0&&weight(10)<1&&weight(15)>.99&&weight(26)>0&&weight(29)===0)
 assert.equal(speechWeight(shot,'b',1,15/24),0)
})
test('jump impact follows touchdown before knee compression',()=>{
 const {events}=require('../reel/stereo.cjs')
 const [[at,type]]=events({moves:[{at:1,action:'jump',duration:2}]})
 assert.equal(type,'land')
 assert.ok(Math.abs(at-2.68)<1e-7)
})
test('grounded strike steps in and settles at contact and recovery',()=>{
 const [shot]=plan({mode:'procedural',duration:15,characters:[{id:'a'},{id:'b'}],shots:[
  {duration:15,action:'standoff',location:'city',moves:[{actor:'a',target:'b',action:'punch',at:1,duration:2}]}]}).shots
 const at=t=>staging(shot,t,2)[0]
 assert.ok(at(1.7).gait.feet.some(f=>f[1]>0))
 for(const t of [1,2,2.99999])for(const f of at(t).gait.feet)assert.ok(Math.hypot(...f)<.001)
 assert.equal(at(3).x,at(1).x)
})
