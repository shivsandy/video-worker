// The same impact frame drives the camera, blades, particles and sound.
function cue(shot){
 return ['dash','clash','finisher'].includes(shot.action)?Math.round(shot.duration*24*.58)/24:Infinity
}
const sprite=[
 '    b  b   b','  b bb bbbb','   bbhhhbbbbb',' bbbhhbbbboob','  bbbbbobssf','   bbbsbfsow','   obbsfsssf',' aaaabbsssf',
 '  daaaaaaa','   odhhbbdoo','  odbbhbbaao','  oabbbbhboo','   obbhhbbo','   oaaaaaao','  odbbbobbo','  obbhbohbbo',
 ' obhbbo obbo',' obbbo   obbo',' obdo    obdo',' oohoo   oohhoo'
]
function draw(data,shot,f,level){
 const t=f/24,u=t/shot.duration,d=t-cue(shot),hit=d>=0&&d<.26
 const rush=Math.max(0,Math.min(1,1+d*3,1-d*1.7))
 const final=shot.action==='finisher',power=shot.action==='transform'
 const shake=hit?Math.round(7*Math.cos(93*d)*(1-d/.26)):0
 if(shot.action==='clash'||final||shot.action==='dash'){
  if(d===0)for(let i=0;i<data.length;i++)data[i]=120+(data[i]>>1)
 }
 function dot(x,y,c,size=2){
  x=Math.round(x)+shake;y=Math.round(y)
  for(let j=0;j<size;j++)for(let k=0;k<size;k++){
   if(x+k<0||x+k>=360||y+j<0||y+j>=640)continue
   const i=3*((y+j)*360+x+k)
   data[i]=c>>16;data[i+1]=c>>8;data[i+2]=c
  }
 }
 for(const side of [1,-1]){
  const enemy=side<0,L=enemy?level:0
  const size=5+L,accent=enemy?[0xff485b,0xf554ff,0xffaa37][L]:0x43edff
  const colors={o:0x100e20,b:enemy?0x4a1d45:0x233455,h:enemy?0xad5078:0x708eba,
   a:accent,d:enemy?0x891642:0x136c9a,s:0xc67568,f:0xffdbab,w:0xffffff}
  const recoil=enemy&&d>0?Math.min(1,d*5)*(final?99:32)*Math.exp(-d*(final?.01:2)):0
  const x=180-side*(104-57*rush+recoil),y=405-Math.round(3*Math.sin(5*t+side))-(!enemy?36*Math.sin(Math.PI*rush):0)
  for(let i=0;i<55;i++){
   const p=(i*47+Math.floor(85*t))%155
   dot(x+Math.sin(i*13+t)*size*7,y-p,accent,enemy&&power?4:2)
  }
  for(let i=0;i<55;i++)dot(x-side*(14+i),y-64+i*.27+6*Math.sin(i*.12+8*t),accent,6)
  sprite.forEach((row,r)=>[...row].forEach((key,k)=>{
   if(colors[key])dot(x+side*((k-6)*size+(19-r)*rush),y+(r-20)*size,colors[key],size)
  }))
  for(let h=0;h<L;h++)for(let i=0;i<28;i++)dot(x+(h?1:-1)*(13+i*.65),y-18*size-i,accent,5)
  const angle=-1.35+1.82*Math.max(0,Math.min(1,(d+.16)*5))
  for(let i=0;i<65;i++){
   const a=x+side*(18+i*Math.cos(angle)),b=y-48+i*Math.sin(angle)
   dot(a,b,accent,6);dot(a+2,b+1,0xffffff,2)
  }
 }
 if(hit)for(let i=0;i<38;i++)for(let j=0;j<14;j++){
  const radius=d*(final?880:480)+j
  dot(180+radius*Math.cos(i*7),350+radius*Math.sin(i*7),j<9?0xffad44:0xffffec,3)
 }
}
module.exports={draw,cue}
