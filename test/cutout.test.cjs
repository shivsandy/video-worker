const test=require('node:test'),assert=require('node:assert/strict')
const {PNG}=require('pngjs')
const {plan,InputError}=require('../reel/plan.cjs')
const {extract,bone}=require('../reel/cutout.cjs')
const {joints}=require('../reel/reference.cjs')
const {interpolate}=require('../reel/motion.cjs')
function costume(){
 const png=new PNG({width:80,height:144})
 function box(x,y,w,h,c){
  for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++)png.data.writeUInt32BE(c*256+255,4*((j+8)*80+i+8))
 }
 box(18,0,28,30,0xbd794d);box(16,0,32,11,0x241640);box(19,2,26,4,0xeaa234)
 box(14,30,36,45,0x16698a);box(14,51,36,4,0x072c46)
 box(28,36,8,11,0xfadc29);box(24,39,16,5,0xfadc29)
 for(const x of [0,52]){
  box(x,30,12,21,0x8e2d52);box(x,51,12,18,0x1c3850)
  box(x,59,12,4,0xff9d11);box(x,69,12,6,0x742c33)
 }
 for(const x of [10,36]){
  box(x,75,18,45,0x162f52);box(x,96,18,7,0x3d93b2);box(x,120,18,8,0xc9603a)
 }
 return PNG.sync.write(png).toString('base64')
}
const actor={id:'sky',spriteMode:'cutout',sprite:costume()}
const key=(time,part='leftArm',easing='smooth')=>({actor:'sky',part,time,easing,angles:[-.5,-.2,.5,.2,0,0,0,0]})
const make=(ch=actor,keys=[])=>plan({mode:'procedural',duration:15,characters:[ch],shots:[
 {location:'city',duration:5,action:'walk',keyframes:keys},
 {location:'room',duration:10,action:'talk'}]})
test('transparent single pose survives cuts, recovers from JSON and keeps independent limb details',()=>{
 const {shots}=make(),ch=shots[0].cast[0]
 assert.equal(ch,shots[1].cast[0])
 assert.equal(ch.skin,'#bd794d')
 assert.equal(ch.outfit,'#16698a')
 const rig=extract(ch)
 assert.equal(rig,extract(ch))
 assert.ok(rig.limbs[0][1].some(r=>r[3]===0xff9d11))
 assert.ok(rig.gloves[0].some(r=>r[3]===0x742c33))
 assert.ok(rig.boots[1].some(r=>r[3]===0xc9603a))
 assert.equal(make({...actor,hair:'#abcdef'}).shots[0].cast[0].hair,'#abcdef')
 const {scene}=require('../reel/procedural.cjs')
 for(const shot of shots){
  const f=scene(shot)(24)
  assert.deepEqual(f,scene(JSON.parse(JSON.stringify(shot)))(24))
  for(const color of ['fadc29','ff9d11','c9603a'])assert.ok(f.includes(Buffer.from(color,'hex')),color)
 }
})
test('reject damaged, oversized and empty artwork before rendering',()=>{
 const empty=new PNG({width:80,height:144})
 for(const sprite of ['a','a'.repeat(65537),PNG.sync.write(empty).toString('base64')])assert.throws(()=>make({...actor,sprite}),InputError)
})
test('horizontal arm samples texture along the elbow axis',()=>{
 const marks=[]
 bone(null,[[0,12,1,33]],[20,60],[44,60],(_,x,y)=>marks.push([x,y]))
 assert.deepEqual(marks,[[32,60]])
})
test('simultaneous independent tracks, shortest angle, linear and held poses',()=>{
 const a=key(0,'leftArm','hold'),b=key(2),c=key(0,'rightLeg','linear')
 b.angles[0]=1
 const s=make(actor,[a,c,b]).shots[0]
 assert.deepEqual(joints(s,'sky').map(k=>k.length),[2,0,0,1])
 assert.equal(interpolate([a,b],1)[0],-.5)
 assert.equal(interpolate([a,b],2)[0],1)
 assert.equal(interpolate([c,b],.5)[0],-.125)
 a.angles[0]=3;b.angles[0]=-3;a.easing='smooth'
 assert.ok(Math.abs(interpolate([a,b],1)[0]-Math.PI)<1e-7)
 for(const keys of [[a,key(0,'arms')],[key(0,'nose')],[key(0,'arms','bad')]])assert.throws(()=>make(actor,keys),InputError)
})
test('preview and storyboard validation accept cutouts without dropping their source',()=>{
 const {inspect}=require('../reel/story.cjs')
 const args={prompt:'A courier waves',mode:'procedural',duration:15,characters:[actor],scenes:[{duration:15,location:'city',action:'idle',keyframes:[key(1)]}]}
 assert.equal(inspect('validate_storyboard',args).storyboard.characters[0].sprite,actor.sprite)
 assert.equal(PNG.sync.read(Buffer.from(inspect('preview_scene',args).png,'base64')).width,360)
})

test('assistant views produce voxel runs and share one queued sprite across shots',()=>{
 const {attach,pack,restore}=require('../reel/kit.cjs')
 const story=plan({prompt:'A walk',mode:'procedural',duration:15,characters:[{id:'sky'}],shots:[{location:'room',action:'walk',duration:8},{location:'room',action:'walk',duration:7}]})
 const kit={files:['front','side','back'].map(view=>({kind:'character',subject:'sky',view,data:costume()}))}
 const receipt=attach(story,{asset_kit:kit,prompt:'A walk'},true)
 assert.ok(receipt.models[0].spans.length>100)
 assert.equal(receipt.requests.find(r=>r.kind==='character').state,'supplied')
 const copy=JSON.parse(JSON.stringify(pack(story)))
 assert.equal(copy.sprites.length,1)
 restore(copy)
 for(const shot of copy.shots)assert.equal(shot.cast[0].sprite,actor.sprite)
})
