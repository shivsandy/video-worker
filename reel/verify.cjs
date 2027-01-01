// Inspect muxed packets with the bundled FFmpeg. No second video encode or
// additional ffprobe binary. Timestamps are in presentation order after sorting.
const {execFile}=require('node:child_process')
const run=require('node:util').promisify(execFile)
const fs=require('node:fs/promises')
function check(ok,reason){
 if(!ok)throw Error('Invalid export: '+reason)
}
function captions(text,seconds,expected){
 const blocks=text.trim()?text.trim().split(/\r?\n\r?\n/):[]
 check(blocks.length===expected,'caption count')
 let end=0
 function ms(value){
  check(/^\d\d:[0-5]\d:[0-5]\d,\d{3}$/.test(value),'caption time')
  const [h,m,s,n]=value.split(/[:,]/).map(Number)
  return ((h*60+m)*60+s)*1000+n
 }
 for(const [i,block] of blocks.entries()){
  const [index,time,...words]=block.split(/\r?\n/)
  check(Number(index)===i+1&&words.join('').trim(),'caption text')
  const span=time.split(' --> ')
  check(span.length===2,'caption range')
  const [a,b]=span.map(ms)
  check(a>=end&&a<b&&b<=seconds*1000,'caption overlap or overflow')
  end=b
 }
 return blocks.length
}
function packets(text,{width,height,fps,duration}){
 const headers=new Map(),video=[],audio=[]
 for(const line of text.trim().split(/\r?\n/)){
  if(line.startsWith('#')){
   const i=line.indexOf(':')
   headers.set(line.slice(1,i),line.slice(i+1).trim())
   continue
  }
  const [track,,pts,len,size]=line.split(',',5).map(Number)
  check((track===0||track===1)&&Number.isSafeInteger(pts)&&len>0&&size>0,'bad packet')
  if(track===0)video.push([pts,len])
  else if(pts>=0)audio.push([pts,len]) // ignore AAC priming
 }
 check(headers.get('codec_id 0')==='h264'&&headers.get('dimensions 0')===width+'x'+height,'video format')
 check(headers.get('codec_id 1')==='aac'&&headers.get('sample_rate 1')==='48000'&&
  headers.get('channel_layout_name 1')==='stereo'&&headers.get('tb 1')==='1/48000','audio format')
 const [num,den]=(headers.get('tb 0')||'').split('/').map(Number)
 const step=den/(num*fps)
 check(video.length===duration*fps&&step>0,'frame count')
 video.sort((a,b)=>a[0]-b[0])
 for(const [i,[pts,len]] of video.entries())check(pts===i*step&&len===step,'video clock')
 let samples=0
 for(const [pts,len] of audio){
  check(pts===samples,'audio gap')
  samples+=len
 }
 check(Math.abs(samples-duration*48000)<1024,'audio duration')
 return {frames:video.length,audio_samples:samples}
}
async function verify(dir,profile,cueCount){
 const {stdout}=await run(require('@ffmpeg-installer/ffmpeg').path,
  ['-v','error','-xerror','-i',dir+'/reel.mp4','-map','0:v:0','-map','0:a:0','-c','copy','-f','framecrc','pipe:1'],
  {maxBuffer:2000000,timeout:18000,windowsHide:true})
 const report=packets(stdout,profile)
 report.captions=captions(await fs.readFile(dir+'/captions.srt','utf8'),profile.duration,cueCount)
 return report
}
module.exports={verify,packets,captions}
