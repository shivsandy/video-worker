// A network failure can mean "committed but acknowledgement lost".
// Read the current generation before retrying any conditional mutation.
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function retryTransient(operation,wait=pause){
 for(let n=0;;n++){
  try{return await operation()}catch(e){
   if(n>=2)throw e
   await wait(250*2**n)
  }
 }
}
async function finalize(result,etag,{write,read,discard,wait=pause}){
 if(!etag)throw Error('Missing storage version')
 for(let n=0;;n++){
  try{
   await write(result,true,etag)
   return result
  }catch(error){
   const current=await retryTransient(read,wait)
   if(!current||current.job.asset_id!==result.asset_id||current.job.status==='cancelled'){
    await discard()
    return current?.job||{status:'cancelled',job_id:result.job_id}
   }
   if(current.job.status!=='rendering')return current.job
   if(!current.etag||n>=2)throw error
   etag=current.etag
   await wait(250*2**n)
  }
 }
}
module.exports={retryTransient,finalize}
