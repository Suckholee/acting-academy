const {test}=require('node:test'),assert=require('node:assert/strict');
const {repository}=require('../api/_audition-reservations');
test('valid personal links display only their owner identity on view and booking',async()=>{
 const id='438d864c-e99b-4116-9815-6137c927d3f1',hash='a'.repeat(64),seen=[];
 const repo=repository({request:async(route)=>{seen.push(route);if(route.startsWith('/rest/v1/rpc/'))return {guest:{name:'이**',slot_id:'slot',revision:2},slots:[]};const query=new URL(route,'https://example.test').searchParams;assert.equal(query.get('id'),'eq.'+id);assert.equal(query.get('token_hash'),'eq.'+hash);assert.equal(query.get('revoked'),'eq.false');assert.equal(query.get('select'),'name,phone');return [{name:'이석호',phone:'01012345678'}];}});
 for(const result of [await repo.view(id,hash),await repo.book(id,hash,'slot',1)])assert.deepEqual(result.guest,{name:'이석호',phone:'01012345678',slot_id:'slot',revision:2});
 assert.equal(seen.length,4);
});
test('invalid, expired and rate-limited links never read personal identity',async()=>{
 for(const error of ['invalid_link','expired','rate_limited']){let requests=0;const repo=repository({request:async()=>{requests++;return {error};}});assert.deepEqual(await repo.view('invalid','hash'),{error});assert.equal(requests,1);}
});
test('link revoked or rotated between checks returns no identity',async()=>{
 const repo=repository({request:async(route)=>route.includes('/rpc/')?{guest:{name:'이**'}}:[]});assert.deepEqual(await repo.view('id','hash'),{error:'invalid_link'});
});
