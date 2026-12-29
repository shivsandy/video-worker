const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {pipeline}=require('node:stream/promises')
const {render,places}=require('../reel/encode.cjs')
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST'||!process.env.WORKER_SECRET||req.headers.authorization!=='Bearer '+process.env.WORKER_SECRET)return res.status(401).end()
 const {story,art={}}=req.body||{}
 let cursor=0
 if(!Array.isArray(story?.shots)||story.shots.length>18||story.duration!==60||story.shots.some(s=>{
  if(s.start!==cursor||!Number.isInteger(s.duration)||s.duration<2||typeof s.subtitle!=='string'||!s.subtitle.trim()||s.subtitle.length>600||/[{}\\<>\x00-\x1f]/.test(s.subtitle))return true
  cursor+=s.duration
  return !places.includes(s.location)&&!(typeof s.location==='string'&&/^art-[a-z0-9-]{1,32}$/.test(s.location)&&typeof art[s.location]==='string')
 })||cursor!==60)return res.status(400).send('Expected a 60 second storyboard')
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
  res.setHeader('Content-Type','video/mp4')
  res.setHeader('X-Movie-Bytes',fs.statSync(file).size)
  res.setHeader('X-Captions',fs.readFileSync(dir+'/captions.srt').toString('base64'))
  await pipeline(fs.createReadStream(file),res)
 }catch(e){
  console.error('Movie failed',e.code||e.name)
  if(!res.headersSent)res.status(500).send(/^(Shorten narration|Speech exceeds)/.test(e.message)?e.message:'Worker encoding failed')
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
