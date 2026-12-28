const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {parseHTML}=require('linkedom');
const {buildSync}=require('esbuild');
const vm=require('node:vm');
const {encode}=require('../src/published-editor/collection-model.cjs');
const {valid}=require('../api/site-content');
const record={id:'item-test',template:'notices.notice-card.1',visible:true,category:'',detail:'',
  values:{'p-1':'2026-12-28','h2-1':'〈악인의 방식(가제)〉 1차 오디션 합격자 명단 (3명)','p-2':'가공인 · 나가상\n나가상'}};
function setup(items, fail=false) {
 const {document,Event}=parseHTML('<html><body><main><h1>공고</h1></main><article><h2>공지</h2><p class="notice-date">게시일</p><p>본문</p></article></body></html>');
 const pages={'/collections/notices-1':encode('notices-1',items)};
 assert.ok(valid(pages));
 const module={exports:{}};
 const fetch=async(url,opts)=>{assert.equal(url,'/api/site-content?public=1');assert.equal(opts.credentials,'omit');return {ok:!fail,json:async()=>({pages})}};
 const code=buildSync({entryPoints:['src/operations/audition-results.js'],format:'cjs',bundle:true,write:false}).outputFiles[0].text;
 vm.runInNewContext(code,{document,module,fetch,location:{hash:''}});
 return {document,Event,...module.exports};
}
test('each page highlights only its own entry in the main navigation',()=>{
 for (const slug of ['notices','faq']) {
   const {document}=parseHTML(readFileSync('published-source/'+slug+'.html','utf8'));
   const current=document.querySelectorAll('#navigation a[aria-current="page"]');
   assert.deepEqual(Array.from(current,a=>a.getAttribute('href')),['/'+slug]);
 }
});
test('the notice and public casting view keep all rows and filter only within each list',async()=>{
 const {document,Event,mountResults,enhanceNotice}=setup([record]);
 await mountResults(document.querySelector('h1'));
 enhanceNotice(document.querySelector('article'),record);
 assert.equal(document.querySelector('details a').getAttribute('href'),'/notices#first-round');
 assert.equal(document.querySelectorAll('.round-results[data-nosnippet]').length,2);
 for(const card of document.querySelectorAll('.round-results')){
   const greeting=card.firstElementChild;
   assert.match(greeting.querySelector('h3').textContent,/1차 오디션 합격을 진심으로 축하드립니다/);
   assert.match(greeting.textContent,/모든 배우분께 감사드립니다/);
   assert.match(greeting.textContent,/2차 오디션 일정과 준비 사항은 합격하신 분들께 개별 문자/);
   const search=card.querySelector('input');
   assert.equal(card.querySelectorAll('li').length,3);
   for (const [term,expected] of [['나 가상',2],['무응답',0],['',3]]) {
     search.value=term;search.dispatchEvent(new Event('input'));
     assert.equal(card.querySelectorAll('li:not([hidden])').length,expected);
     assert.equal(card.querySelector('.round-empty').hidden,expected!==0);
   }
 }
});
test('no roster for hidden, expired, unrelated, malformed or incomplete notices',async()=>{
 for (const item of [{...record,visible:false},{...record,notice:{start:'',end:'2025-01-01T00:00:00.000Z',placement:'notice',link:'',image:''}},
  ...[{'h2-1':'다른 공지'},{'p-2':'가공인 · 나가상'},{'p-2':'가공인 · 나가상 · 01000000000'}].map(changes=>({...record,values:{...record.values,...changes}}))]){
   const {document,mountResults}=setup([item]);
   await mountResults(document.querySelector('h1'));
   assert.equal(document.querySelector('details'),null);
   assert.equal(document.querySelector('.round-names'),null);
 }
});
test('notice lookup errors leave a direct link without disabling casting',async()=>{
 const {document,mountResults}=setup([record],true);
 await mountResults(document.querySelector('h1'));
 assert.equal(document.querySelector('main a').getAttribute('href'),'/notices#first-round');
 assert.ok(document.querySelector('h1'));
});

test('the listing retains its results anchor when filters render before the notice loads', async()=>{
 const {document,window}=parseHTML('<html><body><main id="casting-root"></main></body></html>');
 const root=document.querySelector('main'),location=new URL('https://example.test/auditions?q=drama#first-round');
 const history={replaceState(_state,_title,path){location.href=new URL(path,location).href;}};
 let release;
 const delayed=new Promise(resolve=>{release=resolve;});
 const fetch=async url=>url==='/api/casting'?{ok:true,json:async()=>({calls:[]})}:delayed;
 const build=buildSync({entryPoints:['src/casting/app.js'],bundle:true,platform:'browser',format:'cjs',write:false});
 const module={exports:{}};
 vm.runInNewContext(build.outputFiles[0].text,{module,document,window,location,history,URL,URLSearchParams,fetch});
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(root.querySelector('.public-call-grid'),root.textContent);
 assert.equal(location.hash,'#first-round');
 assert.equal(location.search,'?q=drama');
 const box=root.querySelector('details#first-round');
 let scrolled=false;
 box.scrollIntoView=()=>{scrolled=true;};
 release({ok:true,json:async()=>({pages:{'/collections/notices-1':encode('notices-1',[record])}})});
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(box.open && scrolled);
 assert.ok(box.querySelector('.round-greeting'));
});
