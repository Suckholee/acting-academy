import {rosterTrend} from './channel-report.js';
import {exportMaster,exportAttendance} from './exports.js';
import {consentLabel,genderLabel,sourceLabel} from './roster-details.cjs';
import {milestones,rosterProgress} from './progress.cjs';
import {rosterAge} from './roster.cjs';
import {birthDateToday} from '../enrollment/model.cjs';
import {mountCasting} from '../casting/app.js';
import {renderProjectSms} from './sms-status.js';
import {mountMessaging} from '../messaging/app.js';
import schedule from './schedule.cjs';
import {importRoster} from './import.js';
import {gmailPanel} from './gmail.js';
import {el,button,field,request,day,time,when,stamp,dialog,status} from './shared.js';
const receiptTime=value=>value&&Number.isFinite(Date.parse(value))?day(value)+' '+time(value):'원본 미확인';
const root=document.querySelector('#reservation-admin'),API='/api/admin-audition-reservations';
let projects=[],data=null,search='',channel='',busy=false,viewVersion=0,refreshRunning=false,intakeReview=[];
const rosterChannels=['Gmail','캐스틱','홈페이지'];
const multiChannel='여러 경로';
const markedChannels=label=>rosterChannels.filter(ch=>label.includes(ch));
let reportTrend=null,trend=null,rosterSort='schedule',mountedRoster=null;
const query=new URLSearchParams(location.search);let selected=query.get('projectId')||'',linkedCall=query.get('callId')||'';
let activeView=['applicants','review','messages','schedule','sms','report'].includes(query.get('section'))?query.get('section'):'applicants',messageStage=query.get('stage')||'invite',messagePane=null,messageProject='',castingPanes=new Map();
const intro=el('div',null,{class:'reservation-heading'});intro.append(el('p','AUDITION PROJECTS',{class:'eyebrow'}),el('h1','오디션 프로젝트'),el('p','프로젝트를 선택하면 신청자 검토부터 예약 일정과 문자 안내까지 한곳에서 관리할 수 있습니다.'));
root.append(intro);const feedback=status(root),content=el('div');root.append(content);
function notify(error){feedback.textContent=error.message||error;}
const needsRoster=view=>!['review','report'].includes(view);
// Keep only an in-flight or recent review response for the current project.
const canStartReview=!query.get('role')&&!query.get('status');
let prefetchedReview=null;
function reviewStart(id){
 if(prefetchedReview?.id===id&&Date.now()-prefetchedReview.startedAt<30000)return prefetchedReview.response;
 const entry={id,startedAt:Date.now()};
 entry.response=request(API+'?'+new URLSearchParams({projectId:id,view:'review'})).catch(error=>{
  if(prefetchedReview===entry)prefetchedReview=null;
  throw error;
 });
 prefetchedReview=entry;
 return entry.response;
}

