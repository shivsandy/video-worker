const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const ff=require('@ffmpeg-installer/ffmpeg').path
const {scene}=require('./scene.cjs')
async function render(story,dir){
 await require('./mix.cjs')(story,dir)
 fs.copyFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),dir+'/DejaVuSans-Bold.ttf')
 fs.writeFileSync(dir+'/fonts.conf','<fontconfig><dir>'+dir+'</dir><cachedir>'+dir+'</cachedir></fontconfig>')
 const vf="scale=720:1280:flags=neighbor,subtitles=captions.srt:fontsdir=.:force_style='FontName=DejaVu Sans,FontSize=11,Bold=1,Outline=1,Shadow=0,MarginV=39,MarginL=18,MarginR=18,Alignment=2'"
 const child=spawn(ff,['-v','error','-f','rawvideo','-pix_fmt','rgb24','-s','360x640','-r','24','-i','-','-f','f32le','-ar','48000','-ac','1','-i','mix.raw','-vf',vf,'-c:v','libx264','-preset','veryfast','-threads','2','-crf','20','-maxrate','5500k','-bufsize','11000k','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','reel.mp4'],{cwd:dir,env:{PATH:process.env.PATH,FONTCONFIG_FILE:dir+'/fonts.conf'},stdio:['pipe','ignore','inherit'],windowsHide:true})
 const finished=require('node:events').once(child,'close')
 try{
  let level=0
  for(const shot of story.shots){
   const frame=scene(shot,dir,level)
   for(let f=0;f<shot.duration*24;f++){
    if(!child.stdin.write(frame(f)))await require('node:events').once(child.stdin,'drain')
   }
   if(shot.action==='transform')level=Math.min(2,level+1)
  }
  child.stdin.end()
  if((await finished)[0])throw Error('FFmpeg failed. Check free disk space and subtitle support.')
 }finally{child.kill();fs.unlinkSync(dir+'/mix.raw')}
}
module.exports={render}
