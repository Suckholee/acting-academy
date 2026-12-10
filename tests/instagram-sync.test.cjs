const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {normalize,createService,client}=require('../api/_instagram');
const now=Date.parse('2026-11-12T07:00:00Z'),at=new Date(now).toISOString(),token='test-only-token-'.repeat(4);
const raw={id:'1234',caption:'원문 그대로\n#연기 <script>alert(1)</script>',timestamp:at,permalink:'https://www.instagram.com/p/Example_123/',media_type:'IMAGE',media_url:'https://test.cdninstagram.com/photo.jpg'};
const post=normalize(raw);
function setup(initial={}){let row={account:'kactstar',user_id:'123',access_token:token,refreshed_at:at,synced_at:null,posts:[],...initial},calls=0;return {repo:{get:async()=>structuredClone(row),claim:async()=>true,patch:async value=>Object.assign(row,value),save:async value=>{row={...value};}},graph:{identity:async()=>({id:'123',username:'kactstar'}),media:async()=>{calls++;return[post];},refresh:async()=>({token:'refreshed-token',expiresIn:5000})},row:()=>row,calls:()=>calls};}
test('keeps captions and carousel order, rejects unsafe URLs and incomplete albums',()=>{
 assert.equal(post.caption,raw.caption);
 const album=normalize({...raw,media_type:'CAROUSEL_ALBUM',children:{data:[raw,{media_type:'VIDEO',media_url:'https://a.fbcdn.net/movie.mp4',thumbnail_url:'https://a.fbcdn.net/poster.jpg'}]}});
 assert.deepEqual(album.media.map(item=>item.type),['IMAGE','VIDEO']);assert.equal(album.media[1].poster,'https://a.fbcdn.net/poster.jpg');
 for(const value of ['javascript:alert(1)','https://cdninstagram.com.evil.test/a','https://user:password@test.cdninstagram.com/a'])assert.throws(()=>normalize({...raw,media_url:value}));
 assert.throws(()=>normalize({...raw,permalink:'https://instagram.com.evil.test/p/a/'}));
 assert.throws(()=>normalize({...raw,media_type:'CAROUSEL_ALBUM',children:{data:[raw],paging:{next:'more'}}}));
});
test('connects only the academy account and never returns credentials',async()=>{
 const fixture=setup(),service=createService({...fixture,now:()=>now});
 const result=await service.connect(token);assert.equal(result.postCount,1);assert.equal(fixture.row().access_token,token);
 const state=await service.status();assert.doesNotMatch(JSON.stringify(state),/access_token|test-only-token/);
 fixture.graph.identity=async()=>({id:'456',username:'personal'});
 await assert.rejects(()=>createService({...fixture,now:()=>now}).connect(token));assert.equal(fixture.row().user_id,'123');
});
test('cache prevents repeated upstream calls and replacements mirror edits and removals',async()=>{
 const fixture=setup({posts:[{...post,id:'old'}]}),service=createService({...fixture,now:()=>now});
 const first=await service.sync();assert.equal(fixture.calls(),1);assert.deepEqual(first.posts,[post]);assert.doesNotMatch(JSON.stringify(first),/access_token|test-only-token/);
 await service.sync();assert.equal(fixture.calls(),1);
 fixture.graph.media=async()=>[];const empty=await service.sync(true);assert.deepEqual(empty.posts,[]);assert.deepEqual(fixture.row().posts,[]);
});
test('failed sync preserves last snapshot and reports stale, never leaking provider errors',async()=>{
 const fixture=setup({posts:[post],synced_at:new Date(now-600000).toISOString()});fixture.graph.media=async()=>{throw Error(token);};
 const result=await createService({...fixture,now:()=>now}).sync();assert.equal(result.stale,true);assert.deepEqual(result.posts,[post]);assert.equal(fixture.row().last_error,'sync_failed');assert.doesNotMatch(JSON.stringify(result),/test-only-token/);
});
test('rotated token is saved before fetching media; lock prevents parallel refresh',async()=>{
 const fixture=setup({refreshed_at:new Date(now-8*86400000).toISOString()});
 fixture.graph.media=async(id,actual)=>{assert.equal(actual,'refreshed-token');assert.equal(fixture.row().access_token,'refreshed-token');return[post];};
 await createService({...fixture,now:()=>now}).sync();assert.equal(fixture.row().token_expires_at,new Date(now+5000000).toISOString());
 fixture.repo.claim=async()=>false;fixture.graph.media=()=>assert.fail();const result=await createService({...fixture,now:()=>now}).sync(true);assert.equal(result.stale,true);
});
test('graph pagination uses trusted endpoint and does not follow arbitrary next URLs',async()=>{
 let count=0;const graph=client({fetcher:async(url,options)=>{count++;assert.equal(options.headers.Authorization,'Bearer '+token);assert.equal(new URL(url).hostname,'graph.instagram.com');if(count===2)assert.equal(new URL(url).searchParams.get('after'),'cursor-two');return{ok:true,json:async()=>count===1?{data:[raw],paging:{next:'https://evil.test/steal',cursors:{after:'cursor-two'}}}:{data:[{...raw,id:'5678'}]}};}});
 assert.equal((await graph.media('123',token)).length,2);assert.equal(count,2);
});
test('public endpoint failures and admin reads do not expose credentials',async()=>{
 const response=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(data){this.data=data;return this;}});
 const r=response();await require('../api/instagram').createHandler({service:{sync:async()=>{throw Error(token);}}})({method:'GET'},r);assert.equal(r.code,503);assert.doesNotMatch(JSON.stringify(r.data),/test-only-token/);
 const denied=response();await require('../api/admin-instagram').createHandler({requireAdmin:async(req,res)=>{res.status(401).json({error:'login'});return false;},service:{status:()=>assert.fail()}})({method:'GET'},denied);assert.equal(denied.code,401);
});
test('renders original caption safely and includes every carousel item and video controls',async()=>{
 const {document}=require('linkedom').parseHTML('<html><body><section data-instagram-feed data-instagram-limit="3" hidden><div data-instagram-posts></div><p role="status"></p><button data-instagram-more hidden></button></section></body></html>');
 const album={...post,media:[...post.media,{type:'VIDEO',url:'https://test.fbcdn.net/movie.mp4',poster:null}]};
 vm.runInNewContext(fs.readFileSync('src/instagram/instagram.js','utf8'),{document,Intl,Date,window:{matchMedia:()=>({matches:true})},fetch:async()=>({ok:true,json:async()=>({posts:[album,post,post,post],stale:false})})});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(document.querySelector('.academy-instagram-caption').textContent,raw.caption);assert.equal(document.querySelectorAll('script').length,0);assert.equal(document.querySelectorAll('.academy-instagram-card').length,3);assert.equal(document.querySelectorAll('.academy-instagram-frame').length,4);assert.equal(document.querySelector('video').controls,true);assert(document.querySelector('.academy-instagram-card').hasAttribute('data-no-translate'));assert.equal(document.querySelector('[data-instagram-feed]').hidden,false);
 document.querySelector('[data-instagram-more]').click();assert.equal(document.querySelectorAll('.academy-instagram-card').length,4);assert.equal(document.querySelector('[data-instagram-more]').hidden,true);
});
test('database isolates tokens and admits only one sync lease',async()=>{
 const {PGlite}=require('@electric-sql/pglite'),db=new PGlite();
 try{await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');const sql=fs.readFileSync('supabase/migrations/20261112_instagram_sync.sql','utf8');await db.exec(sql);await db.exec(sql);
 await db.exec("insert into academy_instagram_sync(account,user_id,access_token) values ('kactstar','123','private');");
 const rights=await db.query("select has_table_privilege('anon','academy_instagram_sync','select') as anon,has_table_privilege('authenticated','academy_instagram_sync','select') as authenticated,has_function_privilege('anon','claim_instagram_sync(boolean)','execute') as rpc");assert.deepEqual(rights.rows,[{anon:false,authenticated:false,rpc:false}]);
 assert.equal((await db.query('select claim_instagram_sync() as claimed')).rows[0].claimed,true);assert.equal((await db.query('select claim_instagram_sync(true) as claimed')).rows[0].claimed,false);
 }finally{await db.close();}
});
