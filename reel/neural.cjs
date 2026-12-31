const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process')
// Local-only batch synthesis. Paths come from the operator, never MCP arguments.
function batch(lines,decode){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'reel-tts-'))
 try{
  const cues=lines.map(s=>({name:(s.voice||'en-US-AriaNeural').slice(6,-6),
   text:require("./performance.cjs").score(s),speed:1+(s.pace||0)/100}))
  execFileSync(process.env.REEL_PYTHON||'python3',[path.join(__dirname,'../tools/neural.py'),tmp],
   {input:JSON.stringify(cues),timeout:600000,stdio:['pipe','pipe','inherit']})
  return cues.map((_,i)=>({audio:decode(fs.readFileSync(path.join(tmp,i+'.wav'))),words:[],phones:JSON.parse(fs.readFileSync(path.join(tmp,i+'.json'),'utf8')),engine:'kokoro'}))
 }finally{fs.rmSync(tmp,{force:true,recursive:true})}
}
module.exports={batch}
