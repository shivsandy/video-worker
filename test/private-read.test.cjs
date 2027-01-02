const test=require('node:test'),assert=require('node:assert/strict')
const {reader}=require('../reel/private-read.cjs')
const path='jobs/12345678-1234-1234-1234-123456789abc.json',opts={storeId:'fixture',access:'private'}
const sdk={get:async()=>{throw Error('Vercel Blob: Failed to fetch blob: 403 Forbidden')},
 issueSignedToken:async o=>{assert.equal(o.pathname,path);assert.deepEqual(o.operations,['get']);assert.ok(o.validUntil<=Date.now()+60000);return 'test'},
 presignUrl:async(t,o)=>{assert.equal(o.useCache,false);return {presignedUrl:'https://example.test'}}}
test('delegated private reads preserve versions and distinguish absence from denial',async()=>{
 const read=status=>reader(sdk,async()=>new Response('{}',{status,headers:{etag:'"v1"'}}))(path,opts)
 assert.equal((await read(200)).blob.etag,'"v1"')
 assert.equal(await read(404),null)
 await assert.rejects(read(403),/403/)
 await assert.rejects(reader(sdk)('other.json',opts),/403/)
 await assert.rejects(reader(sdk)(path,{access:'public'}),/403/)
})
