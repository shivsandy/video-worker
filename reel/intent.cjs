// Resolve the contested object and what is at risk before writing dialogue.
function conflict(text,location,genre,rain){
 const match=text.match(/(?:over|protect(?:ing)?|guard(?:ing)?|steal(?:ing)?|save|recover) (?:a |the )?([a-z-]+(?: [a-z-]+)?)/i)
 const goal=match?.[1].replace(/ (in|on|at|with|from|and|during)$/i,'').toLowerCase()
 const item=goal||(/crystal/i.test(text)?'crystal':location==='rooftop'?'beacon':location==='forest'?'gate':'switch')
 const threat=genre==='anime'?'shadow':rain?'live wire':/fire|burn/i.test(text)?'fire':'trap'
 const rescue=/train|tram/i.test(text)?'the passengers':/child|kids/i.test(text)?'the children':/bridge/i.test(text)?'the crowd':'everyone'
 const actorA={goal:'keep '+rescue+' away from the '+threat,temperament:'cautious',knows:[threat]}
 const actorB={goal:'reach the '+item,temperament:'direct',knows:[]}
 const steps=[]
 function event(actor,words,change){
  steps.push([words,change])
 }
 event(actorA,'Stay away from the '+item+'.','warning')
 event(actorB,rescue==='everyone'?'Everyone needs help!':'They need help!','opposing goals')
 event(actorA,actorB.knows.length?'Stand back!':'Look beneath your feet!','warning ignored')
 event(actorB,'Let me through!','clash')
 event(actorA,'Watch out for the '+actorA.knows[0]+'!','danger revealed')
 actorB.knows.push(threat)
 actorB.goal='help protect '+rescue
 event(actorB,'I see the '+actorB.knows[0]+'. Cover me!','alliance')
 event(actorA,threat==='live wire'?'Power is off. Go!':threat==='shadow'?'I trapped it. Go!':'The path is clear!','joint rescue')
 event(actorB,/rival|rematch/i.test(text)?'Next time, we train together.':'We made it. I misjudged you.','truce')
 return {steps,item,rescue,roles:[actorA,actorB]}
}
module.exports={conflict}
