// Local-only, validated option contract. No cloud GPU or paid services.
const presets=Object.freeze({
 classic:{samples:12,detail:16,aperture:8,materials:false,fog:0},
 feature:{samples:24,detail:32,aperture:5.6,materials:true,fog:.012},
 realistic:{samples:48,detail:48,aperture:4,materials:true,fog:.018}
})
function options(input={},quality='preview',engine='cycles'){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid Blender options.')
 for(const key of Object.keys(input))if(!['style','denoise','atmosphere'].includes(key))throw Error('Unknown Blender option: '+key)
 const style=input.style??'classic'
 if(!Object.hasOwn(presets,style))throw Error('Choose classic, feature or realistic.')
 if(style!=='classic'&&engine!=='cycles')throw Error('Advanced materials require Cycles.')
 for(const key of ['denoise','atmosphere'])if(input[key]!==undefined&&typeof input[key]!=='boolean')throw Error(key+' must be boolean.')
 const p=presets[style]
 return {...p,style,preview_filter:quality==='preview'&&style!=='classic',samples:quality==='preview'&&style!=='classic'?4:p.samples,denoise:input.denoise??process.env.BLENDER_DENOISE==='1',fog:input.atmosphere===false?0:p.fog}
}
function stageFrame(frame,shot,baseCount){
 if(shot.secondary)shot.secondary.bake(frame,shot.location)
 return {...frame,baseCount,location:shot.location,lighting:shot.lighting||'day',effects:shot.effects||[]}
}
function videoFilter(settings,captions){
 return [settings.preview_filter?'hqdn3d=4:3:6:4':null,captions?'subtitles=captions.ass:fontsdir=.':null].filter(Boolean).join(',')||'null'
}
module.exports={options,stageFrame,videoFilter}
