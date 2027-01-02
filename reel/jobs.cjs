const {createHash}=require('node:crypto')
const {InputError}=require('./plan.cjs')

// Stable across JSON key order. Arrays retain scene order.
function canonical(value){
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']'
 if(value && typeof value==='object')return '{'+Object.keys(value).sort()
  .filter(k=>value[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}'
 return JSON.stringify(value)
}
function digest(value){return createHash('sha256').update(canonical(value)).digest('hex')}
function jobId(key){
 const h=digest(key)
 return [h.slice(0,8),h.slice(8,12),'5'+h.slice(13,16),'a'+h.slice(17,20),h.slice(20,32)].join('-')
}
function validateId(id){
 if(typeof id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))
  throw new InputError('Use the job_id returned by create_pixel_reel.')
}
function snapshot(record,now=Date.now()){
 const {input,fingerprint,delivery_id,...job}=record
 if(job.status==='done'&&job.expires_at&&now>=job.expires_at)
  return {...job,status:'expired',error:'Output expired. Use a new request_id to render again.',error_code:'EXPIRED',retryable:false}
 if(job.status==='queued'&&job.queue_until&&now>=job.queue_until)
  return {...job,status:'failed',stage:'failed',error_code:'QUEUE_TIMEOUT',retryable:!!input,error:'Queue wait expired. Retry explicitly.'}
 if(job.status==='rendering'&&job.queue_mode==='automatic'&&job.attempts===1&&now-job.started>310000&&now-job.started<660000)
  return {...job,stage:'recovering',estimated_remaining_seconds:null}
 if(job.status==='rendering'&&now-(job.started||job.created)>310000){
  return {...job,status:'failed',error_code:'RENDER_TIMEOUT',retryable:!!input,
   error:input?'Render interrupted. Use retry_pixel_reel with this job ID.':'Render timed out. Submit a shorter story.'}
 }
 return job
}
function progress(job,frames,started,now=Date.now()){
 const total=job.total_frames
 const scene=job.scenes.findIndex(s=>frames<=(s.start+s.duration)*(job.fps||24))
 return {stage:'rendering',frames_completed:frames,current_scene:scene+1,
  progress:15+Math.floor(75*frames/total),
  estimated_remaining_seconds:frames?Math.ceil((now-started)*(total-frames)/frames/1000):null}
}
function problem(e){
 const message=String(e?.message??e??'Unknown error')
 if(message.startsWith('Missing dialogue'))return {error_code:'SPEECH_UNAVAILABLE',retryable:true,error:message+'. Retry to regenerate speech.'}
 if(e?.constructor?.name==='BusyError')return {error_code:'RENDER_BUSY',retryable:true,error:message}
 if(message.startsWith('Storage budget'))return {error_code:'STORAGE_BUDGET',retryable:false,error:message}
 if(/^Kokoro unavailable|^Edge speech/.test(message))return {error_code:'SPEECH_UNAVAILABLE',retryable:true,error:message}
 if(/^Invalid export:|^Incomplete video export|^FFmpeg failed|^Video encoding timed out|^Quality (verification|preflight) failed/.test(message))
  return {error_code:'ENCODE_FAILED',retryable:true,error:message.slice(0,240)}
 if(e instanceof InputError&&/fresh assistant|asset kit/i.test(message))return {error_code:'ASSET_INPUT',retryable:false,error:message}
 if(e instanceof InputError||/^(Shorten narration|Speech exceeds)/.test(message))
  return {error_code:'INVALID_INPUT',retryable:false,error:message}
 if(e?.constructor?.name==='BlobStoreSuspendedError'||message.includes('This store has been suspended'))return {error_code:'STORAGE_SUSPENDED',retryable:false,error:'Vercel Blob store suspended. Use Direct download or wait for storage service to resume.'}
 if(/quota|capacity|too many|payment/i.test(message))
  return {error_code:'USAGE_LIMIT',retryable:true,error:'Usage limit reached. Check available quota before retrying.'}
 if(/blob|store|storage/i.test(String(e?.name??'')+' '+message)){
  // Expose only the provider status code, never a signed URL or credential.
  const status=/Failed to fetch blob:\s*([45]\d\d)\b/i.exec(message)?.[1]
  return {error_code:'STORAGE_ERROR',retryable:true,error:status?'Vercel Blob private read failed (HTTP '+status+'). Check the worker storage connection.':'Private storage unavailable. Check the worker storage connection.'}
 }
 return {error_code:'RENDER_ERROR',retryable:true,error:'Video processing failed. Retry the job or shorten the sequence.'}
}
module.exports={digest,jobId,validateId,snapshot,progress,problem}

