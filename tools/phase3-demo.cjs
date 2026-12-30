// Offline reproducible render for visual review. Uses bundled local speech.
const fs=require('node:fs'),path=require('node:path')
const Module=require('node:module'),load=Module._load
Module._load=function(name,...args){if(name==='node-edge-tts')return {EdgeTTS:class{async *streamAudio(){throw Error('Offline fixture')}}};return load.call(this,name,...args)}
const {plan}=require('../reel/plan.cjs'),{render}=require('../reel/encode.cjs')
const story=plan({mode:'procedural',duration:36,characters:[
 {id:'kai',skin:'#d8a88c',outfit:'#27364e',hair:'#151822',eyes:'#e55e55',build:'athletic',hairstyle:'spiky',voice:'en-US-GuyNeural'},
 {id:'ren',skin:'#bd896b',outfit:'#a34c40',hair:'#352522',eyes:'#d4c49a',build:'slim',hairstyle:'long',voice:'en-US-JennyNeural'}],
 shots:[
 {duration:12,location:'room',action:'talk',camera:'push',expression:'sad',expressions:[{actor:'ren',at:5,duration:6,expression:'happy'}],lighting:'dusk',dialogue:[{speaker:'kai',at:1,duration:4,text:'I thought we were running out of time.'},{speaker:'ren',at:6,duration:4,text:'We still have one chance.'}]},
 {duration:12,location:'street',action:'clash',camera:'track',expression:'angry',lighting:'night',effects:['rain'],moves:[{actor:'kai',action:'punch',target:'ren',at:1,duration:2},{actor:'ren',action:'kick',target:'kai',at:4,duration:2},{actor:'kai',action:'finisher',target:'ren',at:8,duration:2}],transition:'fade'},
 {duration:12,location:'forest',action:'walk',camera:'pan',lighting:'day',expression:'happy',subtitle:'The morning finally arrived.',speaker:'kai',transition:'wipe'}
 ]})
story.quality=process.argv[3]||'standard'
const dir=path.resolve(process.argv[2]||'phase3-demo');fs.mkdirSync(dir,{recursive:true})
render(story,dir).then(()=>console.log('Rendered',story.duration,story.quality,story.voiceWarning)).catch(e=>{console.error(e);process.exitCode=1})
