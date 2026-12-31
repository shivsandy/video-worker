// Compile before contact detection. All consumers share the same timeline.
const {attacks}=require('./motion.cjs')
function compile(shot){
 const [a,b]=shot.cast
 if(!shot.moves&&a&&b&&attacks.includes(shot.action)){
  const duration=Math.min(shot.duration,a.style==='swift'?1:1.55)
  shot.moves=[{action:shot.action,actor:a.id,target:b.id,duration,at:(shot.duration-duration)/2}]
 }
 if(!shot.moves)return
 shot.moves=shot.moves.flatMap(m=>{
  if(m.defense!=='counter')return [m]
  const defender=shot.cast.find(c=>c.id===m.target)
  const swift=defender.style==='swift'
  const first=m.duration*.5
  return [{...m,duration:first,defense:swift?'dodge':'block'},
   {actor:m.target,target:m.actor,action:swift?'kick':defender.style==='power'?'throw':'punch',
    at:m.at+first,duration:m.duration-first}]
 })
}
// Alternate initiative after an evasion. Finish only once the story reaches its climax.
function exchange(cast,duration,climax,aerial){
 const count=Math.min(8,Math.max(2,Math.floor(duration/1.35)))
 const step=duration/count,history=new Map(),moves=[]
 let lead=0
 for(let i=0;i<count;i++){
  const actor=cast[lead],target=cast[1-lead]
  const last=history.get(actor.id),final=climax&&i===count-1
  const power=actor.style==='power',swift=actor.style==='swift'
  const action=final?'finisher':last==='grab'?'throw':power&&climax&&!last?'grab':
   aerial&&i===count-2?'airkick':swift&&last!=='kick'?'kick':last==='punch'?'kick':'punch'
  const defense=!climax&&i<2?(i?'dodge':'block'):undefined
  const length=Math.min(step*.96,swift?1.05:power?1.55:1.3)
  moves.push({actor:actor.id,target:target.id,action,at:i*step,duration:length,defense})
  history.set(actor.id,action)
  if(action!=='grab')lead=1-lead
 }
 return moves
}
module.exports={compile,exchange}
