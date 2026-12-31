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
