const {test}=require('node:test'),assert=require('node:assert/strict');
const {createArticleClock,startArticleTracking}=require('../src/analytics/article-tracking.cjs');
const {createHandler,reading}=require('../api/admin-article-stats');
const {articleDocument,shell}=require('../src/editorial/article.cjs');
const {createSearchReader}=require('../api/_article-search');
const {generateKeyPairSync}=require('node:crypto');
const ID='10000000-0000-4000-8000-000000000001',PATH='/journal/'+ID;
const response=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(v){this.code=v;return this;},json(v){this.data=v;return this;}});
const req=(suffix='')=>({method:'GET',url:'/api/admin-article-stats?period=7d'+suffix});
const article={id:ID,published:{title:'검증용 글'},published_at:'2026-11-01T00:00:00Z'};
const repo={list:async()=>[article],get:async id=>id===ID?article:null};
const value=data=>({ok:true,json:async()=>data});
const noSearch=async()=>({status:'not_connected',rows:[]});
function fixture(url){const q=new URL(url).searchParams,by=q.getAll('by');return value({query:{since:q.get('since')},data:url.includes('/events/')?[
 {requestPath:PATH,eventName:'article_open',count:4,visitors:2},
 {requestPath:PATH,eventName:'article_time_10s',count:20,visitors:2},
 {requestPath:PATH,eventName:'article_read_30s',count:3,visitors:2},
 {requestPath:PATH,eventName:'article_depth_100',count:2,visitors:1}
 ]:by[0]==='referrerHostname'?[{referrerHostname:'www.google.com',visitors:2,pageviews:4}]:[{requestPath:PATH,visitors:2,pageviews:4}]});}
