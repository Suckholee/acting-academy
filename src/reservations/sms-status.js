import {el,button,request} from './shared.js';
import {renderSmsDashboard} from '../casting/sms-dashboard.js';
const stages=[['invite','예약 링크 안내'],['confirmed','일자 확정 안내'],['reminder','하루 전 안내'],['thanks','오디션 후 감사']];
export async function renderProjectSms(root,project,openView){
 root.replaceChildren(el('h2','문자 발송 현황'),el('p','이 프로젝트의 단계별 발송 대기와 관리자 발송 확인 기록입니다. Google 메시지 웹의 실제 전송·수신 결과는 자동으로 확인되지 않습니다.',{class:'muted'}));
 button(root,'발송 현황 새로고침',()=>renderProjectSms(root,project,openView));
 const panel=el('div');root.append(panel);panel.append(el('p','단계별 현황을 불러오고 있습니다.',{role:'status'}));
 try{
  const results=await Promise.all(stages.map(async([stage])=>{
   const people=[];let offset=0;for(;;){const page=await request('/api/admin-messages?'+new URLSearchParams({view:'recipients',source:'reservation',projectId:project.id,stage,offset}));people.push(...page.people);if(!page.more)break;offset+=100;if(offset>100000)throw Error('명단이 너무 많습니다. 관리자에게 문의해주세요.');}return people;
  }));panel.replaceChildren();const scroll=el('div',null,{class:'reservation-table-scroll'}),table=el('table',null,{'aria-label':'단계별 문자 발송 현황'}),thead=el('thead'),tr=el('tr'),tbody=el('tbody');for(const text of ['안내 단계','발송 대기','관리자 발송 확인','작업'])tr.append(el('th',text,{scope:'col'}));thead.append(tr);table.append(thead,tbody);scroll.append(table);panel.append(scroll);
  stages.forEach(([stage,label],i)=>{const people=results[i],waiting=people.filter(p=>p.eligible&&!p.messageConfirmed),confirmed=people.filter(p=>p.messageConfirmed),row=el('tr'),name=el('td'),actions=el('td');name.append(el('strong',label));row.append(name,el('td',waiting.length+'명'),el('td',confirmed.length+'명'),actions);button(actions,'안내문 준비 →',()=>openView('messages',stage));const detail=el('details');detail.append(el('summary','신청자별 상태 ('+people.length+'명)'));const list=el('ul');for(const p of people)list.append(el('li',p.name+' · '+(p.messageConfirmed?'발송 확인 (관리자)':p.eligible?'발송 대기':'현재 단계 대상 아님')+(p.reservationDateTime?' · '+p.reservationDateTime:'')));detail.append(list);name.append(detail);tbody.append(row);});

 }catch(e){panel.replaceChildren(el('p',e.message,{role:'alert'}));}
 if(project.call_id){const previous=el('details'),body=el('div',null,{class:'casting-shell'});previous.append(el('summary','기존 공고 문자 발송 기록'),body);let loaded=false;previous.addEventListener('toggle',()=>{if(previous.open&&!loaded){loaded=true;renderSmsDashboard(body,{id:project.call_id});}});root.append(previous);}
}
