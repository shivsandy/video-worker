const test=require('node:test'),assert=require('node:assert/strict')
const {inspect}=require('../reel/story.cjs')
const {settings,views,stride}=require('../reel/stage.cjs')
const board=inspect('plan_pixel_story',{prompt:'Explain how to bake a cake',duration:36}).storyboard
function frame(changes={},at=2){
 const scenes=structuredClone(board.scenes)
 Object.assign(scenes[0],changes)
 return inspect('preview_scene',{...board,scenes,scene_index:0,at}).png
}
test('distinct deterministic scenery and actor views',()=>{
 assert.equal(frame(),frame())
 assert.equal(new Set(settings.map(location=>frame({location}))).size,settings.length)
 assert.equal(new Set(views.map(view=>frame({view}))).size,views.length)
})
test('interaction changes visible pixels and must name a cast member',()=>{
 const interaction=board.scenes[0].interaction
 assert.equal(interaction.kind,'lift')
 assert.notEqual(frame(),frame({interaction:null}))
 assert.throws(()=>frame({interaction:{...interaction,actor:'unknown'}}),/interaction/)
 assert.ok(frame({camera:'orbit',effects:['sparks','snow','leaves'],transition:'dissolve'}))
})
test('stance foot stays planted during forward travel',()=>{
 for(let i=0;i<20;i++)assert.equal(Math.round(i+stride(i,1)[0]),10)
})
test('cinematic grid is isolated from previews and fills every pixel',()=>{
 const {scene}=require('../reel/procedural.cjs')
 const shot={duration:6,location:'bakery',camera:'portrait',action:'talk',lighting:'fire'}
 const fine=scene({...shot,fineGrid:true}),normal=scene(shot)
 const a=Buffer.alloc(540*960*3,0),b=Buffer.alloc(a.length,255)
 fine(24,a)
 assert.equal(normal(24).length,360*640*3)
 fine(24,b)
 assert.ok(a.equals(b))
 assert.ok(!a.equals(fine(48)))
})
test('pose blends back into the base animation',()=>{
 const keys={keyframes:[{actor:'chef',time:2,angles:Array(8).fill(1)}]}
 assert.notEqual(frame(keys,2),frame({},2))
 assert.equal(frame(keys,3),frame({},3))
})

test('scripted collisions, blocked and missed attacks, persistent damage',()=>{
 const {plan}=require('../reel/plan.cjs')
 const characters=[{id:'a',style:'power'},{id:'b',style:'swift'}]
 const moves=['punch','kick','grab','throw','airkick'].map((action,i)=>({action,actor:'a',target:'b',at:i*2,duration:2}))
 moves[0].defense='block';moves[1].defense='dodge'
 const [fight,next]=plan({characters,duration:15,mode:'procedural',shots:[{location:'city',duration:10,moves,action:'standoff'},{location:'city',duration:5}]}).shots
 assert.deepEqual(fight.contacts.map(e=>e.at),[1,5,7,9])
 assert.equal(fight.contacts[0].blocked,true)
 assert.equal(next.wear.b,3);assert.equal(next.ruins,true)
 const {staging}=require('../reel/motion.cjs')
 assert.ok(staging(fight,7.3,2)[1].y<450)
 assert.ok(staging(fight,9,2)[0].y<460)
})
test('sprite sheet validation and deterministic rendering',()=>{
 const {PNG}=require('pngjs')
 const sheet=new PNG({width:256,height:128})
 sheet.data.fill(255)
 const sprite=PNG.sync.write(sheet).toString('base64')
 const b=structuredClone(board)
 b.characters[0].sprite=sprite
 const preview=()=>inspect('preview_scene',{...b,scene_index:0,at:2}).png
 assert.notEqual(preview(),frame())
 b.characters[0].sprite='!!!!';assert.throws(preview,/sprite/)
})
