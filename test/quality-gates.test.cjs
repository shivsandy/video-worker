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

test('dialogue cannot finish beyond its scene, including fractional seconds',()=>{
 const invalid=preflight({duration:15,shots:[{start:0,duration:15,dialogue:[{at:14.5,duration:1,text:'Too late'}]}]})
 assert.equal(invalid.passed,false)
 assert.match(invalid.issues.join(' '),/dialogue outside/)
 const valid=preflight({duration:15,shots:[{start:0,duration:15,dialogue:[{at:13.5,duration:1.5,text:'On time'}]}]})
 assert.equal(valid.passed,true)
})
test('postflight is invoked before publishing a video',()=>{
 const fs=require('node:fs')
 const worker=fs.readFileSync(require.resolve('../api/movie.js'),'utf8')
 const verify=worker.indexOf('quality-gates.cjs')
 const upload=worker.indexOf("await upload(prefix+'.mp4'")
 assert.ok(verify>0&&upload>verify)
})
