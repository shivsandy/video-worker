// Phase 6: deterministic preflight and post-export quality gates.
// No media, dialogue or reference bytes are retained in these reports.
function preflight(story){
 const issues=[],warnings=[]
 const shots=story.shots||[]
 const total=shots.reduce((n,s)=>n+s.duration,0)
 if(!shots.length||!Number.isFinite(total)||Math.abs(total-story.duration)>1e-6)issues.push('Scene durations do not match the requested runtime')
 let cursor=0
 for(const [i,s] of shots.entries()){
  if(!Number.isFinite(s.duration)||s.duration<=0)issues.push('Scene '+(i+1)+' has invalid duration')
  if(s.start!=null&&Math.abs(s.start-cursor)>.001)issues.push('Scene '+(i+1)+' has a timeline gap')
  cursor+=s.duration
  const lines=s.dialogue||[]
  for(const d of lines){
   if(typeof d.text!=='string'||!d.text.trim())issues.push('Scene '+(i+1)+' has empty dialogue')
   if(!Number.isFinite(d.at)||!Number.isFinite(d.duration)||d.duration<=0||d.at<0||d.at+d.duration>s.duration+1e-6)issues.push('Scene '+(i+1)+' has dialogue outside the shot')
  }
  if(!s.subtitle&&!lines.length)warnings.push('Scene '+(i+1)+' has no captions or dialogue')
 }
 return {passed:issues.length===0,issues,warnings,scenes:shots.length,duration:story.duration}
}
function postflight(story,report,bytes){
 const issues=[],warnings=[]
 const p=require('./profiles.cjs').profile(story.quality)
 if(report.frames!==story.duration*p.fps)issues.push('Incorrect video frame count')
 if(Math.abs(report.audio_samples-story.duration*48000)>=1024)issues.push('Audio duration mismatch')
 if(!Number.isSafeInteger(bytes)||bytes<1024)issues.push('Output MP4 is empty or truncated')
 if(report.captions!==story.captionCount)issues.push('Subtitle count mismatch')
 if(story.audioReport?.warnings?.length)warnings.push(...story.audioReport.warnings.slice(0,12))
 return {passed:issues.length===0,issues,warnings,frames:report.frames,captions:report.captions,bytes}
}
module.exports={preflight,postflight}
