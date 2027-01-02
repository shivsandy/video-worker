const {execFile}=require('node:child_process'),run=require('node:util').promisify(execFile)
function parse(log,duration){
 const black=[...log.matchAll(/black_duration:([\d.]+)/g)].map(m=>Number(m[1]))
 const frozen=[...log.matchAll(/freeze_duration:([\d.]+)/g)].map(m=>Number(m[1]))
 // FFmpeg does not emit freeze_duration for a frozen tail at EOF.
 const freezeStarts=[...log.matchAll(/freeze_start: ([\d.]+)/g)].map(m=>Number(m[1]))
 const freezeEnds=[...log.matchAll(/freeze_end: ([\d.]+)/g)].map(m=>Number(m[1]))
 if(freezeStarts.length>freezeEnds.length)frozen.push(Math.max(0,duration-freezeStarts.at(-1)))
 const longestBlack=Math.max(0,...black),longestFreeze=Math.max(0,...frozen)
 return {decoded:true,longest_black_seconds:longestBlack,longest_freeze_seconds:longestFreeze,warnings:[...(longestBlack>=Math.min(1,duration/2)?['Black interval detected']:[]),...(longestFreeze>=2?['Static interval detected; review intentional holds']:[])]}
}
async function inspect(file,duration){
 const {stderr}=await run(require('@ffmpeg-installer/ffmpeg').path,['-hide_banner','-nostats','-v','info','-xerror','-i',file,'-vf','blackdetect=d=0.5:pix_th=0.05,freezedetect=n=-60dB:d=2','-f','null','-'],{timeout:180000,maxBuffer:2e6})
 return parse(stderr,duration)
}
module.exports={inspect,parse}
