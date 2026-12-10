const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {parseHTML}=require('linkedom');
const {loadApplicantPages}=require('../src/casting/list-loader.cjs');
const row=i=>({id:String(i),answers:{name:'배우 '+i,birthYear:'1995',phone:'01000000000',roles:['현옥'],consultationConsent:i%2===0},profile:{},status:'접수',created_at:'2026-11-15T00:00:00Z'});
const all=Array.from({length:121},(_,i)=>row(i+1));
test('automatically loads all 121 applicants and reports incremental pages',async()=>{
 const offsets=[],progress=[];
 const rows=await loadApplicantPages(async offset=>{offsets.push(offset);return {total:121,applications:all.slice(offset,offset+100)};},{onPage:(batch,n,total)=>progress.push([batch.length,n,total])});
 assert.deepEqual(offsets,[0,100]);assert.deepEqual(progress,[[100,100,121],[21,121,121]]);assert.equal(rows.length,121);assert.equal(rows[120].id,'121');
});
test('cancelled searches do not render old results or request more pages',async()=>{
 let active=true,calls=0,rendered=0;
 const result=await loadApplicantPages(async()=>{calls++;active=false;return {total:121,applications:all.slice(0,100)};},{isActive:()=>active,onPage:()=>rendered++});
 assert.equal(result,null);assert.equal(calls,1);assert.equal(rendered,0);
});
test('incomplete, duplicate and changing result pages stop instead of claiming completion',async()=>{
 for(const second of [{total:121,applications:[]},{total:121,applications:[row(1)]},{total:122,applications:[row(101)]}]){
  let calls=0;await assert.rejects(loadApplicantPages(async()=>calls++?second:{total:121,applications:all.slice(0,100)}));
 }
 await assert.rejects(loadApplicantPages(async()=>({total:2,applications:[row(1),row(1)]})));
 assert.deepEqual(await loadApplicantPages(async()=>({total:0,applications:[]})),[]);
});
const source=fs.readFileSync(path.join(__dirname,'../src/casting/app.js'),'utf8').replace('\nawait main();\n}', '\nreturn {applications};\n}').replace("const castingRoot=document.querySelector('#casting-root');if(castingRoot)mountCasting(castingRoot);",'');
const built=require('esbuild').buildSync({stdin:{contents:source,resolveDir:path.join(__dirname,'../src/casting'),sourcefile:'app.js'},bundle:true,format:'cjs',platform:'browser',write:false}).outputFiles[0].text;
function setup(fetchPage){
 const {document,window}=parseHTML('<html><body><main id="casting-root" class="casting-shell" data-admin="true"></main></body></html>');
 // linkedom exposes select.value as read-only; browsers support both directions.
 Object.defineProperty(window.HTMLSelectElement.prototype,'value',{configurable:true,get(){return this.querySelector('option[selected]')?.value||this.querySelector('option')?.value||'';},set(v){for(const option of this.querySelectorAll('option')){if(option.value===v)option.setAttribute('selected','');else option.removeAttribute('selected');}}});
 const module={exports:{}};
 vm.runInNewContext(built,{module,document,window,URL,URLSearchParams,Event:window.Event,history:{replaceState(){}},location:{pathname:'/admin/casting',search:''},console,setTimeout,clearTimeout,fetch:async url=>{const data=await fetchPage(new URL(url,'http://localhost'));return {ok:true,json:async()=>data};}});
 const call={id:'11111111-1111-4111-8111-111111111111',document:{title:'테스트 오디션',roles:['현옥'],accessMode:'invite'}};
 return {document,start:async()=>{const app=await module.exports.mountCasting(document.querySelector('#casting-root'));return app.applications(call);}};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('actual list UI appends all pages, keeps table mounted, and enables complete CSV only',async()=>{
 let release;const pending=new Promise(r=>release=r),offsets=[];
 const ui=setup(async url=>{const offset=Number(url.searchParams.get('offset'));offsets.push(offset);if(offset===100)await pending;return {total:121,applications:all.slice(offset,offset+100)};});
 const run=ui.start();await tick();
 const table=ui.document.querySelector('table');assert.equal(table.querySelectorAll('tbody tr').length,100);assert.equal(ui.document.querySelector('.applicant-export').disabled,true);
 release();await run;
 assert.equal(ui.document.querySelector('table'),table);assert.equal(table.querySelectorAll('tbody tr').length,121);assert.equal(table.querySelector('tbody tr:last-child td').textContent,'121');
 assert.match(ui.document.querySelector('.applicant-result-count').textContent,/121명 · 전체 표시/);assert.equal(ui.document.querySelector('.applicant-export').disabled,false);assert.deepEqual(offsets,[0,100]);
 assert(!ui.document.body.textContent.includes('지원자 더 불러오기'));
});
test('filter replacement ignores an older in-flight search',async()=>{
 let release;const pending=new Promise(r=>release=r);
 const ui=setup(async url=>{if(url.searchParams.get('status')==='검토 중')return {total:1,applications:[{...row(900),status:'검토 중'}]};await pending;return {total:121,applications:all.slice(0,100)};});
 const run=ui.start();await tick();ui.document.querySelector('[data-status="검토 중"]').click();await tick();release();await run;await tick();
 assert.equal(ui.document.querySelectorAll('tbody tr').length,1);assert.equal(ui.document.querySelector('tbody tr').dataset.applicantId,'900');assert.match(ui.document.querySelector('.applicant-result-count').textContent,/1명 · 전체 표시/);
});
test('failed second page keeps partial rows, disables export, and supports retry',async()=>{
 let fail=true;
 const ui=setup(async url=>{const offset=Number(url.searchParams.get('offset'));if(offset===100&&fail)throw Error('연결 실패');return {total:121,applications:all.slice(offset,offset+100)};});
 await ui.start();assert.equal(ui.document.querySelectorAll('tbody tr').length,100);assert.equal(ui.document.querySelector('.applicant-export').disabled,true);assert.match(ui.document.querySelector('.applicant-list-footer').textContent,/연결 실패/);
 fail=false;ui.document.querySelector('.applicant-list-footer button').click();await tick();await tick();assert.equal(ui.document.querySelectorAll('tbody tr').length,121);assert.equal(ui.document.querySelector('.applicant-export').disabled,false);
});

test('a complete review list filters instantly and explicit refresh reads the server',async()=>{
 const queries=[];
 const actors=[row(1),{...row(2),status:'검토 중'}];
 const ui=setup(async url=>{
  queries.push(url);
  const status=url.searchParams.get('status');
  const results=status?actors.filter(actor=>actor.status===status):actors;
  return {total:results.length,applications:results};
 });
 await ui.start();
 ui.document.querySelector('[data-status="검토 중"]').click();
 assert.equal(ui.document.querySelectorAll('tbody tr').length,1);
 assert.equal(ui.document.querySelector('tbody tr').dataset.applicantId,'2');
 assert.equal(queries.length,1);
 ui.document.querySelector('[data-status=""]').click();
 assert.equal(ui.document.querySelectorAll('tbody tr').length,2);
 assert.equal(queries.length,1);
 const refresh=[...ui.document.querySelectorAll('button')].find(b=>b.textContent==='새로고침');
 await refresh.onclick();
 assert.equal(queries.length,2);
});

test('a bounded initial review slice displays while its exact total is still being fetched',async()=>{
 const offsets=[],progress=[];
 const actors=Array.from({length:153},(_,i)=>row(i+1));
 const results=await loadApplicantPages(async offset=>{
  offsets.push(offset);
  return offset===0?{total:null,hasMore:true,applications:actors.slice(0,150)}:{total:153,applications:actors.slice(offset)};
 },{onPage:(_,loaded,total)=>progress.push([loaded,total])});
 assert.deepEqual(offsets,[0,150]);
 assert.deepEqual(progress,[[150,null],[153,153]]);
 assert.deepEqual(results,actors);
});
