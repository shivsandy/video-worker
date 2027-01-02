const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const {pipeline}=require('node:stream/promises')
const {plan,InputError}=require('./plan.cjs')
const kit=require('./kit.cjs')
const {digest}=require('./jobs.cjs')
let busy=false
function identity(input){
 if(input.direct_id==null)return randomUUID()
 if(typeof input.direct_id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.direct_id))throw new InputError('Invalid direct export ID.')
 // A retry reconstructs this design from the original inputs without reading files.
 return digest(['direct-v1',input])
}
async function direct(input,res,verifyOnly=false,render=require('./encode.cjs').render){
 if(!input||typeof input.prompt!=='string'||!input.prompt.trim()||input.asset_kit)throw new InputError('Enter a story prompt without an asset kit.')
 if(busy)throw new (require('./admission.cjs').BusyError)('Direct renderer busy. Try again shortly.')
 input=structuredClone(input)
 if(!input.quality||input.quality==='auto')input.quality='standard'
 const id=identity(input)
 const board=input.scenes?input:require('./story.cjs').inspect('plan_pixel_story',{...input,mode:'procedural'}).storyboard
 const story=plan({...board,mode:'procedural',shots:board.scenes})
 kit.attach(story,input);kit.restore(story)
 if(!story.generateFresh||story.duration>60)throw new InputError('Direct export requires a fresh procedural story up to 60 seconds.')
 story.quality=(!input.quality||input.quality==='auto')?'standard':input.quality
 require('./profiles.cjs').profile(story.quality)
 kit.generate(story,id)
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'direct-'))
 busy=true
 let report
 try{
  await render(story,dir)
  const file=path.join(dir,'reel.mp4')
  const quality=require('./quality-gates.cjs').postflight(story,story.verification,fs.statSync(file).size)
  if(!quality.passed)throw Error('Quality verification failed: '+quality.issues.join('; '))
  report={generation:id,renderer:story.renderer||'2d',duration:story.duration,verification:story.verification,quality,audio:story.audioReport}
  if(!verifyOnly){
   res.setHeader('X-Reel-Bytes',String(quality.bytes))
   res.setHeader('Content-Type','video/mp4')
   res.setHeader('Content-Disposition','attachment; filename="reel.mp4"')
   await pipeline(fs.createReadStream(file),res)
  }
 }finally{
  busy=false
  fs.rmSync(dir,{recursive:true,force:true})
 }
 if(verifyOnly)return res.status(200).json({...report,temporary_directory_removed:!fs.existsSync(dir)})
}
module.exports={direct}
