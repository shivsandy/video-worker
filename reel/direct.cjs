const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const {pipeline}=require('node:stream/promises')
const {plan,InputError}=require('./plan.cjs')
const kit=require('./kit.cjs')
let busy=false
async function direct(input,res,verifyOnly=false,render=require('./encode.cjs').render){
 if(!input||typeof input.prompt!=='string'||!input.prompt.trim()||input.asset_kit)throw new InputError('Enter a story prompt without an asset kit.')
 if(busy)throw new InputError('Direct renderer busy. Try again shortly.')
 const board=input.scenes?input:require('./story.cjs').inspect('plan_pixel_story',{...input,mode:'procedural'}).storyboard
 const story=plan({...board,mode:'procedural',shots:board.scenes})
 kit.attach(story,input);kit.restore(story)
 if(!story.generateFresh||story.duration>60)throw new InputError('Direct export requires a fresh procedural story up to 60 seconds.')
 story.quality=(!input.quality||input.quality==='auto')?'standard':input.quality
 require('./profiles.cjs').profile(story.quality)
 const id=randomUUID()
 kit.generate(story,id)
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'direct-'))
 busy=true
 let report
 try{
  await render(story,dir)
  const file=path.join(dir,'reel.mp4')
  const quality=require('./quality-gates.cjs').postflight(story,story.verification,fs.statSync(file).size)
  if(!quality.passed)throw Error('Quality verification failed: '+quality.issues.join('; '))
  report={generation:id,renderer:story.renderer,duration:story.duration,verification:story.verification,quality,audio:story.audioReport}
  if(!verifyOnly){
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
