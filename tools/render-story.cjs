// Manual public export. No Vercel credentials, private job IDs or private storage.
const fs=require('node:fs')
const path=require('node:path')
const {plan}=require('../reel/plan.cjs')
const {render}=require('../reel/encode.cjs')
async function main(){
 const input=JSON.parse(process.env.PUBLIC_STORY)
 if(!Array.isArray(input.scenes))throw Error('Supply a storyboard with scenes.')
 const story=plan({...input,shots:input.scenes})
 require('../reel/kit.cjs').attach(story,input)
 require('../reel/kit.cjs').restore(story)
 story.quality=input.quality||'standard'
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'export-'))
 try{
  await render(story,dir)
  fs.mkdirSync('export',{recursive:true})
  for(const name of ['reel.mp4','captions.srt'])fs.copyFileSync(path.join(dir,name),path.join('export',name))
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(()=>{console.error('Export failed. Validate the storyboard and duration in Studio.');process.exitCode=1})
