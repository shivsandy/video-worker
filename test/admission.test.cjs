const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module')
test('private render leases enforce two slots, reclaim expiry and never release a successor',async()=>{
 const rows=new Map();let revision=0
 const mock={
  put:async(k,v,o)=>{
   assert.equal(o.access,'private');assert.equal(o.ttlDays,1)
   if(o.ifMatch?rows.get(k)?.etag!==o.ifMatch:rows.has(k))throw Error('Conflict')
   const etag=String(++revision);rows.set(k,{v,etag});return {etag}
  },
  get:async k=>rows.has(k)?{stream:rows.get(k).v,blob:{etag:JSON.stringify(rows.get(k).etag)}}:null,
  del:async(k,o)=>{if(rows.get(k)?.etag!==o.ifMatch)throw Error('Conflict');rows.delete(k)}
 }
 const load=Module._load;Module._load=function(n,...a){return n==='@vercel/blob'?mock:load.call(this,n,...a)}
 const {acquire,release,leaseMs,BusyError,estimatedBytes,maxExport}=require('../reel/admission.cjs')
 Module._load=load
 const store={access:'private'}
 const [a,b]=await Promise.all([acquire(store,1000),acquire(store,1000)])
 assert.notEqual(a.path,b.path)
 await assert.rejects(acquire(store,1001),BusyError)
 const c=await acquire(store,1000+leaseMs)
 assert.equal(c.path,a.path);assert.notEqual(c.etag,a.etag)
 await assert.rejects(release(store,a),/Conflict/)
 assert.equal(rows.get(c.path).etag,c.etag)
 await release(store,c);await release(store,b);assert.equal(rows.size,0)
 assert.equal(estimatedBytes(8000,90),maxExport)
})
