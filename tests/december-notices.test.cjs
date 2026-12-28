const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
function popup(at,{hash='',hidden=false}={}){
 const {document,Event}=parseHTML('<html><body><a class="home-announcement-link" href="#announcement">공지</a></body></html>');
 const create=document.createElement.bind(document);document.createElement=tag=>{const el=create(tag);if(tag==='dialog'){el.showModal=()=>el.setAttribute('open','');el.close=()=>el.dispatchEvent(new Event('close'));}return el;};
 const state=new Map(hidden?[['kjt-notices-20261210-hidden',new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())]]:[]);
 const events={};class FakeDate extends Date {static now(){return Date.parse(at);}}
 vm.runInNewContext(fs.readFileSync('published-source/event-popup.js','utf8'),{document,Date:FakeDate,Intl,URLSearchParams,location:{pathname:'/',search:'',hash},localStorage:{getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)},history:{replaceState(){}},window:{addEventListener:(k,v)=>events[k]=v}});
 return {document,state};
}
test('December popup replaces recruitment with closure and individual audition notice',()=>{
 const {document,state}=popup('2026-12-10T12:00:00+09:00');const d=document.querySelector('dialog');
 assert.match(d.textContent,/두 회차 모두 접수 마감/);assert.match(d.textContent,/12월 28일/);
 assert.match(d.textContent,/1차 오디션 합격을 진심으로 축하드립니다/);
 assert.match(d.textContent,/2차 오디션 일정과 준비 사항은 합격하신 분들께 개별 문자로 안내/);
 assert.equal(d.querySelector('img'),null);assert.doesNotMatch(d.textContent,/신청하기/);
 d.querySelector('[data-hide]').click();assert.equal(document.querySelector('dialog'),null);assert.ok(state.has('kjt-notices-20261210-hidden'));
});
test('the results button stays outside the scrolling notice and leads directly to the roster',()=>{
 const {document}=popup('2026-12-28T17:30:00+09:00');
 const buttons=document.querySelectorAll('dialog > a.audition-results-link');
 assert.equal(buttons.length,1);
 assert.equal(buttons[0].getAttribute('href'),'/notices#first-round');
 assert.match(buttons[0].textContent,/1차 합격자 명단 보기/);
 assert.ok(buttons[0].nextElementSibling.classList.contains('event-popup-footer'));
});
test('explicit notice link reopens a hidden popup; outdated event notices expire',()=>{
 assert.equal(popup('2026-12-10T12:00:00+09:00',{hidden:true}).document.querySelector('dialog'),null);
 assert.ok(popup('2026-12-10T12:00:00+09:00',{hidden:true,hash:'#announcement'}).document.querySelector('dialog'));
 assert.equal(popup('2026-12-13T00:00:00+09:00').document.querySelector('.lecture-closed-notice'),null);
 assert.equal(popup('2026-12-29T00:00:00+09:00').document.querySelector('dialog'),null);
});
test('closed December form is hidden without JavaScript and stays closed when loaded',()=>{
 const {document}=parseHTML(fs.readFileSync('published-source/events/kim-jung-tae-20261211.html','utf8'));
 const form=document.querySelector('#event-form');assert.equal(form.hidden,true);assert.equal(document.querySelector('#event-closed').hidden,false);
 class FakeDate extends Date {static now(){return Date.parse('2026-12-10T12:00:00+09:00');}}
 vm.runInNewContext(fs.readFileSync('published-source/event-application.js','utf8'),{document,Date:FakeDate,window:{},fetch:()=>assert.fail('no submission')});
 assert.equal(form.hidden,true);assert.equal(form.querySelector('button').disabled,true);
 assert.equal(document.querySelector('#event-closed').hidden,false);
});
