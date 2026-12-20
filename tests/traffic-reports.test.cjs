const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHandler}=require('../api/admin-traffic-reports');
const {analytics,bounds,validDay}=require('../src/analytics/report-data.cjs');
const {archive}=require('../src/analytics/report-archive.cjs');
const {safeReturn}=require('../src/admin/navigation.cjs');
const now=()=>new Date('2027-01-01T01:00:00Z');
function fakeStorage(){
 const items=new Map();
 return {items,async read(d,n){return items.get(n+d);},async save(r){items.set(r.days+r.day,r);return true;},async list(n){return [...items.values()].filter(r=>r.days===n).map(r=>r.day);}};
}
async function get(fn,query='',headers={}){
 const res={code:200,status(n){this.code=n;return this;},setHeader(){},json(v){this.data=v;}};
 await fn({url:'/api/admin-traffic-reports'+query,method:'GET',headers},res);
 return res;
}
function buildMock(calls=[],count=async()=>2){
 return analytics({token:()=> 'fixture',count,fetcher:async url=>{
  const q=new URL(url).searchParams;calls.push(q);
  const by=q.get('by');
  const rows={
   environment:[{environment:'production',visitors:8,pageviews:24}],
   eventName:[{eventName:'section_seen',visitors:4,count:9},{eventName:'section_time_10s',visitors:3,count:5}],
   referrerHostname:[{referrerHostname:'m.search.naver.com',visitors:6,pageviews:9}],
   requestPath:[{requestPath:'/admin',visitors:2,pageviews:6},{requestPath:'/trainers',visitors:3,pageviews:4}]
  };
  return {ok:true,json:async()=>({query:Object.fromEntries(q),data:rows[by]})};
 }});
}
test('KST dates and safe login return',()=>{
 assert.equal(validDay('2026-02-29'),false);
 assert.deepEqual(bounds('2026-12-31',1,now()),{since:'2026-12-30T15:00:00.000Z',until:'2026-12-31T15:00:00.000Z'});
 assert.equal(safeReturn('/admin/traffic-reports?days=3'),'/admin/traffic-reports?days=3');
});
test('deny anonymous requests and invalid scheduler credentials before analytics',async()=>{
 const handler=createHandler({secret:()=> 'fixture',authorize:async(_,res)=>{res.status(401);return false;}});
 assert.equal((await get(handler)).code,401);
 assert.equal((await get(handler,'',{authorization:'Bearer invalid'})).code,401);
});
test('archive completed days only, align live comparison cutoff and exclude admin pages',async()=>{
 const calls=[],storage=fakeStorage(),handler=createHandler({storage,build:buildMock(calls),now,authorize:async()=>true});
 for(const q of ['?date=2027-02-01','?date=2026-02-30','?days=32','?date=../'])assert.equal((await get(handler,q)).code,400);
 const r=(await get(handler)).data.report;
 assert.equal(r.day,'2026-12-31');assert.equal(r.saved,true);assert.equal(r.pages.length,1);
 assert.equal(r.sources[0].name,'네이버');assert.equal(r.engagement.seconds,50);assert.equal(r.applications,2);
 const before=calls.length;
 await get(handler);assert.equal(calls.length,before);
 const live=(await get(handler,'?date=2027-01-01&days=3')).data.report;
 assert.equal(live.live,true);assert.equal(live.saved,false);assert.equal(live.daily.length,3);
 assert.equal(storage.items.size,1);assert.equal(live.visitors,8);
 assert.ok(calls.some(q=>q.get('since')==='2026-12-26T15:00:00.000Z'&&q.get('until')==='2026-12-29T00:59:59.999Z'));
});
test('scheduled job writes a daily and rolling report only once',async()=>{
 const calls=[],storage=fakeStorage(),fn=createHandler({storage,build:buildMock(calls),now,secret:()=> 'fixture'});
 const run=()=>get(fn,'',{authorization:'Bearer fixture'});
 assert.equal((await run()).code,200);const n=calls.length;
 await run();assert.equal(calls.length,n);assert.equal(storage.items.size,2);
});
test('missing inquiry counts remain unknown and partial reports are retried',async()=>{
 const storage=fakeStorage(),fn=createHandler({now,storage,build:buildMock([],async()=>{throw Error();}),authorize:async()=>true});
 const r=(await get(fn)).data.report;
 assert.equal(r.partial,true);assert.equal(r.applications,null);assert.equal(r.saved,false);assert.equal(storage.items.size,0);
});
test('public bucket is never accepted for report access',async()=>{
 const a=archive({getBucket:async()=>({data:{public:true}})});
 await assert.rejects(a.read('2026-12-31',1),/private_storage/);
 await assert.rejects(a.save({day:'2026-12-31',days:1}),/private_storage/);
});
test('dashboard loads only after login, switches dates, and prints the selected report',async()=>{
 const {parseHTML}=require('linkedom'),vm=require('node:vm'),esbuild=require('esbuild');
 const js=esbuild.buildSync({entryPoints:['src/admin/shell.js'],bundle:true,platform:'browser',write:false}).outputFiles[0].text;
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 for(const authenticated of [false,true]){
  const {document}=parseHTML('<html><head></head><body><main id="academy-admin-root"></main></body></html>');
  const calls=[],handler=createHandler({authorize:async()=>true,build:buildMock(),storage:fakeStorage()});
  let redirect,printed=false;
  const location={pathname:'/admin/traffic-reports',href:'https://example.org/admin/traffic-reports',search:'',hash:'',replace(url){redirect=url;}};
  class Observer{observe(){}}
  const context={document,location,window:{addEventListener(){},print(){printed=true;}},URL,URLSearchParams,history:{replaceState(){}},MutationObserver:Observer,ResizeObserver:Observer,requestAnimationFrame(){},
   fetch:async url=>{calls.push(url);return {ok:true,json:async()=>url==='/api/admin-auth'?{authenticated}:(await get(handler,url.slice(url.indexOf('?')))).data};}};
  vm.runInNewContext(js,context);await flush();
  if(!authenticated){assert.equal(calls.length,1);assert.match(redirect,/^\/admin\?next=/);continue;}
  assert.match(document.body.textContent,/보관 완료/);assert.match(document.body.textContent,/네이버/);
  const click=async title=>{[...document.querySelectorAll('button')].find(b=>b.textContent===title).click();await flush();};
  await click('3일');assert.equal(document.querySelectorAll('.tr-row').length,3);
  await click('오늘');assert.match(document.body.textContent,/집계 중/);
  await click('인쇄 · PDF 저장');assert.equal(printed,true);
 }
});

test('complete reports stop in the last hour and accept second-resolution closing timestamps',async()=>{
 const build=analytics({token:()=> 'fixture',count:async()=>0,fetcher:async url=>{
  const q=new URL(url).searchParams;
  assert.match(q.get('until'),/T14:59:59.999Z$/);
  return {ok:true,json:async()=>({data:[],query:{since:q.get('since'),until:q.get('until').replace('.999Z','.000Z')}})};
 }});
 const report=await build('2026-12-31',3,now());
 assert.equal(report.partial,false);
});
