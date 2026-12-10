const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {parseHTML}=require('linkedom'),{buildSync}=require('esbuild'),vm=require('node:vm');
const {messageRoute}=require('../src/messaging/route.cjs'),{templates}=require('../src/messaging/model.cjs');
test('project context always selects personal reservation messaging, including old or conflicting URLs',()=>{
 assert.equal(messageRoute('').source,'reservation');assert.equal(messageRoute('?source=casting').source,'casting');assert.equal(messageRoute('?source=consultation').templateId,'consultation-receipt');
 const route=messageRoute('?source=casting&projectId=project&stage=confirmed');assert.equal(route.source,'reservation');assert.equal(route.projectId,'project');assert.equal(route.templateId,'reservation-confirmed');
});
test('project tabs preserve message drafts and keep all recipient queries scoped to the project',async()=>{
 const {document,window}=parseHTML('<html><body><main id="reservation-admin"></main></body></html>');window.HTMLElement.prototype.scrollIntoView=function(){};
 const project={id:randomUUID(),title:'한 프로젝트',is_open:false},guest={id:randomUUID(),name:'가상 신청자',phone:'01000000001',source:'manual',birth_date:'1995-06-15',invitation_status:'pending',link:'/audition-reservation#test'},slot={id:randomUUID(),starts_at:'2026-11-29T01:00:00Z',ends_at:'2026-11-29T02:00:00Z',capacity:10,enabled:true};
 const person={...guest,source:'reservation',projectId:project.id,reservationCode:guest.id,title:project.title,eligible:true,status:'미예약',messageConfirmed:false,invitationStatus:'발송 대기',reservationLink:'https://example.test'+guest.link};
 const paths=[],location={href:'https://example.test/admin/audition-reservations?projectId='+project.id,search:'?projectId='+project.id,origin:'https://example.test'};
 const history={replaceState(_a,_b,value){const url=new URL(value,location.href);location.href=url.href;location.search=url.search;}};
 const context={document,URL,URLSearchParams,Intl,Date,AbortController,console,location,history,window:{history},setTimeout,clearTimeout,setInterval(){},crypto:{randomUUID},fetch:async(url,options={})=>{
  paths.push(String(url));let data;
  if(url==='/api/admin-auth')data={authenticated:true};
  else if(url==='/api/admin-messages')data={templates,projects:[project],calls:[],campaigns:[]};
  else if(url.startsWith('/api/admin-messages?'))data={people:[person],more:false};
  else if(options.method==='POST')data={created:0,review:[]};
  else if(url.includes('?projectId='))data={project,guests:[guest],slots:[slot]};
  else data={projects:[project]};
  return {ok:true,json:async()=>data};
 }};
 vm.createContext(context);vm.runInContext(buildSync({entryPoints:['src/reservations/admin.js'],bundle:true,write:false,format:'iife'}).outputFiles[0].text,context);
 const settle=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r));};await settle();
 const click=async name=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent===name);assert(button,name);await button.onclick();await settle();};
 assert.equal(document.querySelector('.guest-roster-table tbody tr').dataset.guestId,guest.id);assert(!document.querySelector('.guest-roster-table').textContent.includes(guest.id));
 assert.equal(document.querySelector('.guest-roster-table thead th:nth-child(3)').textContent,'생년월일 · 나이');
 assert.match(document.querySelector('.guest-birth-date').textContent,/^1995-06-15 · \d+세$/);
 assert.deepEqual([...document.querySelectorAll('.guest-progress-heading')].map(cell=>cell.textContent),['1차 신청','1차 문자','시간표 확정','2차 문자','3차 문자']);
 assert.deepEqual([...document.querySelectorAll('.guest-progress-cell')].map(cell=>cell.textContent),['완료','대기','미확정','예약 전','예약 전']);
 await click('안내문 · 문자 준비');
 assert(document.querySelector('.project-messages'));assert(!document.querySelector('.project-messages').textContent.includes('지원서 일반 안내'));
 const draft=document.querySelector('.sms-message-input');assert(draft);draft.value='수정한 개인 안내입니다. {이름} {예약링크}';draft.oninput();
 await click('예약 시간표');assert(document.body.textContent.includes('날짜별 시간표'));assert(!document.querySelector('.guest-roster-table'));assert(!document.querySelector('.project-messages'));
 await click('안내문 · 문자 준비');assert.equal(document.querySelector('.sms-message-input').value,'수정한 개인 안내입니다. {이름} {예약링크}');
 await click('지원자 검토');assert(document.body.textContent.includes('연결된 공고가 없습니다'));await click('문자 발송 현황');assert(document.body.textContent.includes('관리자 발송 확인'));assert(!document.body.textContent.includes('기존 앱 발송 내역'));await click('안내문 · 문자 준비');assert.equal(document.querySelector('.sms-message-input').value,'수정한 개인 안내입니다. {이름} {예약링크}');assert(location.href.includes('section=messages'));assert(location.href.includes(project.id));
 const recipientPaths=paths.filter(p=>p.includes('/api/admin-messages?'));assert(recipientPaths.length>0);for(const p of recipientPaths)assert.equal(new URL(p,'https://example.test').searchParams.get('projectId'),project.id);
});
test('embedded review stays inside its project and reads the linked call only',async()=>{
 const {document}=parseHTML('<html><body><section id="review"></section></body></html>');const callId=randomUUID(),paths=[];
 const location={search:'?projectId=one&section=review',href:'https://example.test/admin/audition-reservations?projectId=one&section=review'};
 const context={document,location,URL,URLSearchParams,Intl,Date,AbortController,console,setTimeout,clearTimeout,window:{},fetch:async url=>{paths.push(url);return {ok:true,json:async()=>({call:{id:callId,document:{title:'검토 프로젝트',roles:['주연'],accessMode:'invite'}},applications:[],total:0})};}};
 vm.createContext(context);const code=buildSync({stdin:{contents:"import {mountCasting} from './src/casting/app.js'; mountCasting(document.querySelector('#review'),{embedded:true,callId:'"+callId+"'});",resolveDir:process.cwd()},bundle:true,write:false,format:'iife'}).outputFiles[0].text;vm.runInContext(code,context);for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r));
 assert(document.body.textContent.includes('지원자 관리'));assert(document.body.textContent.includes('검토 프로젝트'));assert(!document.body.textContent.includes('배역별 현황'));assert(!document.body.textContent.includes('시간 예약 · Gmail 접수'));assert.equal(location.search,'?projectId=one&section=review');assert.equal(paths.length,1);assert(paths[0].includes('includeCall=1'));for(const path of paths)assert.equal(new URL(path,'https://example.test').searchParams.get('callId'),callId);
});

test('roster age subtracts the birth year from the current calendar year',()=>{
 const {rosterAge}=require('../src/reservations/roster.cjs');
 assert.equal(rosterAge({birth_date:'1991-12-31'},2026),'35세');
 assert.equal(rosterAge({birth_year:'1991'},2026),'35세');
 assert.equal(rosterAge({birth_year:'2026'},2026),'0세');
 assert.equal(rosterAge({birth_year:'2027'},2026),'');
 assert.equal(rosterAge({},2026),'');
});
