const {test}=require('node:test'),assert=require('node:assert/strict');
const {auditionSources,auditionPaths}=require('../api/_casting-analytics');
const {createHandler}=require('../api/admin-engagement');
const response=()=>({code:200,setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;return this;}});
const since='2026-11-10T15:00:00.000Z',until='2026-11-17T01:00:00.000Z';
const call='/auditions/11111111-1111-4111-8111-111111111111';
test('audition channels read only saved source, paginate past 1000 and retain missing sources',async()=>{
 const requests=[];const rows=await auditionSources({request:async route=>{
  const u=new URL(route,'https://db.test'),q=u.searchParams;requests.push(q);
  assert.equal(u.pathname,'/rest/v1/academy_casting_applications');assert.equal(q.get('select'),'entry_source:answers->>entrySource');assert.equal(q.get('order'),'id.asc');assert.deepEqual(q.getAll('created_at'),['gte.'+since,'lt.'+until]);
  return q.get('offset')==='0'?Array.from({length:1000},()=>({entry_source:'instagram'})):[{entry_source:null},{entry_source:'filmmakers'},{entry_source:'invalid'},{entry_source:'gmail'}];
 }},since,until);
 assert.equal(requests.length,2);assert.equal(requests[1].get('offset'),'1000');assert.deepEqual(Object.fromEntries(rows.map(r=>[r.source,r.auditions])),{instagram:1000,uncollected:1,filmmakers:1,unknown:1,gmail:1});
 await assert.rejects(auditionSources({request:async()=>[{name:'private'}]},since,until));
 assert.deepEqual(await auditionPaths({request:async route=>{assert.equal(new URL(route,'https://db.test').searchParams.get('select'),'id');return[{id:call.split('/').pop()}];}}),[call]);
});
test('audition traffic and dwell use a shared range and deduplicate across call paths',async()=>{
 const seen=[],counts=[];const handler=createHandler({authorize:async()=>true,token:()=> 'test',now:()=>new Date(until),getAuditionPaths:async()=>[call,call.replace(/1/g,'2')],countApplications:async route=>{counts.push(route);return route.includes('academy_casting_applications')?9:0;},fetcher:async url=>{
  const q=new URL(url).searchParams,filter=q.get('filter');seen.push(q);assert.equal(q.get('since'),since);assert.equal(q.get('until'),until);
  let data=[];
  if(filter.includes('/auditions/')){
   assert.ok(filter.includes(call));assert.ok(filter.includes(call.replace(/1/g,'2')));
   data=q.get('by')==='environment'?[{environment:'production',visitors:10,pageviews:15}]:[{eventName:'section_seen',count:12,visitors:8},{eventName:'section_time_10s',count:7,visitors:8},{eventName:'section_time_5s',count:2,visitors:2},{eventName:'section_time_1s',count:1,visitors:1}];
  }
  return{ok:true,json:async()=>({query:{since},data})};
 }});
 const res=response();await handler({method:'GET',url:'/api/admin-engagement?period=7d'},res);assert.equal(res.code,200);assert.equal(res.data.auditionApplications,9);
 const page=res.data.formPages.find(p=>p.id==='audition_application');assert.equal(page.pageVisitors,10);assert.equal(page.measuredVisitors,8);assert.equal(page.seconds,81);assert.equal(page.averageSeconds,10);
 const count=new URL(counts.find(r=>r.includes('academy_casting_applications')),'https://db.test').searchParams;assert.deepEqual(count.getAll('created_at'),['gte.'+since,'lt.'+until]);assert.equal(count.get('select'),'id');
 assert.equal(seen.filter(q=>q.get('filter').includes('/auditions/')).length,2);
});
test('audition source failure does not hide consultation totals or become a false zero',async()=>{
 const handler=require('../api/admin-application-sources').createHandler({authorize:async()=>true,now:()=>new Date(until),database:{request:async route=>{if(route.includes('academy_casting_applications'))throw Error('unavailable');return[{source:'instagram',consultations:2,events:0}];}}});
 const res=response();await handler({method:'GET',url:'/api/admin-application-sources?period=7d'},res);assert.equal(res.code,200);assert.equal(res.data.auditionSources,null);assert.equal(res.data.sources[0].consultations,2);
});
test('site dwell includes article time and uses a distinct union of measured visitors',async()=>{
 const handler=createHandler({authorize:async()=>true,token:()=> 'test',now:()=>new Date(until),getAuditionPaths:async()=>[],countApplications:async()=>0,fetcher:async url=>{
  const q=new URL(url).searchParams;let data=[];
  if(q.get('filter').includes('article_time_10s'))data=[{eventName:'section_time_10s',count:5,visitors:3},{eventName:'article_time_10s',count:4,visitors:2},{eventName:'article_time_5s',count:2,visitors:2}];
  if(q.get('filter').includes('article_open')){assert.equal(q.get('by'),'environment');data=[{environment:'production',visitors:4}];}
  return{ok:true,json:async()=>({query:{since},data})};
 }});
 const res=response();await handler({method:'GET',url:'/api/admin-engagement?period=7d'},res);assert.deepEqual(res.data.siteDwell,{seconds:100,measuredVisitors:4,averageSeconds:25});
});
test('conversion panel displays audition-only sources, period changes, and honest failures',async()=>{
 const {document}=require('linkedom').parseHTML('<html><body></body></html>'),vm=require('node:vm'),esbuild=require('esbuild');
 const code=esbuild.buildSync({stdin:{contents:"module.exports=require('./src/analytics/conversion-panel.cjs')",resolveDir:process.cwd()},bundle:true,platform:'node',write:false}).outputFiles[0].text;
 const context={document,module:{exports:{}},Date,AbortSignal,setTimeout:()=>1,clearTimeout(){}};vm.runInNewContext(code,context);
 const widget=context.module.exports.createConversionPanel({fetcher:async url=>({ok:true,json:async()=>({period:url.split('=')[1],from:'2026-11-11',through:'2026-11-17',updatedAt:until,sources:[],auditionSources:url.endsWith('7d')?null:[{source:'filmmakers',auditions:3},{source:'uncollected',auditions:4}]})})});
 widget.setActive(true);await new Promise(setImmediate);assert.match(widget.element.textContent,/필름메이커스0건0건3건/);assert.match(widget.element.textContent,/기존 신청 · 출처 미수집0건0건4건/);
 widget.setPeriod('7d');await new Promise(setImmediate);assert.equal(widget.element.querySelectorAll('tbody tr').length,0);assert.match(widget.element.textContent,/오디션 지원 유입 경로를 불러오지 못했습니다/);widget.setActive(false);
});
