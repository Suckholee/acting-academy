const {test}=require('node:test');
const assert=require('node:assert/strict');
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
test('the notice and public casting view keep all rows and filter only within each list',async()=>{
 const {document,Event,mountResults,enhanceNotice}=setup([record]);
 await mountResults(document.querySelector('h1'));
 enhanceNotice(document.querySelector('article'),record);
 assert.equal(document.querySelector('details a').getAttribute('href'),'/notices#first-round');
 assert.equal(document.querySelectorAll('.round-results[data-nosnippet]').length,2);
 for(const card of document.querySelectorAll('.round-results')){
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