let syncing=null;
async function syncIntake(projectId){
 if(syncing?.id===projectId&&!syncing.finished)return syncing.promise;
 const task={id:projectId,finished:false};
 syncing=task;
 task.promise=(async()=>{
  try{
   const sync=await request(API,{action:'sync_applications',project_id:projectId});
   if(syncing!==task||selected!==projectId)return;
   const version=viewVersion;
   const reviewChanged=JSON.stringify(intakeReview)!==JSON.stringify(sync.review||[]);
   intakeReview=sync.review||[];
   if(sync.created||sync.merged){
    if(needsRoster(activeView)&&Array.isArray(data?.guests)){
     const next=await request(API+'?projectId='+projectId);
     if(selected!==projectId||version!==viewVersion)return;
     data=next;
    }else if(data){data={project:data.project};}
   }
   if((reviewChanged||sync.created||sync.merged)&&activeView==='applicants'&&!document.querySelector('dialog[open]')&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))renderProject();
  }catch{if(syncing===task&&selected===projectId)notify('신규 신청자 자동 반영이 지연되고 있습니다. 현황 새로고침으로 다시 확인해주세요.');}
  finally{task.finished=true;}
 })();
 return task.promise;
}
async function load(){
 if(refreshRunning)return;
 refreshRunning=true;
 const version=++viewVersion;
 let projectId;
 try{
  let linkedReview=null;
  if(!selected&&linkedCall&&activeView==='review'&&canStartReview){
   const result=await request(API+'?'+new URLSearchParams({callId:linkedCall,view:'review'}));
   if(version!==viewVersion)return;
   if(result.project){
    linkedReview=result;
    selected=result.project.id;
    const url=new URL(location.href);url.searchParams.set('projectId',selected);history.replaceState(null,'',url);
   }
  }
  if(!selected){
   const result=await request(API);
   if(version!==viewVersion)return;
   projects=result.projects;
   if(result.demo&&!intro.querySelector('.demo-notice'))intro.append(el('p','시연 환경 · 가상 명단이며 실제 문자·메일은 처리하지 않습니다.',{class:'demo-notice reservation-notice'}));
   if(linkedCall){
    selected=projects.find(p=>p.call_id===linkedCall)?.id||'';
    if(selected){const url=new URL(location.href);url.searchParams.set('projectId',selected);history.replaceState(null,'',url);}
   }
  }
  if(selected){
   projectId=selected;
   if(!data)feedback.textContent='프로젝트를 불러오고 있습니다…';
   const startReview=activeView==='review'&&canStartReview;
   const next=linkedReview||await (startReview?reviewStart(projectId):request(API+'?projectId='+projectId+(needsRoster(activeView)?'':'&view=project')));
   if(startReview&&prefetchedReview?.id===projectId)prefetchedReview=null;
   if(version!==viewVersion)return;
   const unchanged=activeView==='applicants'&&content.querySelector('.guest-roster-table')&&JSON.stringify(next)===JSON.stringify(data);
   data=Array.isArray(next.guests)?next:{...data,...next};
   feedback.textContent='';
   if(!unchanged)renderProject();else void trend?.refresh();
  }else{feedback.textContent='';renderProjects();}
 }catch(e){if(version===viewVersion){notify(e);if(!data||!Array.isArray(data.guests)&&needsRoster(activeView))button(content,'다시 불러오기',load);}projectId=null;}
 finally{if(version===viewVersion)refreshRunning=false;}
 if(projectId&&version===viewVersion){
  if(needsRoster(activeView)&&!Array.isArray(data.guests))return load();
  if(needsRoster(activeView))void syncIntake(projectId);
 }
}
function select(id){viewVersion++;refreshRunning=false;if(id!==selected){if(!id)activeView='applicants';messagePane=null;messageProject='';castingPanes.clear();prefetchedReview=null;}selected=id;search='';channel='';rosterSort='schedule';trend=null;const url=new URL(location.href);if(id)url.searchParams.set('projectId',id);else url.searchParams.delete('projectId');url.searchParams.set('section',activeView);history.replaceState(null,'',url);data=null;intakeReview=[];feedback.textContent='프로젝트를 불러오고 있습니다…';load();}
function renderProjects(){intro.hidden=false;content.replaceChildren();const tools=el('div',null,{class:'reservation-actions'});button(tools,'+ 오디션 프로젝트 만들기',()=>projectForm(),{class:'primary'});button(tools,'새로고침',load);content.append(tools);
 if(linkedCall&&!selected)content.append(el('p','이 공고에 연결된 프로젝트가 없습니다. 프로젝트를 만들 때 해당 공고를 연결해주세요.',{class:'reservation-notice'}));
 if(!projects.length)content.append(el('section','아직 프로젝트가 없습니다. 프로젝트를 만든 뒤 시간표와 신청자를 등록해주세요.',{class:'reservation-card'}));
 const scroll=el('div',null,{class:'reservation-table-scroll'}),table=el('table',null,{class:'project-list','aria-label':'오디션 프로젝트 목록'}),thead=el('thead'),heading=el('tr'),tbody=el('tbody');for(const title of ['프로젝트','예약 접수','신청자','문자 대기','작업'])heading.append(el('th',title,{scope:'col'}));thead.append(heading);table.append(thead,tbody);for(const p of projects){const row=el('tr'),name=el('td'),state=el('td'),actions=el('td');button(name,p.title,()=>select(p.id),{class:'project-title-link'});name.append(el('small',p.location||'장소 미입력',{class:'muted project-location'}));state.append(el('span',p.is_open?'접수 중':'닫힘',{class:'project-state'+(p.is_open?' is-open':'')}));row.append(name,state,el('td',String(p.applicant_count||0)),el('td',String(p.pending_count||0)),actions);actions.append(el('a','문자 준비 →',{href:'/admin/audition-reservations?section=messages&projectId='+p.id}));tbody.append(row);}scroll.append(table);content.append(scroll);

}
async function mutate(action,values){if(busy)throw Error('처리 중입니다. 잠시 기다려주세요.');busy=true;try{return await request(API,{action,project_id:selected,...values});}finally{busy=false;}}
function projectForm(project){const d=dialog(project?'프로젝트 설정':'오디션 프로젝트 만들기'),form=el('form');d.append(form);const title=field(form,'프로젝트명','text',project?.title||'',{required:'',maxlength:120}),place=field(form,'오디션 장소','text',project?.location||'',{maxlength:300}),instructions=field(form,'참가자 안내','textarea',project?.instructions||'',{maxlength:4000,rows:4});let call,open,opens,closes;
 if(project){open=field(form,'개인 링크 예약 접수 열기','checkbox');open.checked=project.is_open;const local=v=>v?day(v)+'T'+time(v):'';opens=field(form,'예약 시작 일시 (한국 시간 · 비워두면 즉시)','datetime-local',local(project.opens_at));closes=field(form,'예약 종료 일시 (한국 시간 · 선택)','datetime-local',local(project.closes_at));form.append(el('p','모든 지원자에게 문자를 전달한 뒤 같은 시작 시각에 예약을 열 수 있습니다.',{class:'muted'}));}
 else{const label=el('label','기존 오디션 공고 연결 (선택)'),note=el('p','공고 없이 예약 프로젝트만 만들 수도 있습니다.',{class:'muted'});call=el('select');call.append(el('option','연결하지 않음',{value:''}));label.append(call);form.append(label,note);request('/api/admin-casting').then(result=>{for(const c of result.calls||[])if(!projects.some(p=>p.call_id===c.id))call.append(el('option',c.document.title,{value:c.id}));call.value=linkedCall;if(!call.value)call.value='';if(call.value&&!title.value)title.value=call.selectedOptions[0].textContent;}).catch(()=>{note.textContent='공고 목록을 불러오지 못했습니다. 연결 없이 만들거나 창을 다시 열어주세요.';});call.onchange=()=>{if(call.value&&!title.value)title.value=call.selectedOptions[0].textContent;};}
 const note=status(form),save=el('button',project?'설정 저장':'프로젝트 만들기',{type:'submit',class:'primary'});form.append(save);button(form,'닫기',()=>d.close());form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{const result=await mutate(project?'save_project':'create_project',{title:title.value,location:place.value,instructions:instructions.value,...(project?{revision:project.revision,is_open:open.checked,opens_at:opens.value?new Date(opens.value+':00+09:00').toISOString():null,closes_at:closes.value?new Date(closes.value+':00+09:00').toISOString():null}:{call_id:call.value||null})});d.close();selected=result.project.id;select(selected);}catch(e){note.textContent=e.message;}finally{save.disabled=false;}};
}
function openProjectView(view,stage){const cached=castingPanes.get(selected+':'+view);if(cached&&!content.contains(cached)&&Date.now()-Number(cached.dataset.mountedAt)>30000)castingPanes.delete(selected+':'+view);activeView=view;if(stage&&stage!==messageStage){messageStage=stage;messagePane=null;}const url=new URL(location.href);url.searchParams.set('projectId',selected);url.searchParams.set('section',view);if(view==='messages')url.searchParams.set('stage',messageStage);else url.searchParams.delete('stage');history.replaceState(null,'',url);renderProject();if(needsRoster(view)&&!Array.isArray(data.guests))load();}
function renderProject(){intro.hidden=true;if(['review','report'].includes(activeView)&&castingPanes.get(selected+':'+activeView)&&content.contains(castingPanes.get(selected+':'+activeView)))return;if(activeView==='messages'&&messagePane&&messageProject===selected&&content.contains(messagePane))return;const {project,slots=[],guests}=data;
 if(activeView==='applicants'&&mountedRoster?.id===project.id&&mountedRoster.panel.isConnected){
  mountedRoster.update();
  return;
 }
 mountedRoster=null;
 content.replaceChildren();const head=el('section',null,{class:'project-header project-header-compact'});
 button(head,'←',()=>{linkedCall='';select('');},{class:'project-back','aria-label':'모든 프로젝트',title:'모든 프로젝트'});head.append(el('h2',project.title,{title:project.title}),el('span',project.is_open?'접수 중':'접수 닫힘',{class:'badge'}));
 const actions=el('div',null,{class:'project-header-tools'});const more=el('details',null,{class:'project-more'}),menu=el('div',null,{class:'project-more-menu'});more.append(el('summary','관리'),menu);button(menu,'프로젝트 설정',()=>{more.open=false;projectForm(data.project);});button(menu,'현황 새로고침',()=>{more.open=false;castingPanes.clear();prefetchedReview=null;load();});button(menu,'Gmail 자동 접수',()=>{more.open=false;gmailPanel(selected,load);});if(project.call_id)menu.append(el('a','공고·배역 설정',{href:'/admin/casting?callId='+project.call_id}));actions.append(more);head.append(actions);content.append(head);
 const nav=el('nav',null,{class:'project-workspace-tabs','aria-label':'프로젝트 업무'});for(const [view,label]of [['applicants','신청자 명단'],['review','지원자 검토'],['schedule','예약 시간표'],['messages','안내문 · 문자 준비'],['sms','문자 발송 현황'],['report','접수 통계']]){const tab=button(nav,label,()=>openProjectView(view));tab.setAttribute('aria-current',activeView===view?'page':'false');
  if(view==='review'&&canStartReview&&project.call_id&&!castingPanes.has(project.id+':review')){
   const prepare=()=>{if(activeView!=='review')void reviewStart(project.id).catch(()=>{});};
   tab.addEventListener('pointerenter',prepare);
   tab.addEventListener('focus',prepare);
  }}content.append(nav);
 if(['review','report'].includes(activeView)){
  if(!project.call_id){content.append(el('section',activeView==='review'?'연결된 공고가 없습니다. 직접 등록한 신청자는 신청자 명단에서 확인해주세요.':'연결된 공고가 없습니다. 신청자 명단과 예약 시간표에서 현황을 확인해주세요.',{class:'reservation-card'}));return;}
  if(activeView==='report'){
   if(reportTrend?.id!==project.id)reportTrend=rosterTrend(project.id,true);
   content.append(reportTrend.panel);void reportTrend.refresh();
   content.append(el('h2','연결된 공고의 지원서 현황'));
  }
  const key=project.id+':'+activeView;let pane=castingPanes.get(key);if(!pane){pane=el('section','지원자를 불러오고 있습니다…',{class:'project-casting casting-shell','data-admin':'true','data-mounted-at':Date.now()});content.append(pane);castingPanes.set(key,pane);const review=activeView==='review'?data.review:null;
   delete data.review;
   const prepared=activeView==='review'&&canStartReview&&!review?reviewStart(project.id).then(result=>{
    if(prefetchedReview?.id===project.id)prefetchedReview=null;
    return result.review?.call.id===project.call_id?result.review:null;
   }).catch(()=>null):null;
   mountCasting(pane,{embedded:true,callId:project.call_id,view:activeView,reviewStart:review||prepared});}content.append(pane);return;
 }
 if(!Array.isArray(guests)){content.append(el('p','예약 명단을 불러오고 있습니다…',{role:'status'}));return;}
 if(activeView==='sms'){const pane=el('section',null,{class:'reservation-card project-sms-status'});content.append(pane);renderProjectSms(pane,project,openProjectView);return;}
 if(activeView==='messages'){
  if(!messagePane||messageProject!==project.id){messageProject=project.id;messagePane=el('section',null,{class:'project-messages sms-root','data-project-id':project.id});mountMessaging(messagePane,{search:'?source=reservation&pending=1&projectId='+project.id+'&stage='+messageStage,projectLocked:true,onStage:stage=>{if(selected!==project.id||activeView!=='messages')return;messageStage=stage;const url=new URL(location.href);url.searchParams.set('stage',stage);history.replaceState(null,'',url);}});}
  content.append(messagePane);return;
 }
 if(activeView==='schedule'){
  renderSchedule(slots,guests);
  return;
 }
 const inbox=el('section',null,{class:'project-intake-summary'});content.append(inbox);
 if(trend?.id!==project.id)trend=rosterTrend(project.id);
 content.append(trend.panel);
 const peopleSummary=el('p',null,{class:'roster-channel-people','aria-label':'경로별 등록 인원'});
 const panel=el('section',null,{class:'reservation-card guest-database'}),tools=el('div',null,{class:'guest-list-tools'});
 panel.dataset.projectId=project.id;
 const filterLabel=el('label','접수 경로'),filter=el('select',null,{'aria-label':'접수 경로'});
 for(const label of ['전체',...rosterChannels,multiChannel]){
  const value=label==='전체'?'':label;filter.append(el('option',label,{value,...(value===channel?{selected:''}:{})}));
 }
 filterLabel.append(filter);tools.append(filterLabel);
 const sortLabel=el('label','명단 정렬'),sort=el('select',null,{'aria-label':'명단 정렬'});
 for(const [value,label] of [['schedule','예약일시순'],['registered','명단 등록순']])sort.append(el('option',label,{value,...(rosterSort===value?{selected:''}:{})}));
 sortLabel.append(sort);tools.append(sortLabel);
 const input=field(tools,'이름·연락처·이메일 검색','search',search,{placeholder:'이름·연락처·이메일 검색','aria-label':'신청자 검색'});
 const imports=el('details',null,{class:'project-more guest-import-menu'}),importMenu=el('div',null,{class:'project-more-menu'});imports.append(el('summary','명단 불러오기'),importMenu);
 button(importMenu,'상담신청자 불러오기',()=>{imports.open=false;importInquiry();});if(project.call_id)button(importMenu,'공고 지원자 불러오기',()=>{imports.open=false;importApplicants();});button(importMenu,'캐스틱·드라이브 명단 통합',()=>{imports.open=false;importRoster(selected,load);});tools.append(imports);button(tools,'통합 명단 · 출석 확인',()=>exportMaster(selected));button(tools,'+ 신청자 등록',manualGuest,{class:'primary'});
 panel.append(peopleSummary,tools);const list=el('div');panel.append(list);input.oninput=()=>{search=input.value;renderGuests(list);};filter.onchange=()=>{channel=filter.value;renderGuests(list);};sort.onchange=()=>{rosterSort=sort.value;renderGuests(list);};content.append(panel);
 function update(){
  const {project,guests}=data;
  head.querySelector('h2').textContent=project.title;
  head.querySelector('h2').title=project.title;
  head.querySelector('.badge').textContent=project.is_open?'접수 중':'접수 닫힘';
  const reviewOpen=inbox.querySelector('details')?.open;
  const waiting=guests.filter(g=>!g.revoked&&!g.slot_id&&!g.intake_held&&/^01[016789]\d{7,8}$/.test(g.phone)&&g.invitation_status!=='confirmed');
  inbox.replaceChildren();inbox.append(el('span',`전체 ${guests.length}명 · 확인 보류 ${guests.filter(g=>g.intake_held).length}명 · 발송 대기 ${waiting.length}명`));if(waiting.length)button(inbox,'문자 준비 →',()=>openProjectView('messages','invite'));
  if(intakeReview.length){const issues=el('details');issues.append(el('summary',`홈페이지 신청자 확인 필요 ${intakeReview.length}건`));for(const r of intakeReview)issues.append(el('p',`${r.name} · ${r.issue}`));inbox.append(issues);}

  if(reviewOpen&&inbox.querySelector('details'))inbox.querySelector('details').open=true;
  const counts=new Map([...rosterChannels,multiChannel].map(ch=>[ch,0]));
  for(const guest of guests){
   const channels=markedChannels(sourceLabel(guest));
   for(const ch of channels)counts.set(ch,counts.get(ch)+1);
   if(channels.length>1)counts.set(multiChannel,counts.get(multiChannel)+1);
  }
  peopleSummary.textContent=rosterChannels.map(ch=>ch+' '+counts.get(ch)+'명').concat('여러 경로 '+counts.get(multiChannel)+'명').join(' · ');
  for(const option of filter.querySelectorAll('option')){
   option.textContent=(option.value||'전체')+' '+(option.value?counts.get(option.value):guests.length)+'명';
  }
  renderGuests(list,true);
  void trend.refresh();
 }
 mountedRoster={id:project.id,panel,update};update();
}
function renderSchedule(slots,guests){
 const bookingsBySlot=new Map();
 let bookingCount=0,eligibleCount=0;
 const now=Date.now();
 const seats=slots.reduce((sum,slot)=>sum+(slot.enabled&&Date.parse(slot.starts_at)>now?slot.capacity:0),0);
 for(const guest of guests){
  if(!guest.revoked&&!guest.intake_held&&/^01[016789]\d{7,8}$/.test(guest.phone))eligibleCount++;
  if(!guest.slot_id)continue;
  bookingCount++;
  if(!bookingsBySlot.has(guest.slot_id))bookingsBySlot.set(guest.slot_id,[]);
  bookingsBySlot.get(guest.slot_id).push(guest);
 }
 const timeline=el('section',null,{class:'reservation-card'}),toolbar=el('div',null,{class:'reservation-actions'});toolbar.append(el('h2','날짜별 시간표'));button(toolbar,'대기자 체크 명단',()=>exportAttendance(selected,'waiting'));button(toolbar,'시간대별 오디션 평가지',()=>exportAttendance(selected,'judging'));button(toolbar,'시간대별 현장 명단',()=>exportAttendance(selected));button(toolbar,'날짜 범위로 시간표 만들기',scheduleForm);button(toolbar,'+ 시간대 추가',()=>slotForm(),{class:'primary'});timeline.append(toolbar,el('p',`예약 ${bookingCount}명 · 정원 ${seats}명 · ${slots.filter(s=>s.enabled).length}개 예약 가능 시간대`+(eligibleCount>seats?` · 전체 발송 대상 대비 정원 ${eligibleCount-seats}명 부족`:''),{class:'muted'}));
 if(!slots.length)timeline.append(el('p','날짜와 시간대별 정원을 추가해주세요. 여러 날짜를 등록할 수 있습니다.'));
 const inactive=el('details',null,{class:'inactive-slots'}),activeRows=el('div',null,{class:'current-slots'});
 const pausedRows=el('div');let paused=0;
 const lastDay=new Map();
 for(const slot of slots){
  const booked=bookingsBySlot.get(slot.id)||[];
  const target=slot.enabled||booked.length?activeRows:pausedRows;
  if(target===pausedRows)paused++;
  const date=day(slot.starts_at);
  if(lastDay.get(target)!==date){lastDay.set(target,date);target.append(el('h3',date));}
  const row=el('div',null,{class:'slot-admin-row'});
  const state=!slot.enabled?'추가 접수 중지':Date.parse(slot.starts_at)<=now?'시작됨':booked.length>=slot.capacity?'정원 마감':'예약 가능';
  row.append(el('strong',time(slot.starts_at)+'–'+time(slot.ends_at)),el('span',booked.length+' / '+slot.capacity+'명'),el('span',state,{class:'muted'}));
  button(row,'시간대 설정',()=>slotForm(slot));
  if(booked.length)button(row,'예약자 '+booked.length+'명',()=>showRoster(slot,booked));
  target.append(row);
 }
 timeline.append(activeRows);
 if(paused){inactive.append(el('summary','중지된 빈 시간대 '+paused+'개'),pausedRows);timeline.append(inactive);}
 content.append(timeline);
}
function slotForm(slot){const d=dialog(slot?'시간대 설정':'시간대 추가'),form=el('form');d.append(form);const date=field(form,'오디션 날짜','date',slot?day(slot.starts_at):day(Date.now()+86400000),{required:''}),start=field(form,'시작 시간','time',slot?time(slot.starts_at):'10:00',{required:''}),end=field(form,'종료 시간','time',slot?time(slot.ends_at):'10:20',{required:''}),capacity=field(form,'예약 정원','number',slot?.capacity??5,{required:'',min:1,max:1000}),enabled=field(form,'추가 예약 접수 허용','checkbox');enabled.checked=slot?.enabled??true;
 if(slot&&data.guests.some(g=>g.slot_id===slot.id)){date.disabled=start.disabled=end.disabled=true;form.append(el('p','기존 예약자 보호를 위해 날짜와 시간은 변경할 수 없습니다.',{class:'muted'}));}
 const note=status(form),save=el('button','시간대 저장',{type:'submit',class:'primary'});form.append(save);button(form,'닫기',()=>d.close());form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await mutate('save_slot',{id:slot?.id,revision:slot?.revision,starts_at:stamp(date.value,start.value),ends_at:stamp(date.value,end.value),capacity:Number(capacity.value),enabled:enabled.checked});d.close();await load();}catch(e){note.textContent=e.message;}finally{save.disabled=false;}};
}
function showRoster(slot,guests){const d=dialog(when(slot)+' 예약자');for(const g of guests)d.append(el('p',`${g.name} · ${g.phone||g.email}`));button(d,'닫기',()=>d.close());}
function renderGuests(list,preserve=false){
 const previous=preserve?list.querySelector('.reservation-table-scroll'):null;
 const inside=previous&&previous.scrollHeight>previous.clientHeight;
 const viewport=globalThis.window;
 const moved=inside?previous.scrollTop>0:viewport?.scrollY>0;
 let anchorId,anchorOffset;
 if(previous&&moved){
  const bounds=previous.getBoundingClientRect();
  const header=previous.querySelector('th').getBoundingClientRect();
  const top=Math.max(0,bounds.top,header.bottom);
  if(top<Math.min(bounds.bottom,viewport.innerHeight)){
   const anchor=Array.from(previous.querySelectorAll('tr[data-guest-id]')).find(row=>row.getBoundingClientRect().bottom>top);
   if(anchor){anchorId=anchor.dataset.guestId;anchorOffset=anchor.getBoundingClientRect().top;}
  }
 }
 const query=search.toLowerCase();
 const rows=data.guests.filter(g=>{
  const channels=markedChannels(sourceLabel(g));
  const included=!channel||(channel===multiChannel?channels.length>1:channels.includes(channel));
  return included&&(!query||[g.name,g.phone,g.email,g.id].join(' ').toLowerCase().includes(query));
 });
 const slotsById=new Map(data.slots.map(slot=>[slot.id,slot]));if(rosterSort==='schedule'){
  const start=g=>slotsById.get(g.slot_id)?.starts_at;
  rows.sort((a,b)=>{const x=start(a),y=start(b);return x&&y?Date.parse(x)-Date.parse(y):Number(Boolean(y))-Number(Boolean(x));});
 }
 if(!rows.length){list.replaceChildren(el('p','표시할 신청자가 없습니다.'));return;}
 const scroll=previous||el('div',null,{class:'reservation-table-scroll',tabindex:'0',role:'region','aria-label':'신청자 전체 명단 · 스크롤하여 확인'}),table=el('table',null,{class:'guest-roster-table'}),thead=el('thead'),tr=el('tr');for(const title of ['#','이름','생년월일 · 나이','성별','연락처','이메일',...rosterChannels,'기타 출처·공고 유입','신청일시','예약 시간','개인정보 동의','상담 동의'])tr.append(el('th',title,{scope:'col'}));
 for(const [label,description] of milestones)tr.append(el('th',label,{scope:'col',title:description,class:'guest-progress-heading'}));
 tr.append(el('th','관리',{scope:'col'}));
 thead.append(tr);table.append(thead);const tbody=el('tbody'),now=Date.now(),currentYear=Number(birthDateToday().slice(0,4));
 for(const [index,g] of rows.entries()){const row=el('tr'),slot=slotsById.get(g.slot_id);row.dataset.guestId=g.id;const source=sourceLabel(g);const birth=g.birth_date||(g.birth_year?g.birth_year+'년':'—');
 const birthCell=el('td',birth,{class:'guest-birth-date',title:g.birth_date?'':g.birth_year?'출생연도만 확인됨':'생년월일 미확인'});
 const age=rosterAge(g,currentYear);
 if(age)birthCell.append(el('span',' · '+age,{class:'guest-age',title:'올해 연도에서 출생연도를 뺀 나이'}));
 row.append(
  el('td',index+1),
  el('td',g.name,{class:'guest-name'}),
  birthCell,
  el('td',genderLabel(g.gender)),
  el('td',g.phone||'—'),
  el('td',g.email||'—',{class:'guest-email',title:g.email||''}),
  ...rosterChannels.map(ch=>el('td',source.includes(ch)?'○':'—',{'aria-label':ch+' '+(source.includes(ch)?'접수 확인':'접수 기록 없음')})),
  el('td',source.split(' / ').filter(s=>!['Gmail·이메일','캐스틱','홈페이지'].includes(s)).join(' / ')||'—'),
  el('td',receiptTime(g.applied_at)),
  el('td',slot?when(slot):'미예약'),
  el('td',consentLabel(g.privacy_consent)),
  el('td',consentLabel(g.consultation_consent))
 );
 for(const [step,state] of rosterProgress(g,slot,now).entries()){
  const cell=el('td',null,{class:'guest-progress-cell'});
  const style=state==='완료'?' is-done':state==='대기'?'':state==='보류'||state==='중지'||state==='번호 확인'?' is-held':' is-inactive';
  cell.append(el('span',state,{class:'guest-status'+style,title:milestones[step][1]+' · '+state}));
  row.append(cell);
 }
 const actions=el('td');button(actions,g.revoked?'링크 관리 (중지됨)':'링크·안내문',()=>guestLinks(g));if(g.slot_id)button(actions,'예약 취소',async()=>{if(!confirm(g.name+' 님의 예약을 취소할까요? 해당 자리는 다시 예약할 수 있게 됩니다.'))return;try{await mutate('cancel_booking',{id:g.id,revision:g.revision});await load();}catch(e){notify(e);}});row.append(actions);tbody.append(row);}
 table.append(tbody);
 const footerText=`총 ${rows.length}명 · 마지막 신청자까지 모두 표시했습니다.`;
 if(!previous){scroll.append(table);list.replaceChildren(scroll,el('p',footerText,{class:'guest-list-footer'}));return;}
 const focused=document.activeElement;
 const focusRow=focused?.closest?.('tr[data-guest-id]');
 const focusButton=focusRow?Array.from(focusRow.querySelectorAll('button')).indexOf(focused):-1;
 previous.replaceChildren(table);
 list.querySelector('.guest-list-footer').textContent=footerText;
 if(focusButton>=0)table.querySelector('[data-guest-id="'+focusRow.dataset.guestId+'"]')?.querySelectorAll('button')[focusButton]?.focus({preventScroll:true});
 const anchor=anchorId&&table.querySelector('[data-guest-id="'+anchorId+'"]');
 if(anchor){
  const delta=anchor.getBoundingClientRect().top-anchorOffset;
  if(inside)previous.scrollTop+=delta;
  else if(delta)viewport.scrollBy(0,delta);
 }
}

