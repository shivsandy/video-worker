const test=require('node:test')
const assert=require('node:assert/strict')
const {preflight,postflight}=require('../reel/quality-gates.cjs')
test('preflight rejects timing gaps and missing spoken text',()=>{
 const report=preflight({duration:6,shots:[{duration:3,start:0,dialogue:[{at:1,text:'Hi'}]},{duration:3,start:4,dialogue:[{at:4,text:''}]}]})
 assert.equal(report.passed,false)
 assert.match(report.issues.join(' '),/gap/)
 assert.match(report.issues.join(' '),/empty dialogue/)
})
test('preflight allows silent captioned shots',()=>{
 const report=preflight({duration:5,shots:[{duration:5,start:0,subtitle:'A quiet sunrise.'}]})
 assert.equal(report.passed,true)
})
test('postflight rejects invalid frame, audio and caption counts',()=>{
 const story={duration:15,quality:'preview',captionCount:2}
 const fail=postflight(story,{frames:1,audio_samples:10,captions:0},5)
 assert.equal(fail.passed,false)
 assert.equal(fail.issues.length,4)
 const ok=postflight(story,{frames:180,audio_samples:720000,captions:2},4000)
 assert.equal(ok.passed,true)
})
