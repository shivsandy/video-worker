const {QueueClient}=require('@vercel/queue')
const {lifetime,sweep,schedule}=require('../reel/retention.cjs')
const queue=new QueueClient({region:'iad1'})
module.exports=queue.handleNodeCallback(async ({at,legacy})=>{
 const storeId=process.env.REELS_STORE_ID
 if(!storeId||!Number.isSafeInteger(at))throw Error('Invalid expiry configuration')
 if(Date.now()<at)return schedule(at)
 await sweep({storeId,access:'private'},legacy===true?1798649913373:Date.now()-lifetime)
})