function manualGuest(){const d=dialog('이메일·직접 신청자 등록'),form=el('form');d.append(form);const name=field(form,'이름','text','',{required:'',maxlength:80}),email=field(form,'이메일','email','',{maxlength:254}),phone=field(form,'휴대전화 (예약 링크 문자 수신)','tel','',{maxlength:30,required:''});const note=status(form),save=el('button','등록하고 개인 링크 만들기',{type:'submit',class:'primary'});form.append(save);button(form,'닫기',()=>d.close());form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{const result=await mutate('add_guest',{name:name.value,email:email.value,phone:phone.value,source:email.value?'email':'manual'});d.close();await load();guestLinks(result.guest);}catch(e){note.textContent=e.message;}finally{save.disabled=false;}};}
async function importInquiry(){const d=dialog('상담신청자를 프로젝트에 추가'),note=status(d,'명단을 불러오고 있습니다.');button(d,'닫기',()=>d.close());try{const {records}=await request('/api/admin-inquiries');note.textContent=records.length>=1000?'최근 1,000건을 표시합니다. 이전 신청자는 직접 등록해주세요.':'신청자별로 추가하면 전용 예약 링크가 만들어집니다.';const searchInput=field(d,'상담신청자 검색','search',''),list=el('div',null,{class:'inquiry-picker'});d.append(list);const render=()=>{list.replaceChildren();const matches=records.filter(r=>[r.name,r.phone].join(' ').includes(searchInput.value));for(const r of matches.slice(0,100)){const row=el('div',null,{class:'slot-admin-row'});row.append(el('span',r.name+' · '+r.phone));const exists=data.guests.some(g=>g.inquiry_id===r.id||g.phone===r.phone.replace(/[^0-9+]/g,''));const add=button(row,exists?'등록됨':'추가',async()=>{add.disabled=true;try{await mutate('add_guest',{inquiry_id:r.id});await load();render();}catch(e){note.textContent=e.message;add.disabled=false;}});add.disabled=exists;list.append(row);}if(matches.length>100)list.append(el('p','검색어를 입력하면 더 좁혀 볼 수 있습니다.'));if(!matches.length)list.append(el('p','검색 결과가 없습니다.'));};searchInput.oninput=render;render();}catch(e){note.textContent=e.message;}}
function guestLinks(guest){const d=dialog(guest.name+' 님 개인 예약 링크'),note=status(d);field(d,'신청일시 (한국 시간)','text',receiptTime(guest.applied_at),{readonly:''});field(d,'명단 등록일시 (한국 시간)','text',receiptTime(guest.created_at),{readonly:''});field(d,'시간표에 연결된 개인 고유 코드','text',guest.id,{readonly:''});if(guest.sources?.length){const details=el('details');details.append(el('summary','접수 원본 '+guest.sources.length+'건'));for(const source of guest.sources)details.append(el('p',source));d.append(details);}if(!guest.revoked){const url=location.origin+guest.link,link=field(d,'개인 예약 링크','text',url,{readonly:''}),message=`[김정태 배우아카데미]\n${guest.name} 님, ${data.project.title} 오디션 시간을 예약해주세요.\n${data.project.location?'장소: '+data.project.location+'\n':''}시간대별 선착순 예약이며, 예약 완료 후 같은 링크에서 확인·변경할 수 있습니다.\n${url}\n본인 전용 링크이므로 다른 분께 전달하지 말아주세요.`;const text=field(d,'문자 전달용 안내문','textarea',message,{rows:7,readonly:''});const copy=async value=>{try{await navigator.clipboard.writeText(value);note.textContent='복사했습니다. 문자에 붙여넣어 전달하세요.';}catch{note.textContent='자동 복사에 실패했습니다. 위 내용을 선택해 직접 복사해주세요.';}};button(d,'링크 복사',()=>copy(link.value));button(d,'안내문 복사',()=>copy(text.value));d.append(el('a','신청자 화면 확인 ↗',{href:url,target:'_blank',rel:'noopener noreferrer'}));}
 else d.append(el('p','이 링크는 중지되어 있습니다. 다시 발급하면 새 링크로 이용할 수 있습니다.'));
 button(d,'링크 재발급',async()=>{if(!confirm('기존 링크는 사용할 수 없게 됩니다. 새 링크를 발급할까요?'))return;try{const result=await mutate('rotate_link',{id:guest.id,revision:guest.revision});d.close();await load();guestLinks(result.guest);}catch(e){note.textContent=e.message;}});
 if(!guest.revoked)button(d,'링크 사용 중지',async()=>{if(!confirm('링크 사용을 중지할까요? 기존 예약은 유지됩니다.'))return;try{await mutate('revoke_link',{id:guest.id,revision:guest.revision});d.close();await load();}catch(e){note.textContent=e.message;}});button(d,'닫기',()=>d.close());
}
load();

