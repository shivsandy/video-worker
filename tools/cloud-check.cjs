// Synthetic data only. Each runner independently derives the same shot
// from the workflow run ID and bakes preceding motion before seeking.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const {plan}=require('../reel/plan.cjs'),kit=require('../reel/kit.cjs')
const {terrain,sample}=require('../reel/voxel-world.cjs')
const {options,stageFrame}=require('./blender-quality.cjs')
const range=Number(process.argv[2])
if(![0,1].includes(range))throw Error('Select range 0 or 1')
const board={mode:'procedural',renderer:'stylized3d',duration:15,prompt:'A traveler walks along a shore.',characters:[{id:'traveler',accessory:'cape',hairstyle:'long'}],shots:[{duration:15,location:'beach',camera:'orbit',action:'walk'}]}
const story=plan(board)
kit.attach(story,board);kit.generate(story,process.env.GITHUB_RUN_ID||'local-fixture')
const shot=story.shots[0],base=terrain(shot)
shot.secondary=require('./dynamics.cjs').dynamics(12)
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cloud-check-'))
try{
 const frames=[]
 for(let i=0;i<4;i++)frames.push(JSON.stringify(stageFrame(sample(shot,i/12,base),shot,base.length)))
 fs.writeFileSync(path.join(dir,'settings.json'),JSON.stringify(options({style:'feature',atmosphere:false,denoise:false})))
 fs.writeFileSync(path.join(dir,'frames.jsonl'),frames.join('\n')+'\n')
 execFileSync('python3',[path.join(__dirname,'frame-client.py'),'local-test',dir,'360','640','12',String(range*2),String(range*2+2)],{stdio:'inherit',timeout:120000})
 fs.mkdirSync('proof',{recursive:true})
 for(const name of fs.readdirSync(dir).filter(f=>f.endsWith('.png')))fs.copyFileSync(path.join(dir,name),path.join('proof',name))
}finally{fs.rmSync(dir,{recursive:true,force:true})}
