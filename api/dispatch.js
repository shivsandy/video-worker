// Private Vercel Queue trigger. Never accept storyboard input from a message.
const {QueueClient}=require('@vercel/queue')
const {retry}=require('../reel/dispatch.cjs')
const queue=new QueueClient({region:'iad1'})
module.exports=queue.handleNodeCallback(
 async (message,meta)=>require('./movie.js').dispatch(message,meta.deliveryCount),
 {visibilityTimeoutSeconds:350,retry}
)