test('article clocks count active time only, flush once, and emit each milestone once per view',()=>{
 let time=0;const events=[],c=createArticleClock({send:n=>events.push(n),now:()=>time});
 c.sample(true,25);for(let i=1;i<=31;i++){time=i*1000;c.sample(true,i===31?100:25);}c.consult();c.consult();
 c.stop();c.stop();time+=300000;c.sample(false);c.sample(true,100);
 for(let i=0;i<30;i++){time+=1000;c.sample(true,100);}c.stop();
 for(const name of ['article_open','article_read_30s','article_read_60s','article_depth_25','article_depth_50','article_depth_75','article_depth_100','article_consult'])assert.equal(events.filter(n=>n===name).length,1,name);
 const total=events.reduce((n,e)=>n+({'article_time_10s':10,'article_time_5s':5,'article_time_1s':1}[e]||0),0);assert.equal(total,61);
});
test('a sleeping device never creates a long reading interval',()=>{let t=0;const events=[],c=createArticleClock({send:n=>events.push(n),now:()=>t});c.sample(true);t=600000;c.sample(true);c.stop();assert.deepEqual(events,['article_open']);});
test('tracker pauses hidden and idle pages and does not read user input or link query values',()=>{
 let t=0,interval;const events=[],listeners={};const body={getBoundingClientRect:()=>({width:600,top:0,bottom:2000,height:2000})};
 const doc={hidden:false,querySelector:()=>body,querySelectorAll:()=>[],addEventListener:(n,f)=>listeners[n]=f,removeEventListener(){}};
 const win={location:{href:'https://www.kactstar.com'+PATH+'?private=secret'},innerHeight:800,addEventListener:(n,f)=>listeners[n]=f,removeEventListener(){},setInterval:f=>{interval=f;},clearInterval(){}};
 const stop=startArticleTracking((...a)=>events.push(a),{doc,win,now:()=>t});
 for(let i=0;i<70;i++){t+=1000;interval();}const before=events.length;
 for(let i=0;i<20;i++){t+=1000;interval();}assert.equal(events.length,before);
 doc.hidden=true;listeners.visibilitychange();t+=100000;interval();assert.equal(events.length,before);
 doc.hidden=false;listeners.visibilitychange();listeners.click({target:{closest:()=>({href:'https://www.kactstar.com/apply?email=private'})}});stop();
 assert.ok(events.every(e=>e.length===1));assert.doesNotMatch(JSON.stringify(events),/secret|email|private/);assert.equal(events.filter(e=>e[0]==='article_consult').length,1);
});
test('dynamic public pages include the collector once; previews and error pages exclude it',()=>{
 const a={id:ID,title:'제목',summary:'소개',author:'작성자',publishedAt:'2026-11-14T00:00:00Z',body:'본문',cards:[]};
 assert.equal((articleDocument(a).match(/src="\/visitor-analytics.js"/g)||[]).length,1);
 assert.match(articleDocument(a),/data-article-reading/);assert.doesNotMatch(articleDocument(a,{preview:true}),/visitor-analytics/);
 assert.match(shell('목록','',''),/visitor-analytics/);assert.doesNotMatch(shell('오류','','','/journal',404),/visitor-analytics/);
});
test('admin report preserves per-article visitors and computes per-view active time without summing visitors',async()=>{
 const calls=[],h=createHandler({authorize:async()=>true,repo,token:()=> 'private',now:()=>new Date('2026-11-14T01:00:00Z'),fetcher:async url=>{calls.push(new URL(url));return fixture(url);},search:noSearch});
 const res=response();await h(req('&articleId='+ID),res);assert.equal(res.code,200);const a=res.data.articles[0];assert.deepEqual(a.traffic,{visitors:2,pageviews:4});assert.equal(a.reading.averageSeconds,50);assert.equal(a.reading.read30,3);assert.equal(a.search,null);assert.equal(res.data.sources[0].hostname,'www.google.com');
 for(const u of calls){assert.equal(u.searchParams.get('since'),'2026-11-07T15:00:00.000Z');assert.match(u.searchParams.get('filter'),/environment eq 'production'/);assert.match(u.searchParams.get('filter'),new RegExp(ID));assert.equal(u.searchParams.get('limit'),'100');}
 assert.doesNotMatch(JSON.stringify(res.data),/Bearer|private/);assert.equal(res.headers['Cache-Control'],'private, no-store');
});
test('every request is authorized, including cached reports, and invalid filters never reach providers',async()=>{
 let allowed=true,calls=0;const h=createHandler({authorize:async(req,res)=>{if(allowed)return true;res.status(401).json({error:'login'});return false;},repo,token:()=> 'test',fetcher:async url=>{calls++;return fixture(url);},search:noSearch});
 await h(req(),response());const first=calls;await h(req(),response());assert.equal(calls,first);allowed=false;const r=response();await h(req(),r);assert.equal(r.code,401);assert.equal(calls,first);allowed=true;
 for(const q of ['?period=forever','?period=7d&articleId=bad']){const r=response();await h({method:'GET',url:'/api/admin-article-stats'+q},r);assert.equal(r.code,400);}assert.equal(calls,first);
 const writeResponse=response();await h({...req(),method:'POST'},writeResponse);assert.equal(writeResponse.code,405);
});
test('provider failures remain unavailable, never zero, without hiding healthy search data',async()=>{
 const h=createHandler({authorize:async()=>true,repo,token:()=>null,search:async()=>({status:'connected',rows:[{path:PATH,impressions:20,clicks:2,position:5}]})});const r=response();await h(req(),r);
 assert.equal(r.data.trafficStatus,'unavailable');assert.equal(r.data.readingStatus,'unavailable');assert.equal(r.data.articles[0].traffic,null);assert.equal(r.data.articles[0].reading,null);assert.equal(r.data.articles[0].search.impressions,20);
 assert.throws(()=>reading([{requestPath:PATH,eventName:'article_open',count:-1,visitors:2}]));
});
test('event batches cannot silently exceed the providers 100-row limit',async()=>{
 const articles=Array.from({length:24},(_,i)=>({...article,id:'10000000-0000-4000-8000-'+String(i).padStart(12,'0')}));let calls=0;
 const h=createHandler({authorize:async()=>true,repo:{list:async()=>articles},token:()=> 'test',search:noSearch,fetcher:async url=>{calls++;const q=new URL(url).searchParams;assert.equal((q.get('filter').match(/\/journal\//g)||[]).length,8);return value({query:{since:q.get('since')},data:[]});}});
 const r=response();await h(req(),r);assert.equal(calls,6);assert.equal(r.data.articles.length,24);assert.equal(r.data.readingStatus,'available');
});
test('search reader uses a read-only JWT, fixed property, and separate Google search rows',async()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});let tokens=0,queries=0;
 const read=createSearchReader({credentials:()=>JSON.stringify({client_email:'reader@example.iam.gserviceaccount.com',private_key:privateKey}),fetcher:async(url,opts)=>{
  if(url.includes('oauth2')){tokens++;const assertion=opts.body.get('assertion'),payload=JSON.parse(Buffer.from(assertion.split('.')[1],'base64url'));assert.equal(payload.scope,'https://www.googleapis.com/auth/webmasters.readonly');return value({access_token:'secret-token',expires_in:3600});}
  queries++;assert.match(url,/https%3A%2F%2Fwww.kactstar.com%2F/);const body=JSON.parse(opts.body);assert.equal(body.dataState,'all');assert.equal(body.type,'web');return value({rows:[{keys:[body.dimensions[0]==='page'?'https://www.kactstar.com'+PATH:'연기 연습'],clicks:2,impressions:20,ctr:.1,position:4}]});
 }});
 const result=await read('2026-11-07','2026-11-13');assert.equal(result.status,'connected');assert.equal(result.rows[0].path,PATH);assert.equal((await read('2026-11-07','2026-11-13',PATH)).rows[0].query,'연기 연습');assert.equal(tokens,1);assert.equal(queries,2);assert.doesNotMatch(JSON.stringify(result),/secret-token|PRIVATE KEY/);
 assert.equal((await createSearchReader({credentials:()=>''})('2026-11-07','2026-11-13')).status,'not_connected');
});
