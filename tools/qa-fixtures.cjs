// Original short storyboards for repeatable Phase 4 media checks.
const cast=[
 {id:'kai',skin:'#d8a88c',hair:'#151822',outfit:'#27364e',build:'athletic',hairstyle:'spiky',voice:'en-US-GuyNeural'},
 {id:'ren',skin:'#bd896b',hair:'#352522',outfit:'#a34c40',build:'slim',hairstyle:'long',voice:'en-US-JennyNeural'}]
const scene=(location,action,duration,subtitle='',extra={})=>({location,action,duration,subtitle,...extra})
module.exports=[
 {name:'dialogue',quality:'preview',duration:15,scenes:[scene('room','talk',15,'',{camera:'close',dialogue:[{speaker:'kai',at:1,duration:5,text:'The rain is finally stopping.'},{speaker:'ren',at:7,duration:5,text:'Let us go home together.'}]})]},
 {name:'combat',quality:'standard',duration:30,scenes:[scene('street','standoff',10,'',{lighting:'night'}),scene('street','clash',10,'',{camera:'track',moves:[{actor:'kai',target:'ren',action:'punch',at:1,duration:2},{actor:'ren',target:'kai',action:'kick',at:4,duration:2}]}),scene('street','finisher',10,'',{transition:'fade',effects:['rain']})]},
 {name:'cinematic',quality:'cinematic',duration:36,scenes:[scene('room','talk',12,'A new day begins.',{speaker:'kai'}),scene('city','walk',12,'The streets are coming alive.',{camera:'track',speaker:'ren'}),scene('forest','discover',12,'We found a peaceful place.',{lighting:'day',speaker:'kai',transition:'wipe'})]},
 {name:'education',quality:'cinematic',duration:60,scenes:[scene('kitchen','talk',10,'Today we will make a simple cake.'),scene('kitchen','talk',10,'Measure the flour and sugar.'),scene('kitchen','talk',10,'Mix the eggs with softened butter.'),scene('kitchen','talk',10,'Combine everything into a smooth batter.'),scene('kitchen','talk',10,'Bake until the cake is golden.'),scene('kitchen','talk',10,'Let it cool before serving.')]},
 {name:'silent',quality:'standard',duration:15,scenes:[scene('cave','jump',5,'',{captions:false,lighting:'fire'}),scene('cave','run',5,'',{captions:false,camera:'track'}),scene('forest','idle',5,'',{captions:false,lighting:'day'})]}
].map(({name,...story})=>({name,request_id:'phase4-20261230-'+name,prompt:'Phase 4 original fixture '+name,mode:'procedural',characters:cast,...story}))

// Exercise the longest supported export with all four voice assignments.
module.exports.push({
 name:'long',request_id:'phase4-long-cast',prompt:'The last ferry. Four neighbors relight a harbor beacon.',
 mode:'procedural',quality:'cinematic',duration:90,
 characters:[...cast,{id:'sol',voice:'en-US-ChristopherNeural',outfit:'#694990'},{id:'ivy',voice:'en-US-AriaNeural',outfit:'#245b61'}],
 scenes:[
  ['kai','The last ferry is out there. Why is the beacon dark?'],
  ['ren','The storm broke the switch. I found another way.'],
  ['sol','I can hold the wires. Who has the spare lamp?'],
  ['ivy','Here. Turn it toward the channel when I count to three.'],
  ['kai','There! They saw us. Look at the lights turning back.'],
  ['ren','Everyone made it home. Tomorrow we fix that switch.']
 ].map(([speaker,text],i)=>scene('rooftop','talk',15,'',{
  characters:i===0||i===5?['kai','ren','sol','ivy']:[speaker,i===1?'kai':i===2?'ivy':i===3?'sol':'ren'],
  camera:'directed',lighting:'night',effects:i<3?['rain']:[],
  dialogue:[{speaker,at:2,duration:10,text}]
 }))
})
