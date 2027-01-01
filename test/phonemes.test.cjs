const test=require('node:test')
const assert=require('node:assert/strict')
const {timeline}=require('../reel/kokoro.cjs')
const {align,words}=require('../reel/alignment.cjs')
const {direct}=require('../reel/direction.cjs')
const {score,perform}=require('../reel/performance.cjs')
const {mouthFrames}=require('../reel/dialogue.cjs')
test('Kokoro alignment respects padding, spaces, long vowels and tempo',()=>{
 const phones=timeline(['m','i','ː',' ','f'],[1,1,1,1,1,1,1],.7)
 const at=align(phones,2)
 assert.deepEqual([.01,.06,.13,.16,.21,.27,.33].map(at),['closed','closed','wide','wide','closed','teeth','closed'])
 assert.equal(words(phones,'me first').length,2)
 assert.deepEqual(words(phones,'only'),[])
 assert.throws(()=>timeline(['b'],[1,0,1],1))
 assert.throws(()=>align([{start:.2,end:.1}],1))
})
test('phoneme timing overrides spelling and silence closes the mouth',()=>{
 const speech=Buffer.alloc(48000*4)
 for(let i=0;i<24000;i++)speech.writeFloatLE(.2,i*4)
 const frames=mouthFrames('aaa',[],speech,1,1,'b',[0],timeline(['m','u','f'],[1,1,1,1,1],1))
 assert.equal(frames[6].shape,'closed')
 assert.equal(frames[10].shape,'round')
 assert.equal(frames[16].open,0)
 assert.ok(frames.every(f=>f.speaker==='b'))
})
test('explicit neutral suppresses inference, expressive delivery preserves text',()=>{
 const line={subtitle:'Sorry I missed you.',delivery:'neutral'}
 assert.equal(direct({},line).delivery,'neutral')
 const sample=d=>{const b=Buffer.alloc(400);for(let i=0;i<400;i+=4)b.writeFloatLE(.1,i);perform(b,{delivery:d});return b}
 const voices=Object.keys(require('../reel/direction.cjs').directions)
 assert.equal(new Set(voices.map(v=>sample(v).toString('hex'))).size,voices.length)
 for(const delivery of voices)assert.deepEqual(score({...line,delivery}).match(/\w+/g),line.subtitle.match(/\w+/g))
})
test('strict mode cannot silently use external dialogue synthesis',async t=>{
 const {narrate}=require('../reel/speech.cjs'),worker=require('../reel/kokoro.cjs')
 t.mock.method(worker,'batch',async()=>{throw Error('fixture')})
 const previous=process.env.VERCEL
 try{
  process.env.VERCEL='1'
  await assert.rejects(narrate({speech_engine:'kokoro',shots:[{subtitle:'hello'}]}),/Kokoro unavailable/)
 }finally{if(previous===undefined)delete process.env.VERCEL;else process.env.VERCEL=previous}
})
test('reject unknown providers and graph variants',()=>{
 assert.throws(()=>require('../reel/plan.cjs').plan({speech_engine:'other'}),/speech/)
 assert.throws(()=>require('../reel/weights.cjs').timedGraph(Buffer.alloc(20)),/duration/)
})
test('strict local providers never silently route through another engine',async t=>{
 const {narrate}=require('../reel/speech.cjs')
 const env=process.env
 t.after(()=>{process.env=env})
 process.env={REEL_OFFLINE:'1',REEL_ALLOW_BASIC_VOICE:'1'}
 const shots=[{subtitle:'Stay here.'}]
 await assert.rejects(narrate({shots,speech_engine:'kokoro'}),/KOKORO_DIR/)
 await assert.rejects(narrate({shots,speech_engine:'edge'}),/network/)
 process.env.KOKORO_DIR='fixture'
 process.env.PIPER_BIN='fixture'
 t.mock.method(require('../reel/neural.cjs'),'batch',()=>{throw Error('missing weights')})
 await assert.rejects(narrate({shots,speech_engine:'kokoro'}),/missing weights/)
})
test('voice alias reserves its actual bank during automatic casting',()=>{
 const cast=require('../reel/voices.cjs').assign([{id:'one',voice:'en-US-DavisNeural'},{id:'two',voice:'en-US-GuyNeural'},{id:'three'}])
 assert.equal(cast[0].voice,'en-US-DavisNeural')
 assert.equal(cast[2].voice,'en-US-JennyNeural')
})
test('visemes use output frame windows and close after fitted speech',()=>{
 const speech=Buffer.alloc(48000*4)
 for(let i=0;i<24000;i++)speech.writeFloatLE(.2,i*4)
 for(const fps of [12,24,30]){
  const frames=mouthFrames('ah',[],speech,1,1,'a',[0],undefined,fps,.001)
  assert.equal(frames.length,fps)
  assert.ok(frames[fps/2-1].open>0)
  assert.ok(frames.slice(fps/2).every(f=>f.shape==='closed'))
 }
})
test('line progress reaches the mixer without changing the selected voice engine',async t=>{
 const env=process.env
 process.env={...env,VERCEL:'1'}
 t.after(()=>{process.env=env})
 const calls=[]
 t.mock.method(require('../reel/kokoro.cjs'),'batch',async(lines,dir,onLine)=>{
  await onLine(1,lines.length);await onLine(2,lines.length);return []
 })
 await require('../reel/speech.cjs').narrate({speech_engine:'kokoro',shots:[{subtitle:'Hi.'},{subtitle:'Hey.'}]},null,undefined,(...v)=>calls.push(v))
 assert.deepEqual(calls,[[1,2],[2,2]])
})