async function importApplicants(){const d=dialog('공고 지원자를 예약 명단에 추가'),note=status(d,'지원자를 불러오고 있습니다.'),list=el('div',null,{class:'inquiry-picker'});d.append(list);button(d,'닫기',()=>d.close());let offset=0;const more=button(d,'다음 100명 불러오기',()=>fetchPage());async function fetchPage(){more.disabled=true;try{const result=await request('/api/admin-casting?'+new URLSearchParams({callId:data.project.call_id,offset})),rows=result.applications||[];for(const r of rows){const row=el('div',null,{class:'slot-admin-row'});row.append(el('span',r.answers.name+' · '+r.answers.phone));const exists=data.guests.some(g=>g.application_id===r.id||g.phone===r.answers.phone.replace(/[^0-9+]/g,'')),add=button(row,exists?'등록됨':'추가',async()=>{add.disabled=true;try{await mutate('add_guest',{application_id:r.id});await load();add.textContent='등록됨';}catch(e){note.textContent=e.message;add.disabled=false;}});add.disabled=exists;list.append(row);}offset+=rows.length;more.hidden=offset>=(result.total??offset);note.textContent=offset+'명 표시 · 선택한 지원자를 이 프로젝트의 예약 명단으로 가져옵니다.';}catch(e){note.textContent=e.message;}finally{more.disabled=false;}}await fetchPage();}

