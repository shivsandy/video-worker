// Private GET returns HTTP entity tags. Blob mutations expect the opaque
// value returned by PUT. Preserve the exact version, including multipart suffixes.
function mutationTag(tag){
 return typeof tag==='string'?tag.replace(/^(?:W\/)?"([^"]+)"$/,'$1'):tag
}
module.exports={mutationTag}
