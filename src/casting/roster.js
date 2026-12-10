import {el,button,request} from '../operations/ui.js';
import {dialog} from './reference-ui.js';
const {channels,castingSourceLabel}=require('./source.cjs');
const {sourceName}=require('../analytics/source-model.cjs');

function tableWithColumns(labels){
 const table=el('table',null,{class:'casting-roster-table'});
 const head=el('thead'), row=el('tr'), body=el('tbody');
 for(const label of labels)row.append(el('th',label,{scope:'col'}));
 head.append(row);
 table.append(head,body);
 const wrap=el('div',null,{class:'casting-roster-scroll',tabindex:'0','aria-label':'명단 표'});
 wrap.append(table);
 return {wrap,body};
}

export function applicantTable(applicants,showDetail){
 const {wrap,body}=tableWithColumns(['#','이름','출생연도','연락처','지원 배역','검토 상태','상담 동의','유입경로','관리']);
 wrap.setAttribute('aria-label','지원자 전체 명단 · 스크롤하여 확인');
 appendApplicantRows(body,applicants,showDetail);
 return wrap;
}

export function appendApplicantRows(body,applicants,showDetail,offset=0){
 const fragment=document.createDocumentFragment();
 for(const [index,applicant] of applicants.entries()){
  const {name,birthYear,phone,roles,consultationConsent,entrySource}=applicant.answers;
  const row=el('tr');row.dataset.applicantId=applicant.id;
  row.append(el('td',offset+index+1,{class:'roster-index'}),el('td',name,{class:'roster-name'}),el('td',birthYear),el('td',phone,{class:'roster-phone'}));
  const roleCell=el('td'),chips=el('div',null,{class:'roster-role-chips'});
  for(const role of roles||[])chips.append(el('span',role));roleCell.append(chips);row.append(roleCell);
  const status=el('td'),consent=el('td');
  status.append(el('span',applicant.status||'접수',{class:'roster-badge','data-status':applicant.status||'접수'}));
  consent.append(el('span',consultationConsent===true?'동의':'미동의',{class:'roster-badge '+(consultationConsent===true?'is-agreed':'is-muted')}));
  row.append(status,consent,el('td',castingSourceLabel(entrySource),{class:'roster-source'}));
  const detail=el('td');button(detail,'상세',()=>showDetail(applicant)).setAttribute('aria-label',name+' 상세 보기');row.append(detail);fragment.append(row);
 }
 body.append(fragment);
}

export function channelLinks(host,call){
 const label=el('label','홍보 채널',{class:'ops-field'}), channel=el('select');
 for(const {key,name} of channels)channel.append(el('option',name,{value:key}));
 label.append(channel);
 const address=el('input',null,{type:'url',readonly:'','aria-label':'채널별 신청 링크'});
 const update=()=>{address.value=location.origin+'/auditions/'+call.id+'?utm_source='+channel.value+'#application';};
 channel.onchange=update;
 update();
 const status=el('p','',{role:'status'});
 const actions=el('div',null,{class:'actions'});
 button(actions,'채널 링크 복사',async()=>{
  try{await navigator.clipboard.writeText(address.value);status.textContent='채널 링크를 복사했습니다.';}
  catch{address.select();status.textContent='선택된 주소를 복사해주세요.';}
 });
 host.append(label,address,actions,status);
}

export async function visitorSources(call){
 const modal=dialog('오디션 방문 유입경로');
 const status=el('p','최근 7일 통계를 불러오는 중입니다…',{role:'status'});
 modal.body.append(status);
 try{
  const data=await request('/api/admin-visitor-sources?'+new URLSearchParams({callId:call.id,period:'7d'}));
  status.textContent=(data.stale?'갱신 지연 · ':'')+data.from+' ~ '+data.through+' · 최근 7일 · 한국 시간';
  if(!data.sources.length){modal.body.append(el('p','집계된 방문 기록이 없습니다.'));return;}
  const {wrap,body}=tableWithColumns(['유입경로','방문자','조회 수']);
  for(const item of data.sources){
   const row=el('tr');
   row.append(el('td',sourceName(item.hostname)),el('td',item.visitors+'명'),el('td',item.pageviews+'회'));
   body.append(row);
  }
  modal.body.append(wrap,el('p','방문 경로는 브라우저가 전달한 출처를 기준으로 집계합니다. 신청별 출처는 지원자 명단에서 확인할 수 있습니다.'));
 }catch(error){status.textContent=error.message;}
}