function scheduleForm(){const d=dialog('날짜별 시간표 한 번에 만들기'),form=el('form');d.append(form);
 const dates=data.slots.filter(s=>s.enabled).map(s=>day(s.starts_at)).sort();
 const from=field(form,'첫 날짜','date',dates[0]||'2026-11-28',{required:''}),to=field(form,'마지막 날짜','date',dates.at(-1)||'2026-12-02',{required:''}),start=field(form,'시작 시간','time','10:00',{required:''}),end=field(form,'마지막 타임 종료','time','19:00',{required:''}),lunchStart=field(form,'점심 시작','time','12:00',{required:''}),lunchEnd=field(form,'점심 종료','time','13:00',{required:''}),capacity=field(form,'20분당 정원','number','5',{min:1,max:1000,required:''});
 const note=status(form,'20분 단위로 생성합니다. 기존 예약·시간대를 덮어쓰지 않습니다.'),save=el('button','시간표 확인',{type:'submit',class:'primary'});form.append(save);button(form,'닫기',()=>d.close());let confirmed=false;
 const settings=()=>({interval:20,from:from.value,to:to.value,start:start.value,end:end.value,lunchStart:lunchStart.value,lunchEnd:lunchEnd.value,capacity:Number(capacity.value)});
 form.oninput=()=>{confirmed=false;save.textContent='시간표 확인';};form.onsubmit=async e=>{e.preventDefault();try{const rows=schedule.buildSchedule(settings());if(!confirmed){note.textContent=`${rows.length}타임 · 총 ${rows.length*Number(capacity.value)}명 · 점심 ${lunchStart.value}~${lunchEnd.value} 제외. 저장해도 예약 접수 설정은 바뀌지 않습니다.`;confirmed=true;save.textContent='이 시간표 저장';return;}save.disabled=true;const r=await mutate('create_schedule',{settings:settings()});await load();d.close();notify(`시간표 ${r.created}개 생성 · 기존 ${r.reused}개 유지`);}catch(e){note.textContent=e.message;}finally{save.disabled=false;}};
}

setInterval(async()=>{
 if(document.hidden)return;
 const visibleTrend=activeView==='report'?reportTrend:activeView==='applicants'?trend:null;
 if(visibleTrend?.panel.isConnected)void visibleTrend.refresh();
 if(refreshRunning||busy||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;if(selected&&!needsRoster(activeView))await syncIntake(selected);else await load();},30000);
