const {mutationTag}=require('./version.cjs')
// Private Blob leases bound concurrent render work across function instances.
// A lease outlives Vercel's 300s function limit; CAS prevents stale owners deleting successors.
const {put,get,del}=require('./private-read.cjs')
const {randomUUID}=require('node:crypto')
const slots=2,leaseMs=330000
class BusyError extends Error{}
const opts=store=>({...store,contentType:'application/json',addRandomSuffix:false,ttlDays:1})
async function acquire(store,now=Date.now()){
 for(let i=0;i<slots;i++){
  const path='leases/render-'+i+'.json',body=JSON.stringify({owner:randomUUID(),until:now+leaseMs})
  try{
   const result=await put(path,body,{...opts(store),allowOverwrite:false})
   if(!result?.etag)throw Error('Storage lease missing ETag')
   return {path,etag:result.etag}
  }catch(error){
   const existing=await get(path,{...store,useCache:false})
   if(!existing)throw error
   const lease=await new Response(existing.stream).json()
   if(!Number.isFinite(lease.until)||lease.until>now||!existing.blob?.etag)continue
   try{
    const result=await put(path,body,{...opts(store),ifMatch:mutationTag(existing.blob.etag)})
    if(!result?.etag)throw Error('Storage lease missing ETag')
    return {path,etag:result.etag}
   }catch(e){
    // If another contender renewed the lease, try another slot. Other storage failures fail closed.
    const current=await get(path,{...store,useCache:false})
    if(!current||current.blob?.etag===mutationTag(existing.blob.etag))throw e
    if(current.statusCode===200||current.stream)await new Response(current.stream).arrayBuffer()
   }
  }
 }
 throw new BusyError('Render capacity busy. Wait for an active render to finish, then retry the same request_id.')
}
async function release(store,lease){
 if(lease)await del(lease.path,{...store,ifMatch:lease.etag})
}
// Reserve headroom for the other slot and a small mux/speech/metadata margin.
const maxExport=(8000+160)*125*90+4000000
function estimatedBytes(kbps,seconds){return (kbps+160)*125*seconds+4000000}
module.exports={acquire,release,slots,leaseMs,maxExport,estimatedBytes,BusyError}
