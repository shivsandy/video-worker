// Keep the SDK read path. On a data-plane authorization failure, request
// a separate 60-second, single-object GET delegation from the control API.
function reader(sdk,request=fetch){
 return async function get(pathname,opts){
  try{return await sdk.get(pathname,opts)}
  catch(e){
   if(opts.access!=='private'||!opts.storeId||!/^Vercel Blob: Failed to fetch blob: 403\b/.test(e.message))throw e
   if(!/^(?:jobs\/[a-f0-9-]{36}|leases\/render-\d+)\.json$/.test(pathname))throw e
   const validUntil=Date.now()+60000
   const token=await sdk.issueSignedToken({storeId:opts.storeId,access:'private',pathname,operations:['get'],validUntil})
   const {presignedUrl}=await sdk.presignUrl(token,{access:'private',pathname,operation:'get',validUntil,useCache:false})
   let response
   try{response=await request(presignedUrl,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)})}
   catch{throw Error('Vercel Blob private read transport failure')}
   if(response.status!==200){
    await response.body?.cancel()
    if(response.status===404)return null
    throw Error('Vercel Blob: Failed to fetch blob: '+response.status)
   }
   const etag=response.headers.get('etag')
   if(!etag||!response.body)throw Error('Private Blob response missing version or body')
   return {statusCode:200,stream:response.body,blob:{etag,pathname}}
  }
 }
}
const sdk=require('@vercel/blob')
module.exports={...sdk,get:reader(sdk),reader}
