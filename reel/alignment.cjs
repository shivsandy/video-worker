// Source times in seconds. FFmpeg atempo shortens every cue by the same factor.
function shape(ipa){
 if(/[bmp\s.,;:!?…]/u.test(ipa))return 'closed'
 if(/[fvθð]/u.test(ipa))return 'teeth'
 if(/[uʊɔoʃʒwɒɹ]/u.test(ipa))return 'round'
 if(/[eɛiɪjszɜ]/u.test(ipa))return 'wide'
 return 'open'
}
function align(phones,tempo){
 let prev=0
 const units=[]
 for(const {phoneme,start,end} of phones){
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<prev-1e-5||end<start)throw Error('Invalid phoneme clock')
  prev=end
  if(end===start)continue
  if(phoneme==='ː'&&units.length)units.at(-1).end=end/tempo
  else if(!['ˈ','ˌ'].includes(phoneme))units.push({shape:shape(phoneme),start:start/tempo,end:end/tempo})
 }
 if(!units.length)throw Error('Empty phoneme clock')
 let cursor=0
 return t=>{
  while(cursor<units.length&&units[cursor].end<=t)cursor++
  const unit=units[cursor]
  return unit&&unit.start<=t?unit.shape:'closed'
 }
}
function words(phones,text){
 const starts=[]
 let boundary=true
 for(const p of phones){
  if(/\s/u.test(p.phoneme))boundary=true
  else if(boundary&&/\p{L}/u.test(p.phoneme)){
   starts.push({start:p.start*1000})
   boundary=false
  }
 }
 return starts.length===text.trim().split(/\s+/).length?starts:[]
}
module.exports={align,words,shape}
