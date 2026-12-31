const colors=['FFE3A1','9AD6FF','B4F6C7','E6BBFA']
const header=`[Script Info]
ScriptType: v4.00+
PlayResX: 360
PlayResY: 640
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Reel,DejaVu Sans,17,&H00FFFFFF,&H00FFFFFF,&H00181010,&H80101010,-1,0,0,0,100,100,0,0,1,2,1,2,24,43,126,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
function clock(t){
 const n=Math.round(t*100)
 return '0:'+String(Math.floor(n/6000)).padStart(2,'0')+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0')
}
function track(){
 const cast=new Map(),rows=[header]
 function add(start,end,speaker,text){
  if(!cast.has(speaker))cast.set(speaker,cast.size)
  const color=colors[cast.get(speaker)%4]
  // User text is never permitted to inject an ASS command.
  const clean=text.replace(/[{}\\\r\n]/g,' ').replace(/(\S{20})(?=\S)/gu,'$1 ')
  const name=speaker?speaker.slice(0,18).toUpperCase():''
  const tag=name?'{\\c&H'+color+'&}'+name+'{\\r}\\N':''
  rows.push('Dialogue: 0,'+clock(start)+','+clock(end)+',Reel,,0,0,0,,'+tag+clean+'\n')
 }
 return {add,serialize:()=>rows.join('')}
}
module.exports={track,clock}
