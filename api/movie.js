const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const {put,get,issueSignedToken,presignUrl}=require('@vercel/blob')
const {waitUntil}=require('@vercel/functions')
const {render}=require('../reel/encode.cjs')
const {plan,places,InputError}=require('../reel/plan.cjs')

function store(){
 // On Vercel the SDK obtains OIDC from the active request context.
 const storeId=process.env.REELS_STORE_ID
 if(!storeId)throw Error('Private storage not configured')
 return {storeId,access:'private'}
}
const upload=(pathname,body,contentType)=>put(pathname,body,{
 ...store(),contentType,ttlDays:7,addRandomSuffix:false,allowOverwrite:false
})
const jobPath=id=>'jobs/'+id+'.json'
const writeJob=(id,data)=>put(jobPath(id),JSON.stringify(data),{
 ...store(),contentType:'application/json',ttlDays:7,addRandomSuffix:false,allowOverwrite:true
})
async function status(id){
 if(typeof id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))throw new InputError('Use the job_id returned by create_pixel_reel.')
 const record=await get(jobPath(id),{...store(),useCache:false})
 if(!record)throw new InputError('Unknown or expired render. Check your job ID.')
 const job=await new Response(record.stream).json()
 if(job.status==='rendering'&&Date.now()-job.created>310000){
  return {...job,status:'failed',error:'Render timed out. Retry with fewer scenes or a shorter duration.'}
 }
 return job
}
async function signed(job){
 if(job.status!=='done')return job
 const validUntil=Date.now()+3600000
 async function link(ext){
  const pathname='reels/'+job.job_id+'.'+ext
  const grant=await issueSignedToken({...store(),pathname,operations:['get'],validUntil})
  return (await presignUrl(grant,{access:'private',operation:'get',pathname,validUntil})).presignedUrl
 }
 const [video_url,captions_url]=await Promise.all([link('mp4'),link('srt')])
 return {...job,video_url,download_url:video_url+'&download=1',captions_url:captions_url+'&download=1',links_expire:new Date(validUntil).toISOString()}
}
function failure(e){
 if(e instanceof InputError||/^(Shorten narration|Speech exceeds)/.test(e.message))return e.message
 if(/quota|limit|capacity|too many|payment/i.test(e.message))return 'Vercel usage limit reached. Retry after the free quota resets.'
 if(/blob|store|storage/i.test(e.name+' '+e.message))return 'Private storage unavailable. Check the worker storage connection.'
 return 'Video encoding failed. Retry with a shorter sequence.'
}
async function run(job,story,art){
 let dir,result
 try{
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'movie-'))
  let pixels=0
  for(const id of new Set(story.shots.filter(s=>!s.procedural).map(s=>s.location))){
   if(places.includes(id))continue
   const data=Buffer.from(art[id],'base64')
   if(data.length<32||data.toString('ascii',1,4)!=='PNG'||(pixels+=data.readUInt32BE(16)*data.readUInt32BE(20))>16000000)
    throw new InputError('Invalid or oversized PNG')
   fs.writeFileSync(path.join(dir,id+'.png'),data)
  }
  await render(story,dir)
  const prefix='reels/'+job.job_id
  await upload(prefix+'.mp4',fs.createReadStream(path.join(dir,'reel.mp4')),'video/mp4')
  await upload(prefix+'.srt',fs.readFileSync(path.join(dir,'captions.srt')),'application/x-subrip')
  result={...job,status:'done',format:'mp4',width:720,height:1280,fps:24,warning:story.voiceWarning,
   bytes:fs.statSync(path.join(dir,'reel.mp4')).size}
 }catch(e){
  console.error('Render failed',job.job_id,e.code||e.name)
  result={...job,status:'failed',error:failure(e)}
 }finally{if(dir)fs.rmSync(dir,{recursive:true,force:true})}
 await writeJob(job.job_id,result)
 console.log('Render',job.job_id,result.status)
 return result
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST'||!process.env.WORKER_SECRET||req.headers.authorization!=='Bearer '+process.env.WORKER_SECRET)
  return res.status(401).json({error:'Worker authorization failed.'})
 try{
  const body=req.body||{}
  if(body.job_id!==undefined)return res.status(200).json(await signed(await status(body.job_id)))
  const story=plan(body.story,body.art)
  const job={job_id:randomUUID(),created:Date.now(),status:'rendering',duration:story.duration,mode:story.mode,
   scenes:story.shots.map(({start,duration,location,action,camera})=>({start,duration,location,action,camera}))}
  await writeJob(job.job_id,job)
  const task=run(job,story,body.art)
  if(body.async===true){
   waitUntil(task.catch(e=>console.error('Result persistence failed',job.job_id,e.name)))
   return res.status(202).json(job)
  }
  const result=await task
  return res.status(result.status==='done'?200:422).json(await signed(result))
 }catch(e){
  if(!(e instanceof InputError))console.error('Movie request failed',e.code||e.name,failure(e))
  res.status(e instanceof InputError?400:503).json({error:failure(e)})
 }
}
