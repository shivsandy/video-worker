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
