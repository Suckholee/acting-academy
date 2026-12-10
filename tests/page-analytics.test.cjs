const {test}=require('node:test'),assert=require('node:assert/strict');
const {readPageAnalytics,pageTitles}=require('../api/_page-analytics');
const {publicPagePath,pageLabel}=require('../src/analytics/page-model.cjs');
test('separates exact pages, retains article and historical dwell, and never adds exposure visitors',async()=>{
 const calls=[];const data=await readPageAnalytics({loadTitles:async()=>({}),aggregate:async(kind,by,filter)=>{
  calls.push({kind,by,filter});
  if(kind==='visits')return[{requestPath:'/about',visitors:5,pageviews:8},{requestPath:'/programs',visitors:3,pageviews:6},{requestPath:'/en/about',visitors:1,pageviews:1}];
  if(by.length===1){assert.match(filter,/section_seen','article_open/);return[{requestPath:'/about',visitors:4,count:9},{requestPath:'/programs',visitors:2,count:3}];}
  return[{requestPath:'/about',eventName:'section_time_10s',visitors:4,count:5},{requestPath:'/about',eventName:'article_time_5s',visitors:1,count:2},{requestPath:'/programs',eventName:'section_time_1s',visitors:2,count:9}];
 }});
 assert.equal(data.status,'available');const byPath=Object.fromEntries(data.pages.map(p=>[p.path,p]));assert.equal(byPath['/about'].seconds,60);assert.equal(byPath['/about'].visitors,4);assert.equal(byPath['/about'].averageSeconds,15);assert.equal(byPath['/programs'].seconds,9);assert.equal(byPath['/en/about'].visitors,0);assert.equal(byPath['/en/about'].averageSeconds,null);assert.equal(calls.length,3);
});
test('splits a truncated Others bucket until all 120 pages are individually returned',async()=>{
 const paths=Array.from({length:120},(_,i)=>'/page/'+String(i).padStart(3,'0'));let requests=0;
 const report=await readPageAnalytics({loadTitles:async()=>({}),aggregate:async(kind,by,filter)=>{
  requests++;
  if(by.length===2)return [];
  const prefixes=[...filter.matchAll(/startswith\(requestPath,'([^']*)'\)/g)].map(m=>m[1]),excluded=[...filter.matchAll(/requestPath eq '([^']*)'/g)].map(m=>m[1]);
  const selected=paths.filter(path=>path.startsWith(prefixes[0])&&!prefixes.slice(1).some(prefix=>path.startsWith(prefix))&&!excluded.includes(path));
  const rows=selected.slice(0,100).map(requestPath=>({requestPath,visitors:1,pageviews:1,count:1}));if(selected.length>100)rows.push({requestPath:'Others',visitors:20,pageviews:20,count:20});return rows;
 }});
 assert.equal(report.status,'available');assert.equal(report.pages.length,120);assert.equal(new Set(report.pages.map(p=>p.path)).size,120);assert.ok(requests<=64);assert.equal(report.pages.some(p=>p.path==='Others'),false);
});
test('failure keeps known page visits and uses null for missing dwell instead of zero',async()=>{
 const report=await readPageAnalytics({loadTitles:async()=>({}),aggregate:async(kind,by)=>{if(kind==='visits')return[{requestPath:'/about',visitors:4,pageviews:8}];if(by.length===1)throw Error('unavailable');throw Error('unavailable');}});
 assert.equal(report.status,'partial');assert.equal(report.pages[0].pageVisitors,4);assert.equal(report.pages[0].visitors,null);assert.equal(report.pages[0].seconds,null);assert.equal(report.pages[0].averageSeconds,null);
});
test('private and malformed paths are excluded; titles request only ids and public labels',async()=>{
 for(const p of ['/admin','/en/account','/audition-reservation','/audition-edit','//evil.test','/about?secret=x','/about#x','/about/<img>'])assert.equal(publicPagePath(p),false,p);
 for(const p of ['/','/about','/about.html','/en/about','/courses/camera'])assert.equal(publicPagePath(p),true,p);
 assert.equal(pageLabel('/en/about'),'아카데미 소개 · 영어');
 const id='11111111-1111-4111-8111-111111111111',paths=['/auditions/'+id,'/journal/'+id];
 const titles=await pageTitles(paths,{request:async route=>{const q=new URL(route,'https://db.test').searchParams;assert.match(q.get('select'),/^id,title:(document|published)->>title$/);assert.equal(q.get('id'),'in.('+id+')');return[{id,title:'공개 제목'}];}});assert.equal(titles[paths[0]],'공개 제목');assert.equal(titles[paths[1]],'공개 제목');
});
test('page report supports name/path search, sorting and safe individual links',()=>{
 const {document}=require('linkedom').parseHTML('<html><body></body></html>');const root=document.createElement('div');
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const pages=[{path:'/about',label:'아카데미 소개',pageVisitors:5,pageviews:9,visitors:4,seconds:40,averageSeconds:10},{path:'/programs',label:'교육과정',pageVisitors:2,pageviews:3,visitors:2,seconds:60,averageSeconds:30}];
 require('../src/analytics/page-report.cjs').renderPageReport(root,{status:'available',pages},{el,duration:n=>n===null?'—':n+'초'});
 assert.equal(root.querySelector('tbody tr a').getAttribute('href'),'/programs');assert.equal(root.querySelectorAll('tbody tr').length,2);
 const search=root.querySelector('input');search.value='/about';search.oninput();assert.equal(root.querySelectorAll('tbody tr').length,1);assert.match(root.querySelector('tbody').textContent,/아카데미 소개/);assert.equal(root.querySelector('a').getAttribute('rel'),'noopener noreferrer');search.value='없음';search.oninput();assert.match(root.querySelector('tbody').textContent,/검색 결과가 없습니다/);assert.doesNotMatch(root.textContent,/기타 공개 페이지/);
});
