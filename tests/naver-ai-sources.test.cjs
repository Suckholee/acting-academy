const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PLATFORMS,NAVER_CHANNELS,platformFilter,naverFilter,sourceName}=require('../src/analytics/source-model.cjs');
const {sanitizeVisit}=require('../src/analytics/policy.cjs');
const {createHandler}=require('../api/admin-visitor-sources');
// Evaluate only generated, static OData predicates to check category boundaries.
function matches(filter,host,tag=null){
 const js=filter.replace(/endswith\(referrerHostname, '([^']+)'\)/g,(_,suffix)=>`host.endsWith(${JSON.stringify(suffix)})`).replace(/utmSource in \(([^)]+)\)/g,'[$1].includes(tag)').replace(/referrerHostname/g,'host').replace(/utmSource/g,'tag').replace(/\beq\b/g,'===').replace(/\band\b/g,'&&').replace(/\bor\b/g,'||').replace(/\bnot\b/g,'!');
 return Function('host','tag','return '+js)(host,tag);
}
test('Naver services are exhaustive and exclusive without guessing main or short links',()=>{
 for(const [host,wanted]of [['search.naver.com','search'],['m.search.naver.com','search'],['blog.naver.com','blog'],['m.blog.naver.com','blog'],['cafe.naver.com','cafe'],['m.cafe.naver.com','cafe'],['www.naver.com','other'],['naver.me','other'],['m.naver.com','other'],['search.naver.com.evil.test',null],['google.com',null]]){
  assert.deepEqual(NAVER_CHANNELS.filter(c=>matches(naverFilter(c),host)).map(c=>c.key),wanted?[wanted]:[],host);
 }
});
test('AI referrers do not overlap Google or other platform groups',()=>{
 for(const [host,wanted]of [['gemini.google.com','gemini'],['google.com','google'],['chatgpt.com','chatgpt'],['chat.openai.com','chatgpt'],['gemini.google.com.evil.test',null]])assert.deepEqual(PLATFORMS.filter(p=>matches(platformFilter(p),host)).map(p=>p.key),wanted?[wanted]:[],host);
 assert.equal(sourceName('gemini.google.com'),'Gemini');
});
test('tag-only AI arrivals use fixed service codes without URL or arbitrary data; referrer arrivals are not counted twice',()=>{
 const {aiEntrySource,trackAIEntry}=require('../src/analytics/ai-entry.cjs');
 for(const [tag,code]of [['chatgpt.com','chatgpt'],['gemini.google.com','gemini'],['CHATGPT.COM','chatgpt'],['private',null],['chatgpt.com.evil.test',null]])assert.equal(aiEntrySource('https://www.kactstar.com/?utm_source='+tag),code);
 for(const ref of ['https://chatgpt.com/c/secret','https://chat.openai.com/','https://gemini.google.com/app/secret'])assert.equal(aiEntrySource('https://www.kactstar.com/?utm_source=chatgpt.com',ref),null);
 const calls=[];trackAIEntry((...args)=>calls.push(args),'https://www.kactstar.com/?utm_source=chatgpt.com&phone=private#private','');assert.deepEqual(calls,[['ai_tag_entry',{source:'chatgpt'}]]);
 assert.equal(sanitizeVisit({type:'pageview',url:'https://www.kactstar.com/?utm_source=chatgpt.com&phone=private'}).url,'https://www.kactstar.com/');
});
test('Naver breakdown queries distinct visitors and preserves unavailable channels as null',async()=>{
 const queries=[];
 const handler=createHandler({authorize:async()=>true,token:()=> 'test',fetcher:async url=>{
  const q=new URL(url).searchParams,f=q.get('filter');queries.push(q);
  if(f.endsWith("(referrerHostname eq 'blog.naver.com' or endswith(referrerHostname, '.blog.naver.com'))"))throw Error('unavailable');
  const isSearch=f.endsWith("(referrerHostname eq 'search.naver.com' or endswith(referrerHostname, '.search.naver.com'))");
  if(url.includes('/events/'))return{ok:true,json:async()=>({query:{since:q.get('since')},data:[{'eventData/source':'chatgpt',visitors:2,count:3}]})};
  return{ok:true,json:async()=>({query:{since:q.get('since')},data:isSearch?[{environment:'production',visitors:7,pageviews:12}]:[]})};
 }});
 const res={setHeader(){},status(){return this;},json(data){this.data=data;}};
 await handler({method:'GET',url:'/api/admin-visitor-sources?period=7d'},res);
 assert.deepEqual(res.data.aiTagEntries,[{key:'chatgpt',visitors:2,count:3},{key:'gemini',visitors:0,count:0}]);
 assert.equal(res.data.naverChannels.find(c=>c.key==='search').visitors,7);
 assert.equal(res.data.naverChannels.find(c=>c.key==='blog').visitors,null);
 assert.equal(res.data.naverChannels.find(c=>c.key==='cafe').visitors,0);
 assert(queries.filter(q=>q.get('filter').includes("'.search.naver.com'")).every(q=>q.get('by')==='environment'));
});
