// Delivery controls use pauses, gain and pacing. They never transpose a voice.
const directions={
 neutral:[0,1,'neutral'],angry:[6,1.08,'angry'],sad:[-9,.87,'sad'],
 fear:[7,.94,'fear'],happy:[5,1,'happy'],confident:[-2,1.03,'neutral'],
 sarcastic:[-5,.96,'neutral'],whisper:[-8,.58,'fear'],shout:[8,1.16,'angry'],
 hesitant:[-7,.87,'sad'],exhausted:[-10,.78,'sad']
}
function direct(shot,line){
 const cue=shot.expressions?.find(e=>e.actor===line.speaker&&line.at>=e.at&&line.at<e.at+e.duration)
 const role=shot.cast?.findIndex(c=>c.id===line.speaker)??-1
 const text=line.subtitle
 const inferred=/\b(?:we made it|safe at last|we did it|welcome home)\b/i.test(text)?'happy':
  /\b(?:wait|watch out|look out)!/i.test(text)?'shout':
  /\b(?:lost|alone|missed you)\b/i.test(text)?'sad':/\b(quiet|hush|whisper)\b/i.test(text)?'whisper':
  /\b(uh|um)\b|…|\.\.\./i.test(text)?'hesitant':
  /\b(exhausted|out of breath)\b/i.test(text)?'exhausted':
  /\b(terrified|afraid|scared)\b/i.test(text)?'fear':
  /\b(sorry|miss you|goodbye)\b/i.test(text)?'sad':
  /\b(of course|yeah right)\b/i.test(text)?'sarcastic':
  /\b(stop|run|duck|help)!/i.test(text)?'shout':
  /\b(great|wonderful|finally)\b/i.test(text)?'happy':
  /\b(trust me|i can|i will)\b/i.test(text)?'confident':'neutral'
 const mood=line.delivery||shot.delivery||cue?.expression||shot.expression
 const delivery=(line.delivery||shot.delivery||mood!=='neutral')&&Object.hasOwn(directions,mood)?mood:inferred
 const [pace,gain,face]=directions[delivery]
 const pan=role<0||shot.cast.length<2?0:(2*role/(shot.cast.length-1)-1)*.32
 return {...line,delivery,pace,gain,face,pan}
}
module.exports={directions,direct}
