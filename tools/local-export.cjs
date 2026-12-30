// node tools/local-export.cjs input.json [output-directory]
const fs=require('node:fs'),path=require('node:path')
async function main(){
 const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
 const board=input.scenes?input:require('../reel/story.cjs').inspect('plan_pixel_story',input).storyboard
 const story=require('../reel/plan.cjs').plan({...board,shots:board.scenes})
 story.quality=input.quality||'standard'
 const dir=path.resolve(process.argv[3]||'local-export')
 fs.mkdirSync(dir,{recursive:true})
 if(fs.readdirSync(dir).length)throw Error('Choose an empty output folder.')
 process.env.REEL_OFFLINE='1'
 await require('../reel/encode.cjs').render(story,dir)
 console.log(dir,story.voiceWarning||'')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
