// Shared pagination for usage, history and both cleanup paths. Finish
// enumeration before mutating storage, since deletion may invalidate cursors.
async function* inventory(store,list,prefix){
 const seen=new Set()
 let cursor
 do{
  const page=await list({...store,prefix,cursor,limit:1000})
  yield* page.blobs
  if(!page.hasMore)return
  cursor=page.cursor
  if(!cursor||seen.has(cursor))throw Error('Storage listing incomplete')
  seen.add(cursor)
 }while(cursor)
}
const uuid='[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}'
const mediaPattern=new RegExp('^reels/('+uuid+')-('+uuid+')[.](mp4|srt)$')
const cachePattern=/^(?:frames\/v[0-9]+\/[a-f0-9]{64}\.bin|speech\/v[0-9]+\/[a-f0-9]{64}\.json)$/
const ownedPattern=new RegExp('^(?:jobs/'+uuid+'[.]json|reels/'+uuid+'(?:-'+uuid+')?[.](?:mp4|srt)|speech/'+uuid+'/(?:script|[0-9.]+)[.]json)$')
module.exports={inventory,mediaPattern,cachePattern,ownedPattern}
