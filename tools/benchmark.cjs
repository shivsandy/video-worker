// Deterministic, offline 15-second encoding benchmark. No Blob or speech requests.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {plan}=require('../reel/plan.cjs')
const {render}=require('../reel/encode.cjs')
const speech=require('../reel/speech.cjs')
speech.narrate=async()=>[]
async function bench(quality){
 const story=plan({mode:'procedural',duration:15,shots:[
  {duration:5,location:'city',action:'walk',subtitle:'A short walk.'},
  {duration:5,location:'room',action:'talk',subtitle:'A meeting.'},
  {duration:5,location:'forest',action:'run',subtitle:'Home again.'}]})
 story.quality=quality
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bench-'))
 try{
  let frames=0
  const start=performance.now()
  await render(story,dir,async n=>{frames=n})
  const ms=Math.round(performance.now()-start)
  const file=path.join(dir,'reel.mp4')
  const {streams}=JSON.parse(execFileSync(require('@ffprobe-installer/ffprobe').path,['-v','error','-show_entries','stream=codec_name,nb_frames,width,height,duration,r_frame_rate','-of','json',file]))
  console.log(JSON.stringify({quality,ms,frames,bytes:fs.statSync(file).size,streams}))
  const v=streams.find(s=>s.codec_name==='h264')
  const [w,h,fps]={preview:[360,640,12],standard:[720,1280,24],cinematic:[1080,1920,30]}[quality]
  if(v.width!==w||v.height!==h||Number(v.duration)!==15||Number(v.nb_frames)!==fps*15||frames!==fps*15||!streams.some(s=>s.codec_name==='aac'))throw Error('Unexpected media properties')
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
;(async()=>{for(const q of process.argv.length>2?process.argv.slice(2):['preview','standard','cinematic'])await bench(q)})()
