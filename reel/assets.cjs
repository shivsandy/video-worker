// Indexed 8x8 sprite sheet. Each column is one prop, rows are animation frames.
const tiles={
 bowl:['........','........','........','11111111','12222221','.122221.','..1111..','........'],
 egg:['...11...','..1111..','.111111.','.111111.','.111111.','.111131.','..1111..','........'],
 cake:['...3....','...1....','.111111.','11111111','43333334','41111114','43333334','11111111'],
 hammer:['..55555.','.5555555','..554...','....4...','....4...','....4...','....4...','....4...'],
 book:['........','111..111','12211221','12211221','12211221','12211221','11144111','........'],
 flame:['....3...','...33...','..333.3.','.333333.','.331133.','33111333','.311113.','..3333..']
}
const props=Object.keys(tiles),palette=[0,0xffefd9,0x439ebe,0xffab42,0x87442d,0x879599]
const sheet=Buffer.alloc(props.length*8*16)
props.forEach((name,i)=>tiles[name].forEach((row,y)=>[...row].forEach((c,x)=>{
 const pos=y*props.length*8+i*8+x
 sheet[pos]=Number(c)||0
 sheet[pos+64*props.length]=Number(name==='flame'?row[7-x]:c)||0
})))
function drawProps(b,shot,t,rect){
 for(const [i,p] of (shot.props||[]).entries()){
  const x=p.x??180+(i-((shot.props.length-1)/2))*42,y=p.y??540
  const start=props.indexOf(p.id)*8+Math.floor(t*6)%2*64*props.length
  for(let j=0;j<8;j++)for(let k=0;k<8;k++){
   const color=sheet[start+j*props.length*8+k]
   if(color)rect(b,x-16+k*4,y-32+j*4,4,4,palette[color])
  }
 }
}
const characters=['chef','guide','builder','traveler'].map((id,i)=>({id,build:['stocky','slim','athletic','slim'][i],hairstyle:i%2?'long':'short',outfit:['#e6ded3','#167970','#ba6636','#395285'][i],voice:i%2?'en-US-JennyNeural':'en-US-GuyNeural'}))
module.exports={props,characters,drawProps}
