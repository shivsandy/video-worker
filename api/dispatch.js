// Private Vercel Queue trigger. Never accept storyboard input from a message.
const {QueueClient}=require('@vercel/queue')
const {retry}=require('../reel/dispatch.cjs')
const queue=new QueueClient({region:'iad1'})
module.exports=queue.handleNodeCallback(
 async (message,meta)=>{
  try{await require('./movie.js').dispatch(message,meta.deliveryCount)}
  catch(e){
   if(!(e instanceof require('../reel/dispatch.cjs').Pending))console.warn('Background dispatch failed',e.name,meta.deliveryCount)
   throw e
  }
 },
 {visibilityTimeoutSeconds:350,retry}
)
