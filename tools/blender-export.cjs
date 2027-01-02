// Full private local export with independent frame ranges and verified assembly.
// node tools/blender-export.cjs storyboard.json empty-directory [workbench|eevee|cycles]
// Optional BLENDER_WORKERS=2 (local memory permitting). Never sends script to public CI.
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const {options,stageFrame,videoFilter}=require('./blender-quality.cjs')
function run(bin,args,cwd){return new Promise((resolve,reject)=>{
 const p=spawn(bin,args,{cwd,stdio:'inherit'})
 p.once('error',reject);p.once('close',code=>code===0?resolve():reject(Error(bin+' exited '+code)))
})}
async function retryRanges(ranges,execute){
  // Wait for all workers to stop before cleanup. Retry only failed ranges;
  // atomic completed frames from this job are reused by the Blender script.
  const results=await Promise.allSettled(ranges.map(execute))
  const failed=ranges.filter((_,i)=>results[i].status==='rejected')
  if(failed.length){
   console.warn('Retrying '+failed.length+' interrupted frame range(s).')
   const retried=await Promise.allSettled(failed.map(execute))
   const error=retried.find(v=>v.status==='rejected')
   if(error)throw error.reason
  }
}
async function main(){
 const [source,destination,engine='eevee']=process.argv.slice(2)
 if(!source||!destination||!['workbench','eevee','cycles'].includes(engine))throw Error('Provide storyboard, empty output folder and valid Blender engine.')
 const input=JSON.parse(fs.readFileSync(source,'utf8')),dir=path.resolve(destination)
 fs.mkdirSync(dir,{recursive:true})
 if(fs.readdirSync(dir).length)throw Error('Choose an empty job-local directory.')
 const settings=options(input.blender_options,input.quality||'preview',engine)
 const w=fs.mkdtempSync(path.join(dir,'.render-'))
 try{
  const board=input.scenes?input:require('../reel/story.cjs').inspect('plan_pixel_story',{...input,renderer:'stylized3d'}).storyboard
  const story=require('../reel/plan.cjs').plan({...board,renderer:'stylized3d',shots:board.scenes})
  const kit=require('../reel/kit.cjs');kit.attach(story,input);kit.restore(story)
  if(story.generateFresh)kit.generate(story,randomUUID())
  story.quality=input.quality||'preview'
  const p=require('../reel/profiles.cjs').profile(story.quality)
  const {fps,width,height}=p,total=story.duration*fps
  const manifest=path.join(w,'frames.jsonl')
  fs.writeFileSync(path.join(w,'settings.json'),JSON.stringify(settings))
  await require('../reel/mix.cjs')(story,w)
  const fd=fs.openSync(manifest,'w')
  try{
   const {terrain,sample}=require('../reel/voxel-world.cjs')
   for(const shot of story.shots){
    if(settings.materials)shot.secondary=require('./dynamics.cjs').dynamics(fps)
    const base=terrain(shot)
    for(let i=0;i<shot.duration*fps;i++)fs.writeSync(fd,JSON.stringify(stageFrame(sample(shot,i/fps,base),shot,base.length))+'\n')
   }
  }finally{fs.closeSync(fd)}
  const nodes=(process.env.BLENDER_SSH_HOSTS||'').split(',').filter(Boolean)
  if(nodes.length&&(engine!=='cycles'||nodes.length>8||nodes.some(n=>!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(n))))throw Error('Choose Cycles and up to eight trusted SSH aliases.')
  const workers=nodes.length||Math.max(1,Math.min(4,Math.floor(Number(process.env.BLENDER_WORKERS)||1)))
  const ranges=Array.from({length:workers},(_,i)=>[Math.floor(i*total/workers),Math.floor((i+1)*total/workers)])
  const execute=range=>{
   const [a,b]=range
   if(nodes.length)return run('python3',[path.join(__dirname,'frame-client.py'),nodes[ranges.indexOf(range)],w,width,height,fps,a,b],w)
   return run(process.env.BLENDER_BIN||'blender',['-b','-t','4','--python-exit-code','1','--python',path.join(__dirname,'blender-animation.py'),'--',manifest,w,engine,width,height,fps,a,b],w)
  }
  await retryRanges(ranges,execute)
  const ff=require('@ffmpeg-installer/ffmpeg').path
  fs.copyFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),path.join(w,'DejaVuSans-Bold.ttf'))
  await run(ff,['-v','error','-framerate',String(fps),'-i','%06d.png','-f','f32le','-ar','48000','-ac','2','-i','mix.raw','-vf',videoFilter(settings,fs.readFileSync(path.join(w,'captions.srt'),'utf8').trim()),'-c:v','libx264','-pix_fmt','yuv420p','-threads','2','-c:a','aac','-movflags','+faststart','reel.mp4'],w)
  const verification=await require('../reel/verify.cjs').verify(w,{...p,duration:story.duration},story.captionCount)
  const visual=await require('./blender-visual-qa.cjs').inspect(path.join(w,'reel.mp4'),story.duration)
  for(const name of ['reel.mp4','captions.srt'])fs.renameSync(path.join(w,name),path.join(dir,name))
  fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify({engine,settings,verification,visual,audio:story.audioReport},null,2))
 }finally{fs.rmSync(w,{recursive:true,force:true})}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={retryRanges}
