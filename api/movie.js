const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const crypto=require('node:crypto')
const {put}=require('@vercel/blob')
const {render,places}=require('../reel/encode.cjs')
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST'||!process.env.WORKER_SECRET||req.headers.authorization!=='Bearer '+process.env.WORKER_SECRET)return res.status(401).end()
 const {story,art={}}=req.body||{}
 let cursor=0
 if(!Array.isArray(story?.shots)||story.shots.length>18||!Number.isInteger(story.duration)||story.duration<15||story.duration>60||story.shots.some(s=>{
  if(!s||s.start!==cursor||!Number.isInteger(s.duration)||s.duration<2||typeof s.subtitle!=='string'||!s.subtitle.trim()||s.subtitle.length>600||/[{}\\<>\x00-\x1f]/.test(s.subtitle))return true
  cursor+=s.duration
  return !places.includes(s.location)&&!(typeof s.location==='string'&&/^art-[a-z0-9-]{1,32}$/.test(s.location)&&typeof art[s.location]==='string')
 })||cursor!==story.duration)return res.status(400).send('Use consecutive scenes of at least 2 seconds totaling the requested 15–60 seconds, with supported locations and plain narration.')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'movie-'))
 try{
  let pixels=0
  for(const id of new Set(story.shots.map(s=>s.location))){
   if(places.includes(id))continue
   const data=Buffer.from(art[id],'base64')
   if(data.length<32||data.toString('ascii',1,4)!=='PNG'||(pixels+=data.readUInt32BE(16)*data.readUInt32BE(20))>16000000)return res.status(400).send('Invalid or oversized PNG')
   fs.writeFileSync(path.join(dir,id+'.png'),data)
  }
  await render(story,dir)
  const file=dir+'/reel.mp4'
  if(!process.env.BLOB_READ_WRITE_TOKEN)throw new Error('BLOB_READ_WRITE_TOKEN is not configured')
  const suffix=crypto.randomUUID()
  const video=await put(`reels/${Date.now()}-${suffix}.mp4`,fs.createReadStream(file),{
   access:'public',
   addRandomSuffix:false,
   contentType:'video/mp4',
   token:process.env.BLOB_READ_WRITE_TOKEN
  })
  const captions=await put(`reels/${Date.now()}-${suffix}.srt`,fs.createReadStream(dir+'/captions.srt'),{
   access:'public',
   addRandomSuffix:false,
   contentType:'application/x-subrip',
   token:process.env.BLOB_READ_WRITE_TOKEN
  })
  res.setHeader('Content-Type','application/json')
  res.status(200).json({format:'reel-v1',warning:story.voiceWarning,duration:story.duration,width:720,height:1280,fps:24,video_url:video.url,captions_url:captions.url})
 }catch(e){
  console.error('Movie failed',e.code||e.name)
  if(!res.headersSent)res.status(500).send(/^(Shorten narration|Speech exceeds)/.test(e.message)?e.message:'Worker encoding failed')
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
