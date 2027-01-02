const test=require('node:test')
const assert=require('node:assert/strict')
const {attach,prepare}=require('../reel/kit.cjs')
test('production rejects render without fresh assistant assets',()=>{
 const old=process.env.REEL_ALLOW_BASIC_VOICE
 delete process.env.REEL_ALLOW_BASIC_VOICE
 try{
  assert.throws(()=>attach({shots:[],duration:15},{prompt:'New story'},false),/fresh assistant-generated/i)
  assert.throws(()=>prepare({shots:[],duration:15,mode:'procedural'},{policy:'fallback',files:[]}),/fallback/i)
 }finally{if(old===undefined)delete process.env.REEL_ALLOW_BASIC_VOICE;else process.env.REEL_ALLOW_BASIC_VOICE=old}
})
test('planning may request assets without storing or reusing any',()=>{
 const story={shots:[],duration:15}
 assert.equal(attach(story,{prompt:'New story'},true),undefined)
 assert.equal(story.media,undefined)
})
test('cross-job speech is never cached or read from previous sessions',async()=>{
 const src=require('node:fs').readFileSync(require.resolve('../api/movie.js'),'utf8')
 assert.match(src,/return async\(_key,load\)=>load\(\)/)
 assert.doesNotMatch(src,/speech\/v2\//)
 assert.match(src,/await render\([\s\S]*?null,update\)/)
})
