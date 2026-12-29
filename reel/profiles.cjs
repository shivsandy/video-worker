const {InputError}=require('./plan.cjs')
const profiles={
 preview:{width:360,height:640,fps:12,preset:'veryfast',crf:28,kbps:1200,days:1},
 standard:{width:720,height:1280,fps:24,preset:'veryfast',crf:20,kbps:5500,days:2},
 cinematic:{width:1080,height:1920,fps:30,preset:'veryfast',crf:20,kbps:8000,days:2}
}
function profile(name='standard'){
 if(typeof name!=='string'||!Object.hasOwn(profiles,name))throw new InputError('Choose preview, standard or cinematic.')
 return profiles[name]
}
module.exports={profile}
