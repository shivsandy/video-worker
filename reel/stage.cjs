const {smooth}=require('./motion.cjs')
const interactions=['hold','lift','pour','stir','crack','hammer','open']
const views=['front','left','right','back']
const accessories=['cape','cap','apron','scarf','vest','none']
const settings=['workshop','classroom','library','bakery','station','office','market','garden','space','rooftop','temple','harbor','river','waterfall','canyon']
function grip(kind,t,d){
 const u=t/d,a=smooth(u*4),b=smooth((u-.68)*4),wave=Math.sin(t*7)
 switch(kind){
  case 'open':return [38,22-6*a]
  case 'hold':return [39,27+wave*1.4]
  case 'stir':return [2+13*Math.cos(t*5),12+wave*4]
  case 'crack':return [18-12*a+14*b,24-30*a+8*Math.sin(Math.PI*u)]
  case 'hammer':return [26,5+29*wave]
  case 'pour':return [25-22*a,28-35*a+22*b]
  case 'lift':return [20,34-54*a+54*b]
  default:return [21,14]
 }
}
// Stance moves against the hip; the swing foot arcs forward.
function stride(distance,side){
 const phase=((distance/40+(side<0?.5:0))%1+1)%1
 return phase<.5?[10-phase*40,0]:[-10+20*smooth(2*phase-1),13*Math.sin(Math.PI*(2*phase-1))]
}
function decorate(b,shot,r,e,line){
 const loc=shot.location
 const box=(...a)=>r(b,...a),dot=(...a)=>e(b,...a)
 if(['kitchen','bakery','room','workshop','library','office','classroom'].includes(loc)){
  for(let i=0;i<18;i++)box(i*22,458,2,182,0x453749)
  for(let y=464;y<640;y+=23)box(0,y,360,2,0x493c45)
  box(0,0,360,18,0x423451);box(0,18,360,4,0xc69773)
  box(0,444,360,12,0x493b49)
  for(let i=0;i<3;i++){
   box(57+i*120,22,2,58,0x352e3d);dot(58+i*120,83,23,10,0x453349);dot(58+i*120,88,17,5,0xffda91)
  }
  if(loc==='classroom'||loc==='office'){
   box(25,140,310,158,0x463246);box(31,146,298,146,loc==='office'?0x6c97a9:0x245554)
   for(let i=0;i<6;i++)box(52,164+i*18,70+(i*47)%165,3,0xd4e5cf)
  }else if(loc==='workshop'){
   box(13,145,334,163,0x403346)
   for(let i=0;i<8;i++){box(32+i*40,179,6,74,0xb07644);box(21+i*40,172,28,16,0xb4b4b8)}
  }else if(loc!=='room'){
   for(let j=0;j<3;j++){
    box(181,157+j*52,179,8,0x453440)
    for(let i=0;i<7;i++){
     const x=187+i*25,y=157+j*52,h=19+(i*19+j*31)%20
     box(x,y-h,18,h,[0xcf8766,0x658b88,0xe1b872,0x9b5161][(i+j)%4])
     box(x,y-h,18,4,0xf7d2a2);box(x+4,y-13,10,6,0xf4dfc9)
    }
   }
   if(loc==='bakery'){
    box(8,353,148,92,0x603e36);box(6,352,152,6,0xf0c186)
    for(let i=0;i<4;i++){
     const x=30+i*35
     dot(x,343,16,11,0xe4a154)
     for(let j=-1;j<=1;j++)box(x+j*7,335,3,6,0xffda89)
    }
   }
   if(loc==='kitchen'){box(17,360,108,84,0x373446);box(25,380,91,53,0x7c4339);box(34,389,73,34,0xe79045)}
  }
 }else if(loc==='space'){
  box(0,0,360,460,0x101630)
  for(let i=0;i<125;i++)box(i*97%360,i*i*13%455,2,2,0xc4dafa)
  dot(228,183,78,78,0xcf8059);dot(218,172,67,66,0xf0ba7e)
  for(let i=0;i<5;i++)box(166,150+i*15,113,5,0xd99262)
 }else if(['temple','castle','tower','village','market','station','rooftop'].includes(loc)){
  const h={temple:215,castle:175,tower:95,village:283,market:306,station:254,rooftop:365}[loc]
  for(let i=0;i<5;i++){
   const x=i*76-10,y=h+(i%2)*24
   box(x,y,74,460-y,0x655065);box(x+6,y+7,62,450-y,0xae7864)
   box(x+22,382,32,78,0x382f41)
   for(let k=0;k<4;k++)box(x+k*19,y-14,17,21,loc==='market'&&k%2?0xffdb94:0x783c42)
   for(let j=y+20;j<360;j+=43)box(x+24,j,22,25,0xffc879)
  }
  if(loc==='station'){dot(180,241,28,28,0xffe7b9);line(b,[180,241],[180,220],3,0x342537);line(b,[180,241],[196,245],3,0x342537)}
 }else if(loc==='harbor'||loc==='beach'){
  for(let i=0;i<7;i++)box(i*60,406,9,61,0x593d40)
  if(loc==='harbor'){box(0,411,360,10,0x553c3f);box(55,235,5,148,0x453442);box(60,246,69,61,0xffe7cb)}
 }else if(['forest','garden','meadow','snow'].includes(loc)){
  for(let i=0;i<75;i++){const x=i*139%360,y=455+i*79%150;box(x,y,2,9,0x25493e);dot(x,y,3,2,loc==='snow'?0xe4f4ff:i%2?0xe3ad65:0xd97372)}
 }
}
module.exports={interactions,views,accessories,settings,grip,stride,decorate}
