const test=require('node:test'),assert=require('node:assert/strict')
const {cache}=require('../reel/cache.cjs')
test('cache reuses moved scenes and invalidates changed visual inputs',async()=>{
 const rows=new Map(),stats={}
 const open=cache({},stats,{get:async k=>rows.has(k)?{stream:rows.get(k)}:null,put:async(k,v,o)=>{assert.equal(o.ttlDays,1);rows.set(k,v)}})
 const shot={procedural:true,start:0,duration:2,location:'city'}
 const writer=await open(shot,4,4,1)
 writer.append(Buffer.alloc(48,42));writer.append(Buffer.alloc(48,43));await writer.save()
 const hit=await open({...shot,start:7,transition:'wipe'},4,4,1)
 assert.equal(hit.read(1,Buffer.alloc(48))[0],43)
 assert.ok((await open({...shot,location:'forest'},4,4,1)).append)
 assert.equal(await open(shot,4,4,120),null)
 assert.equal(stats.scene_hits,1)
})
test('editing one scene reuses only the other and produces identical MP4 bytes to a fresh encode',async t=>{
 const fs=require('node:fs'),path=require('node:path')
 const {render}=require('../reel/encode.cjs')
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'scene-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const rows=new Map(),stats={}
 const blob={get:async k=>rows.has(k)?{stream:rows.get(k)}:null,put:async(k,v)=>rows.set(k,v)}
 async function movie(location,use){
  const shots=['room',location].map((name,i)=>({procedural:true,start:2*i,duration:2,location:name,action:'idle',camera:'static',transition:i?'dissolve':'cut'}))
  await render({duration:4,shots,quality:'preview'},dir,undefined,undefined,use?cache({},stats,blob):null)
  const file=path.join(dir,'reel.mp4'),bytes=fs.readFileSync(file)
  fs.unlinkSync(file)
  return bytes
 }
 await movie('street',true)
 const edit=await movie('bakery',true)
 assert.equal(stats.scene_hits,1)
 assert.ok(edit.equals(await movie('bakery',false)))
})
