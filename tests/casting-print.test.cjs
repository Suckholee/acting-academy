const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const {loadPrintRows,printDocument}=require('../src/casting/print.cjs');
const applicant=i=>({id:String(i),answers:{name:'배우 '+i,roles:['현옥','희나'],birthYear:'1995',phone:'01000123456',email:'exclude@example.com',notes:'PRIVATE NOTE'},profile:{path:'PRIVATE FILE'}});

test('print loads every page and keeps only the requested roster fields',async()=>{
 const all=Array.from({length:205},(_,i)=>applicant(i)),offsets=[];
 const rows=await loadPrintRows(async offset=>{offsets.push(offset);return {total:all.length,applications:all.slice(offset,offset+100)};});
 assert.deepEqual(offsets,[0,100,200]);assert.equal(rows.length,205);
 assert.deepEqual(Object.keys(rows[0]),['name','roles','birthYear','phone','consultationConsent']);
 assert.equal(rows[204].name,'배우 204');assert.equal(rows[0].phone,'01000123456');
});
test('incomplete, duplicate and changing results never produce a partial print list',async()=>{
 for(const pages of [
  [{total:2,applications:[applicant(1)]},{total:2,applications:[]}],
  [{total:2,applications:[applicant(1)]},{total:2,applications:[applicant(1)]}],
  [{total:2,applications:[applicant(1)]},{total:3,applications:[applicant(2)]}]
 ]){let i=0;await assert.rejects(loadPrintRows(async()=>pages[i++]));}
 let calls=0;await assert.rejects(loadPrintRows(async()=>{if(calls++)throw Error('connection failed');return {total:2,applications:[applicant(1)]};}),/connection failed/);
});
test('empty results and closing the preview stop safely',async()=>{
 assert.deepEqual(await loadPrintRows(async()=>({total:0,applications:[]})),[]);
 let active=true,calls=0;
 const rows=await loadPrintRows(async()=>{calls++;active=false;return {total:2,applications:[applicant(1)]};},{isActive:()=>active});
 assert.equal(rows,null);assert.equal(calls,1);
});
test('print table escapes applicant text and has numbered roster columns with repeating headers',async()=>{
 const rows=await loadPrintRows(async()=>({total:1,applications:[{...applicant(1),answers:{...applicant(1).answers,name:'<img src=x onerror=alert(1)>',roles:['현옥','<script>alert(1)</script>']}}]}));
 const html=printDocument('<오디션>',rows,{role:'현옥',status:'접수',q:'<검색>',consultation:'declined'}),doc=parseHTML(html).document;
 assert.deepEqual([...doc.querySelectorAll('th')].map(n=>n.textContent),['순번','이름','출생연도','연락처','지원 배역','상담 동의','현장 확인']);
 assert.equal(doc.querySelectorAll('tbody tr').length,1);assert.equal(doc.querySelectorAll('tbody td').length,7);
 assert.equal(doc.querySelector('tbody td:first-child').textContent,'1');
 assert.equal(doc.querySelector('tbody td:nth-child(6)').textContent,'미동의');
 assert.equal(doc.querySelector('tbody td:last-child').textContent,'');
 assert.equal(doc.querySelectorAll('script,img').length,0);assert.equal(doc.querySelectorAll('.role').length,2);
 assert.equal(doc.querySelector('td:nth-child(2)').textContent,'<img src=x onerror=alert(1)>');
 assert.match(doc.body.textContent,/상담 동의: 미동의/);assert.match(doc.body.textContent,/01000123456/);
 assert.doesNotMatch(html,/exclude@example.com|PRIVATE NOTE|PRIVATE FILE/);
 assert.match(html,/thead\{display:table-header-group\}/);assert.match(html,/@page\{size:A4 portrait/);
});
