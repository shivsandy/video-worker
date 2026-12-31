// Compile stage marks once. Position lookup is independent of playback order.
const {smooth}=require('./motion.cjs')
const travel=['walk','run','dash','sprint']
const home=(i,n)=>n===1?180:n===2?112+i*136:60+i*240/(n-1)
function position(track,t){
 let x=track.start
 for(const key of track.keys){
  if(t<key.at)break
  if(t<key.at+key.duration)return x+(key.to-x)*smooth((t-key.at)/key.duration)
  x=key.to
 }
 return x
}
function compile(shot,prev){
 const ids=shot.cast.map(c=>c.id)
 const carry=prev?.location===shot.location&&prev.cast.length===ids.length&&ids.every(id=>prev.cast.some(c=>c.id===id))
 const group=!shot.moves&&travel.includes(shot.action)
 const distance=ids.length===1?110:ids.length===2?66:24
 const shift=group&&carry?Math.min(2*distance,314-Math.max(...prev.marks.map(m=>m.end))):0
 const marks=ids.map((id,i)=>{
  const prior=carry&&prev.marks[prev.cast.findIndex(c=>c.id===id)]
  const x=prior?prior.end:home(i,ids.length)-(group?distance:0)
  if(group){
   const to=x+(prior?shift:2*distance)
   return {start:x,end:to,keys:[{at:0,duration:shot.duration,from:x,to}],seated:false,endSeat:false}
  }
  return {start:x,end:x,keys:[],seated:!!prior?.endSeat,endSeat:!!prior?.endSeat}
 })
 shot.marks=marks
 for(const m of shot.moves||[]){
  const a=ids.indexOf(m.actor),b=ids.indexOf(m.target),track=marks[a]
  if(b>=0){m.origin=track.end;m.opponent=marks[b].end}
  if(m.action==='sit')track.endSeat=true
  if(m.action==='stand'||travel.includes(m.action)||b>=0)track.endSeat=false
  if(!travel.includes(m.action))continue
  const others=marks.filter(v=>v!==track).map(v=>v.end)
  const left=Math.max(46,...others.filter(x=>x<track.end).map(x=>x+52))
  const right=Math.min(314,...others.filter(x=>x>track.end).map(x=>x-52))
  const sign=b>=0?Math.sign(m.opponent-track.end):track.end>180?-1:1
  const dist={walk:32,run:50,sprint:74,dash:62}[m.action]
  const to=m.toX??Math.max(left,Math.min(right,track.end+sign*dist))
  if(to<left||to>right)throw new (require('./plan.cjs').InputError)('Destination crosses another actor or leaves less than 52 units.')
  track.keys.push({at:m.at,duration:m.duration,to,from:track.end,stride:m.stride})
  track.end=to
 }
 if(!shot.moves)for(const track of marks){
  if(shot.action==='sit')track.endSeat=true
  if(shot.action==='stand'||travel.includes(shot.action))track.endSeat=false
 }
}
module.exports={compile,position,home,travel}
