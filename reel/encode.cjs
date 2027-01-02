const fs=require('node:fs'),{spawn}=require('node:child_process')
const ff=require('@ffmpeg-installer/ffmpeg').path
const {scene}=require('./scene.cjs')
async function render(story,dir,report=async()=>{},checkpoint,cache,stage){
 const preflight=require('./quality-gates.cjs').preflight(story)
 if(!preflight.passed)throw Error('Quality preflight failed: '+preflight.issues.join('; '))
 story.qualityPreflight=preflight
 const {width,height,fps,preset,crf,kbps}=require('./profiles.cjs').profile(story.quality)
 const long=story.duration>60
 const fineGrid=story.quality==='cinematic'&&story.shots.every(s=>s.procedural)
 const [w,h]=fineGrid?[540,960]:[360,640]
 await require('./mix.cjs')(story,dir,checkpoint,stage)
 await report(0)
 fs.copyFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),dir+'/DejaVuSans-Bold.ttf')
 fs.writeFileSync(dir+'/fonts.conf','<fontconfig><dir>'+dir+'</dir><cachedir>'+dir+'</cachedir></fontconfig>')
 const vf="scale="+width+":"+height+":flags=neighbor"+(fs.readFileSync(dir+'/captions.srt','utf8').trim()?",subtitles=captions.ass:fontsdir=.":'')
 const child=spawn(ff,['-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',w+'x'+h,'-r',String(fps),'-i','-','-f','f32le','-ar','48000','-ac','2','-i','mix.raw','-vf',vf,'-c:v','libx264','-preset',long?'superfast':preset,'-threads',String(process.env.VERCEL?2:Math.min(4,require('node:os').availableParallelism())),'-crf',String(crf),'-maxrate',kbps+'k','-bufsize',2*kbps+'k','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','reel.mp4'],{cwd:dir,env:{PATH:process.env.PATH,FONTCONFIG_FILE:dir+'/fonts.conf'},stdio:['pipe','ignore','pipe'],windowsHide:true})
 const finished=new Promise(resolve=>child.once('close',resolve))
 let diagnostics=''
 child.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk.toString()).slice(-2048)})
 function failure(){
  const detail=diagnostics.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' ').replace(/https?:\/\/\S+|\/[^ ]+|[\w-]{32,}/g,'[redacted]').slice(0,195)
  return Error('FFmpeg failed: '+(detail||pipeError?.code||'encoder exited without output'))
 }
 let pipeError
 // Leave headroom for upload and final job persistence before the platform deadline.
 const deadline=setTimeout(()=>{pipeError=Error('Video encoding timed out');child.kill('SIGKILL')},process.env.VERCEL?185000:900000)
 deadline.unref()
 child.on('error',e=>{pipeError=e})
 child.stdin.on('error',e=>{pipeError=e})
 try{
  let previous,level=0,frames=0,last=Date.now()
  // Recycle only after the pipe has released its previous frame.
  const rgb=Buffer.allocUnsafe(w*h*3)
  for(const [index,shot] of story.shots.entries()){
   let entry
   const frame=scene({...shot,fineGrid},dir,level)
   for(let f=0;f<shot.duration*fps;f++){
    if(cache&&f%120===0){
     if(entry)await entry.save?.()
     entry=await cache({...shot,chunk:f,level,duration:Math.min(120,shot.duration*fps-f)/fps,fullDuration:shot.duration},w,h,fps)
    }
    if(pipeError)throw pipeError
    const pixels=entry?.read?.(f%120,rgb)??frame(Math.min(shot.duration*24-1,f*24/fps),rgb)
    entry?.append?.(pixels)
    if(shot.transition==='dissolve'&&previous&&f<fps*.4){
     const weight=f/(fps*.4)
     for(let j=0;j<pixels.length;j++)pixels[j]=previous[j]*(1-weight)+pixels[j]*weight
    }else if(shot.transition==='fade'){
     const opacity=Math.min(1,f/(fps*.35),(shot.duration*fps-f)/(fps*.35))
     if(opacity<1)for(let j=0;j<pixels.length;j++)pixels[j]*=opacity
    }else if(shot.transition==='wipe'){
     const x=Math.floor(w*Math.min(1,f/(fps*.45)))
     if(x<w)for(let y=0;y<h;y++)pixels.fill(0,(y*w+x)*3,(y+1)*w*3)
    }
    await new Promise((resolve,reject)=>child.stdin.write(pixels,e=>e?reject(e):resolve()))
    if(f+1===shot.duration*fps)previous=story.shots[index+1]?.transition==='dissolve'?Buffer.from(pixels):undefined
    frames++
    if(frames<story.duration*fps&&Date.now()-last>=5000){
     await report(frames)
     last=Date.now()
    }
   }
   await entry?.save?.()
   if(shot.action==='transform')level=Math.min(2,level+1)
  }
  child.stdin.end()
  await report(frames)
  if((await finished)!==0||pipeError)throw failure()
  await stage?.({stage:'verifying',progress:93})
  story.verification=await require('./verify.cjs').verify(dir,{width,height,fps,duration:story.duration},story.captionCount)
 }catch(e){
  if(pipeError?.message==='Video encoding timed out')throw pipeError
  if(e.code==='EPIPE'||e===pipeError||e.code==='ERR_STREAM_DESTROYED'){
   child.stdin.destroy()
   await finished
   throw failure()
  }
  throw e
 }finally{clearTimeout(deadline);child.stdin.destroy();child.kill('SIGKILL');await finished;fs.rmSync(dir+'/mix.raw',{force:true})}
}
module.exports={render}


