const test=require('node:test'),assert=require('node:assert/strict')
const {packets,captions}=require('../reel/verify.cjs')
const profile={width:360,height:640,fps:12,duration:1}
const data=['#codec_id 0: h264','#dimensions 0: 360x640','#tb 0: 1/12000',
 '#codec_id 1: aac','#sample_rate 1: 48000','#channel_layout_name 1: stereo','#tb 1: 1/48000',
 ...Array.from({length:12},(_,i)=>'0,0,'+((11-i)*1000)+',1000,123,crc'),
 '1,0,-1024,1024,123,crc','1,0,0,24000,123,crc','1,0,24000,24000,123,crc'].join('\n')
test('mux checks accept reordered video and AAC priming, reject corrupt clocks and formats',()=>{
 assert.deepEqual(packets(data,profile),{frames:12,audio_samples:48000})
 for(const [a,b] of [['11000','10000'],['stereo','mono'],['360x640','720x1280'],['h264','vp9'],['24000,24000','24001,24000'],['24000,24000','24000,18000']]){
  assert.throws(()=>packets(data.replace(a,b),profile),/Invalid export/)
 }
})
test('caption checks enforce count, order and duration including silent scenes',()=>{
 const s='1\n00:00:00,050 --> 00:00:01,000\nA\n\n2\n00:00:01,000 --> 00:00:02,000\nB'
 assert.equal(captions(s,2,2),2)
 assert.equal(captions('\n',2,0),0)
 assert.throws(()=>captions(s,2,1))
 assert.throws(()=>captions(s,1,2))
 assert.throws(()=>captions(s.replace('01,000','01,010'),2,2))
})
test('reaction follows the next speaker and avoids returning to a silent speaker',()=>{
 const cast=['a','b','c'].map(id=>({id})),people=cast.map((_,i)=>({x:80+i*100,y:500}))
 const shot={camera:'directed',start:10,duration:10,action:'talk',dialogue:[{speaker:'a',at:0,duration:6}],
  spans:[{speaker:'a',at:0,duration:1},{speaker:'c',at:6,duration:1}]}
 const frame=t=>require('../reel/director.cjs').coverage(shot,t,people,cast)
 assert.equal(frame(2).subject,2)
 assert.equal(frame(5).mode,'wide')
 assert.equal(frame(7.2).subject,0)
})
test('prompt planning carries strict voice choice and rejects unknown providers',()=>{
 const draft=speech_engine=>require('../reel/story.cjs').inspect('plan_pixel_story',{prompt:'Two friends talk about moving away.',duration:30,speech_engine})
 assert.equal(draft('kokoro').storyboard.speech_engine,'kokoro')
 assert.throws(()=>draft('other'),/kokoro/)
})
