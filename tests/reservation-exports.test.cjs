const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const {rosterDetails,consentLabel}=require('../src/reservations/roster-details.cjs');
const {parseTable,planImport}=require('../src/reservations/roster.cjs');
const {masterCsv,masterDocument,attendanceCsv,attendanceDocument,attendanceGroups}=require('../src/reservations/exports.cjs');
test('missing consent stays unknown, Gmail synthetic refusal is not treated as an actual choice, current website choices win',()=>{
 assert.deepEqual(rosterDetails({}),{gender:null,privacy_consent:null,consultation_consent:null});
 assert.equal(rosterDetails({application:{source:'gmail',consultation_consent:false}}).consultation_consent,null);
 assert.equal(rosterDetails({application:{privacy_consent:true,consultation_consent:false},roster_evidence:[{consultationConsent:true}]}).consultation_consent,false);
 assert.equal(rosterDetails({application:{consultation_consent:'true'}}).consultation_consent,null);
 assert.equal(rosterDetails({roster_evidence:[{privacyConsent:true},{privacyConsent:false}]}).privacy_consent,'conflict');
 assert.equal(consentLabel(null),'미확인');assert.equal(consentLabel(false),'미동의');
});
test('external CSV preserves gender and each consent with its source through duplicate import planning',()=>{
 const rows=parseTable('이름,전화번호,성별,개인정보 수집·이용 동의,상담 동의,출처\n가상,01000000001,여,동의,미동의,캐스틱\n가상,01000000001,여성,,,메일');
 const plan=planImport(rows);assert.equal(plan.ready.length,1);assert.equal(plan.ready[0].roster_evidence.length,2);
 assert.deepEqual(rosterDetails(plan.ready[0]),{gender:'여성',privacy_consent:true,consultation_consent:false});
 assert.equal(planImport(plan.ready).ready[0].roster_evidence.length,2);
 assert.equal(planImport([{name:'가상',phone:'01000000001'}]).ready[0].roster_evidence.length,0);
});
const slots=[{id:'a',starts_at:'2026-11-28T01:00:00Z',ends_at:'2026-11-28T01:15:00Z',capacity:5,enabled:true},{id:'b',starts_at:'2026-11-29T01:00:00Z',ends_at:'2026-11-29T01:15:00Z',capacity:5,enabled:true}];
const data={project:{title:'가상 <오디션>'},slots,guests:[{id:'1',name:'=가상',phone:'01000000001',gender:'여성',source:'manual',sources:['캐스틱','홈페이지'],slot_id:'a',privacy_consent:true,consultation_consent:false},{id:'2',name:'미예약',phone:'01000000002',slot_id:null,roster_evidence:[]}]};
test('master export includes everyone, separate consents and multiple channels, protects spreadsheet formulas and phone zeros',()=>{
 const csv=masterCsv(data);assert(csv.startsWith('\ufeff'));assert(csv.includes('개인정보 수집·이용 동의'));assert(csv.includes('상담 동의'));assert(csv.includes("'=가상"));assert(csv.includes('\t01000000001'));assert(csv.includes('캐스틱 / 홈페이지'));assert(csv.includes('미예약'));assert(csv.includes('미확인'));assert(csv.includes('미동의'));
 assert(!csv.includes('token'));assert(!csv.includes('reservation#'));
 assert(csv.includes('출석 확인'));assert(csv.includes('도착 시각'));assert(csv.includes('현장 메모'));
 const document=parseHTML(masterDocument(data)).document;
 assert.equal(document.querySelectorAll('tbody tr').length,2);
 assert.equal(document.querySelectorAll('.check').length,2);assert([...document.querySelectorAll('.check')].every(c=>c.textContent==='□'));
 assert(document.body.textContent.includes('미예약'));assert(document.body.textContent.includes('미동의'));assert(document.body.textContent.includes('미확인'));
 assert(!document.body.textContent.includes('출석 완료'));assert(!document.querySelector('script'));
 assert(masterDocument(data,{sort:'schedule'}).includes('예약 시간순'));
});
test('attendance is grouped by Korean date and actual booking, with five writing rows only when requested',()=>{
 assert.equal(attendanceGroups(data).length,1);assert.equal(attendanceGroups(data,{date:'2026-11-29'}).length,0);
 const html=attendanceDocument(data),doc=parseHTML(html).document;
 assert.equal(doc.querySelectorAll('tbody tr').length,1);assert(doc.body.textContent.includes('10:00–10:15'));assert(doc.body.textContent.includes('여성'));assert(!doc.body.textContent.includes('미예약'));assert(!doc.querySelector('script'));assert(!doc.querySelector('오디션'));
 const blank=parseHTML(attendanceDocument(data,{date:'2026-11-29',includeEmpty:true})).document;
 assert.equal(blank.querySelectorAll('tbody tr').length,5);assert(!blank.body.textContent.includes('=가상'));
 assert(attendanceCsv(data).includes('2026-11-28'));assert(!attendanceCsv(data).includes('미예약'));
 assert.equal(parseHTML(attendanceDocument({...data,guests:[]})).document.querySelectorAll('tbody tr').length,0);
});
