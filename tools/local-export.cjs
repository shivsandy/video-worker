// node tools/local-export.cjs input.json [output-directory]
const fs=require('node:fs'),path=require('node:path')
async function main(){
 const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
 const board=input.scenes?input:require('../reel/story.cjs').inspect('plan_pixel_story',input).storyboard
 const story=require('../reel/plan.cjs').plan({...board,shots:board.scenes})
 require('../reel/kit.cjs').attach(story,input)
 require('../reel/kit.cjs').restore(story)
 story.quality=input.quality||'standard'
 const dir=path.resolve(process.argv[3]||'local-export')
 fs.mkdirSync(dir,{recursive:true})
 if(fs.readdirSync(dir).length)throw Error('Choose an empty output folder.')
 process.env.REEL_OFFLINE='1'
 const work=fs.mkdtempSync(path.join(dir,'.render-'))
 try{
  await require('../reel/encode.cjs').render(story,work)
  for(const name of ['reel.mp4','captions.srt'])fs.renameSync(path.join(work,name),path.join(dir,name))
  fs.writeFileSync(path.join(dir,'audio.json'),JSON.stringify(story.audioReport,null,2))
 }finally{fs.rmSync(work,{force:true,recursive:true})}
 console.log(dir,story.voiceWarning||'')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
