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
