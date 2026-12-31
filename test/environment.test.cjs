const test=require('node:test'),assert=require('node:assert/strict')
const {plan,InputError}=require('../reel/plan.cjs')
const {inspect}=require('../reel/story.cjs')
const world=require('../reel/environment.cjs')
const {scene}=require('../reel/procedural.cjs')
const {events}=require('../reel/stereo.cjs')
const base={duration:5,location:'harbor',camera:'static',action:'idle'}
const cue={actor:'kai',at:2,kind:'lamp'}
const shots=(...edits)=>plan({duration:15,mode:'procedural',characters:[{id:'kai'}],shots:[0,1,2].map(i=>({...base,...edits[i]}))}).shots
test('switch, hand, sound and gradual lighting share a timeline and persist across cuts',()=>{
 const [a,b,c]=shots({environment:{switch:cue,lightingEnd:'night'}},{},{environment:{switch:cue}})
 assert.equal(world.state(a.fixtures[0],1),0)
 assert.equal(world.state(a.fixtures[0],3),1)
 assert.equal(world.reach(a,'kai',2,180,1),1)
 assert.deepEqual(events(a),[[2,'lamp']])
 assert.equal(b.lighting,'night')
 assert.equal(world.state(b.fixtures[0],0),1)
 assert.deepEqual(events(b),[])
 assert.equal(world.state(c.fixtures[0],3),0)
 assert.deepEqual(scene(a)(70),scene(JSON.parse(JSON.stringify(a)))(70))
})
test('per-location seed isolates gates and rejects impossible presses',()=>{
 const [a,b,c]=shots({environment:{switch:{...cue,kind:'gate'}}},{environment:{seed:1}},{location:'river'})
 assert.equal(world.state(a.fixtures[0],2.24).toFixed(2),'0.50')
 assert.equal(b.fixtures,undefined);assert.equal(c.fixtures,undefined)
 for(const environment of [{wind:2},{seed:1.5},{intensity:-1},{lightingEnd:'invalid'},{switch:{...cue,at:5}},{switch:{...cue,actor:'ghost'}},{switch:{...cue,kind:'x'}}])
  assert.throws(()=>shots({environment}),InputError)
 assert.throws(()=>shots({action:'run',environment:{switch:cue}}),InputError)
})
test('water and weather are seekable across cuts, seed and wind alter rendered frames',()=>{
 const opts={action:'landscape',effects:['rain'],environment:{wind:-.5,seed:12}}
 const [a,b,c]=shots(opts,opts,{...opts,environment:{seed:11,wind:1}})
 const f=scene(a)
 assert.ok(f(120).equals(scene(b)(0)))
 assert.ok(!f(25).equals(f(72)))
 assert.ok(!f(0).equals(scene({...c,start:0})(0)))
 assert.ok(f(25).equals(scene(a)(25)))
})
test('prompt planning recognizes wind and downpour',()=>{
 const story=inspect('plan_pixel_story',{duration:30,prompt:'Two friends talking by a waterfall in a windy downpour.'}).storyboard
 const s=story.scenes[0]
 assert.equal(s.location,'waterfall');assert.equal(s.environment.wind,.85)
 assert.equal(s.environment.intensity,1.75);assert.ok(s.effects.includes('rain'))
})
test('establishing view shows dormant fixture before an actor turns it on',()=>{
 const [first,second]=shots({},{environment:{switch:cue}})
 assert.equal(first.fixtures[0].x,second.fixtures[0].x)
 assert.equal(world.state(first.fixtures[0],4),0)
 assert.equal(world.state(second.fixtures[0],4),1)
 assert.deepEqual(events(first),[])
})
test('simple location brief carries wind, night and precipitation to a procedural shot',()=>{
 const {storyboard}=inspect('plan_pixel_story',{duration:15,prompt:'A windy canyon at night in heavy rain.'})
 const [shot]=storyboard.scenes
 assert.equal(shot.location,'canyon')
 assert.equal(shot.lighting,'night')
 assert.deepEqual(shot.effects,['rain'])
 assert.equal(shot.environment.intensity,1.75)
})
