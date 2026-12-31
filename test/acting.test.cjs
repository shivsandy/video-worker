const test=require('node:test')
const assert=require('node:assert/strict')
const {plan}=require('../reel/plan.cjs')
const {staging,impactTimes}=require('../reel/motion.cjs')
const {body}=require('../reel/acting.cjs')
const {exchange}=require('../reel/choreography.cjs')
const {debris}=require('../reel/physics.cjs')
const characters=[{id:'a',style:'power',ability:'electric',accessory:'cape'},{id:'b',style:'swift'}]
const build=(options,cast=characters)=>plan({characters:cast,duration:15,mode:'procedural',shots:[
 {location:'city',action:'standoff',duration:10,...options},
 {location:'city',duration:5,action:'recover',props:[{id:'book',x:234,y:500}]}]}).shots
const move={actor:'a',target:'b',action:'punch',at:0,duration:2}
test('counterattack is inside its slot, evasion misses, impact freezes then releases',()=>{
 const [shot]=build({moves:[{...move,defense:'counter'}]})
 assert.equal(shot.moves[1].action,'kick')
 assert.equal(shot.moves[1].actor,'b')
 assert.deepEqual(impactTimes(shot),[1.5])
 assert.equal(staging(shot,1.5,2)[1].x,staging(shot,1.55,2)[1].x)
 assert.ok(staging(shot,1.72,2)[0].hit>0)
 assert.throws(()=>build({moves:[{...move,defense:'counter',duration:.5}]}))
})
test('single action strikes once and only nearby props stay broken',()=>{
 const [shot,next]=build({action:'finisher',props:[{id:'book',x:234,y:500},{id:'book',x:40,y:500}]})
 assert.deepEqual(impactTimes(shot),[5])
 assert.equal(shot.contacts[0].ability,'electric')
 assert.equal(shot.props[0].brokenAt,5)
 assert.equal(shot.props[1].brokenAt,undefined)
 assert.equal(next.props[0].brokenAt,0)
 assert.equal(next.wear.b,1)
})
test('generate bounded style-aware exchanges for different durations',()=>{
 for(const d of [2,6,10,12,15,30]){
  const list=exchange(characters,d,true,true)
  assert.equal(list.at(-1).action,'finisher')
  assert.ok(list.every((m,i)=>m.duration+m.at<=(list[i+1]?.at??d)))
  assert.equal(exchange([...characters].reverse(),d,false,false)[0].action,'kick')
 }
})
test('pose samples are repeatable and jump has one apex',()=>{
 for(const action of ['sprint','turn','sit','stand','gesture','land','fly','knockback','recover','jump']){
  const [shot]=build({action,expression:'confused'})
  const sample=t=>body(staging(shot,t,2)[0],t,42,'confused')
  assert.deepEqual(sample(5),sample(5))
  assert.ok(Object.values(sample(5)).every(Number.isFinite))
  if(action==='jump')assert.ok(sample(5).rise>sample(1).rise&&sample(5).rise>sample(9).rise)
 }
 assert.equal(debris(180,478,2,2)[1],500)
})
test('reference rig samples opaque regions once and respects explicit colors',()=>{
 const {PNG}=require('pngjs'),png=new PNG({width:256,height:128})
 for(let y=0;y<80;y++)for(let x=21;x<44;x++)png.data.writeUInt32BE(y<16?0x123456ff:y<36?0xfedcbaff:0xaabbccff,4*(y*256+x))
 const sprite=PNG.sync.write(png).toString('base64')
 const [shot,next]=build({},[{id:'a',sprite,spriteMode:'rig',outfit:'#ffffff'}])
 const actor=shot.cast[0]
 assert.equal(actor.hair,'#123456')
 assert.equal(actor.skin,'#fedcba')
 assert.equal(actor.outfit,'#ffffff')
 assert.equal(actor.sprite,undefined)
 assert.equal(actor,next.cast[0])
 assert.throws(()=>build({},[{id:'a',spriteMode:'rig'}]))
})
test('decimal move boundaries allow roundoff, never real overlap',()=>{
 build({moves:[{...move,duration:2.4},{...move,at:2.4,duration:1.4},{...move,at:3.8}]})
 assert.throws(()=>build({moves:[move,{...move,at:1.99}]}))
})
test('listeners rest and a seated actor stays seated until standing',()=>{
 const [group]=build({action:'gesture'})
 assert.deepEqual(staging(group,1,2).map(p=>p.action),['gesture','idle'])
 const [shot]=build({moves:[{actor:'a',action:'sit',at:0,duration:2},{actor:'a',action:'stand',at:4,duration:2}]})
 const sample=t=>body(staging(shot,t,2)[0],t,42,'neutral').seat
 assert.equal(sample(3),1)
 assert.equal(sample(5),.5)
 assert.equal(sample(7),0)
})
test('duel framing includes tilted heads throughout a throw',()=>{
 const {frameDuel}=require('../reel/acting.cjs')
 const [shot]=build({moves:[{...move,action:'throw'}]})
 for(let f=0;f<60;f++){
  const people=staging(shot,f/30,2)
  const {zoom,center}=frameDuel(people)
  for(const p of people)assert.ok(Math.abs(p.x+(p.tilt||0)-center)+21<=180/zoom)
 }
})
test('stage marks persist by identity through cuts, but reset at new locations',()=>{
 const shots=plan({characters,duration:15,mode:'procedural',shots:[
  {duration:5,location:'city',action:'idle',moves:[{actor:'a',action:'walk',toX:164,at:0,duration:2},{actor:'b',action:'sit',at:2,duration:1}]},
  {duration:5,location:'city',characters:['b','a'],action:'talk'},
  {duration:5,location:'room',action:'talk'}]}).shots
 assert.equal(staging(shots[0],4,2)[0].x,164)
 assert.equal(staging(shots[0],1,2)[0].x,138)
 const next=staging(shots[1],0,2)
 assert.equal(next[1].x,164)
 assert.equal(next[1].side,1)
 assert.equal(next[0].seated,true)
 assert.equal(staging(shots[2],0,2)[0].x,112)
})
test('reject invalid stage destinations and crossings',()=>{
 for(const toX of [-1,NaN,'55',210,300,355])assert.throws(()=>build({moves:[{actor:'a',action:'run',at:0,duration:2,toX}]}))
 assert.throws(()=>build({moves:[{...move,toX:90}]}))
})
test('linked throws retain grip across the boundary including after serialization',()=>{
 const [shot]=build({moves:[{...move,action:'grab'},{...move,at:2,action:'throw'}]})
 const before=staging(shot,1.999,2)[0],after=staging(JSON.parse(JSON.stringify(shot)),2,2)[0]
 assert.ok(Math.abs(before.x-after.x)<.01)
 assert.equal(before.pin.weight,1)
 assert.equal(after.pin.weight,1)
 assert.ok(Math.abs(before.pin.point[0]-after.pin.point[0])<.01)
 const [miss]=build({moves:[{...move,action:'grab',defense:'dodge'},{...move,at:2,action:'throw'}]})
 assert.equal(miss.moves[1].fromGrip,undefined)
})
test('blocking and contacts use marks after travel and reordered cast',()=>{
 const [shot]=build({moves:[{actor:'b',action:'walk',toX:202,at:0,duration:2},{...move,at:2,defense:'block'}]})
 const [a,b]=staging(shot,3,2)
 assert.equal(shot.moves[1].opponent,202)
 assert.equal(shot.contacts.length,1)
 assert.deepEqual(a.pin.point,b.pin.point)
 assert.equal(a.pin.weight,1)
 assert.equal(staging(shot,6,2)[1].x,202)
})
test('layered reference retains crown and chest pixels through a render and cache reload',()=>{
 const {PNG}=require('pngjs'),ref=require('../reel/reference.cjs')
 const sheet=new PNG({width:256,height:128})
 for(const y of [6,48])sheet.data.writeUInt32BE(0xe712baff,(y*256+30)*4)
 const sprite=PNG.sync.write(sheet).toString('base64')
 const [shot]=build({action:'gesture',camera:'static'},[{id:'a',sprite,spriteMode:'layered'}])
 const ch=shot.cast[0],art=ref.layers(ch)
 assert.equal(art.crown.length,1)
 assert.equal(art.chest.length,1)
 assert.equal(art,ref.layers(ch))
 const {scene}=require('../reel/procedural.cjs')
 const frame=scene(shot)(18)
 assert.ok(frame.includes(Buffer.from([231,18,186])))
 assert.deepEqual(scene(JSON.parse(JSON.stringify(shot)))(18),frame)
})
test('throw impact, prop break, damage marks and landing sound share the grounded pose',()=>{
 const [shot,next]=build({moves:[{...move,action:'grab'},{...move,action:'throw',at:2}],
  props:[{id:'book',x:296,y:500},{id:'book',x:200,y:500}]})
 const [hit]=shot.impacts
 assert.ok(hit.landing&&hit.at>3.68&&hit.at<4)
 assert.deepEqual(impactTimes(shot),[hit.at])
 assert.ok(staging(shot,hit.at-.1,2)[1].y<500)
 const b=staging(shot,hit.at,2)[1]
 assert.ok(Math.abs(b.y-500)<1e-5&&Math.abs(b.x-hit.point[0])<1e-5)
 assert.equal(shot.props[0].brokenAt,hit.at)
 assert.equal(shot.props[1].brokenAt,undefined)
 assert.deepEqual(next.cracks,[hit.point[0]])
 assert.ok(require('../reel/stereo.cjs').events(shot).some(([t,k])=>k==='land'&&t===hit.at))
})
test('guarded and evaded throws cause no debris, landing or persistent cracks',()=>{
 for(const defense of ['block','dodge']){
  const [shot,next]=build({moves:[{...move,action:'throw',defense}]})
  assert.equal(next.ruins,false)
  assert.equal(shot.impacts.length,defense==='block'?1:0)
  assert.ok(!require('../reel/stereo.cjs').events(shot).some(([,k])=>['land','debris'].includes(k)))
 }
})
test('combat review follows the compiled counter and uses scene-local time',()=>{
 const [shot]=build({moves:[{...move,defense:'counter'}]})
 const rows=require('../reel/choreography.cjs').review([shot])
 assert.deepEqual(rows.map(m=>[m.actor,m.outcome,m.at]),[['a','dodged',.5],['b','hit',1.5]])
})
test('generated grips always lead directly to a throw before the finisher',()=>{
 for(const seconds of [2,5,9,15,30,60,90]){
  const list=exchange(characters,seconds,true,false)
  if(seconds>=5)assert.ok(list.some(m=>m.action==='grab'))
  for(const [i,m] of list.entries())if(m.action==='grab'){
   assert.equal(list[i+1].action,'throw')
   assert.equal(list[i+1].actor,m.actor)
   assert.ok(Math.abs(m.at+m.duration-list[i+1].at)<1e-8)
  }
 }
})
