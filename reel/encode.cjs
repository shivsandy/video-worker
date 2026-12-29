const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const {PNG}=require('pngjs'),ff=require('@ffmpeg-installer/ffmpeg').path
const places=['commission','foundation','marble','dome','inlay','taj','forest','cave','tower','meadow','desert','snow','beach','castle','village','storm']
const cache=new Map()
function source(location,dir){
 const index=places.indexOf(location)
 const custom=index<0,taj=!custom&&index<6
 const file=custom?path.join(dir,location+'.png'):taj?__dirname+'/taj.png':path.resolve(__dirname,location==='storm'?'village.png':'world.png')
 if(!cache.has(file)){
  const bytes=fs.readFileSync(file)
  if(bytes.length>16000000||bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>8000000)throw Error('Scene artwork too large')
  cache.set(file,PNG.sync.read(bytes))
 }
 const img=cache.get(file),single=custom||location==='storm'
 const w=img.width/(single?1:3),h=img.height/(single?1:taj?2:3),cell=single?0:taj?index:index-6
 return {img,w,h,x:w*(cell%3),y:h*Math.floor(cell/3)}
}
function frame({img,w,h,x,y},camera,f,n){
 const u=f/(n-1),ease=u*u*(3-2*u)
 const scale=Math.min((w-8)/360,(h-8)/640)/(1+.13*(camera==='pull'?1-ease:camera==='pan'?.4:ease))
 const left=x+(w-360*scale)*(camera==='pan'?.25+.5*ease:.5)
 const top=y+(h-640*scale)/2
 const data=Buffer.allocUnsafe(360*640*3),fade=Math.min(1,(f+1)/6,(n-f)/6)
 let j=0
 for(let row=0;row<640;row++){
  const line=Math.floor(top+row*scale)*img.width
  for(let col=0;col<360;col++){
   const i=4*(line+Math.floor(left+col*scale))
   for(let c=0;c<3;c++)data[j++]=img.data[i+c]*fade
  }
 }
 return data
}
async function render(story,dir){
 await require('./mix.cjs')(story,dir)
 fs.copyFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),dir+'/DejaVuSans-Bold.ttf')
 fs.writeFileSync(dir+'/fonts.conf','<fontconfig><dir>'+dir+'</dir><cachedir>'+dir+'</cachedir></fontconfig>')
 const vf="scale=720:1280:flags=neighbor,subtitles=captions.srt:fontsdir=.:force_style='FontName=DejaVu Sans,FontSize=11,Bold=1,Outline=1,Shadow=0,MarginV=54,MarginL=18,MarginR=18,Alignment=2'"
 const child=spawn(ff,['-v','error','-f','rawvideo','-pix_fmt','rgb24','-s','360x640','-r','24','-i','-','-f','f32le','-ar','48000','-ac','1','-i','mix.raw','-vf',vf,'-c:v','libx264','-preset','veryfast','-threads','2','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','reel.mp4'],{cwd:dir,env:{PATH:process.env.PATH,FONTCONFIG_FILE:dir+'/fonts.conf'},stdio:['pipe','ignore','inherit'],windowsHide:true})
 const finished=require('node:events').once(child,'close')
 try{
  let level=0
  for(const shot of story.shots){
   const image=source(shot.location,dir),n=shot.duration*24
   for(let f=0;f<n;f++){
    const pixels=frame(image,shot.camera,f,n)
    if(story.mode==='battle'){
     const delta=f-24*require('./battle.cjs').cue(shot)
     if(delta>=0&&delta<6){
      const offset=Math.round((6-delta)*Math.cos(delta*4))*360*3
      pixels.copyWithin(Math.max(0,offset),Math.max(0,-offset))
     }
     if(shot.action==='transform'&&f===n/2)level=Math.min(2,level+1)
     require('./battle.cjs').draw(pixels,shot,f,level)
    }
    if(!child.stdin.write(pixels))await require('node:events').once(child.stdin,'drain')
   }
  }
  child.stdin.end()
  if((await finished)[0])throw Error('FFmpeg failed. Check free disk space and subtitle support.')
 }finally{child.kill();fs.unlinkSync(dir+'/mix.raw')}
}
module.exports={render,places}
