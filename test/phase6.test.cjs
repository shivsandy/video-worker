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
