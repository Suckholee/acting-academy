import {el,button,field} from '../operations/ui.js';

export const GOOGLE_MESSAGES_URL='https://messages.google.com/web/';
export function googleWebPreparation(parent,preview,{refresh,confirmSent,validate,copy=value=>navigator.clipboard.writeText(value),now=()=>Date.now()}={}){
 const jobs=preview.jobs;let index=0;
 if(jobs[0]?.messageStage){const {stageById}=require('./reservation-stages.cjs');parent.append(el('h3',stageById(jobs[0].messageStage)?.title||'예약 안내'));}
 parent.append(el('p',`${jobs.length}명 · Google 메시지 웹 발송 준비`,{class:'sms-confirm-total'}),el('p','kactstar@gmail.com으로 연결된 Google 메시지 웹에서 한 사람씩 전송하세요. 받는 번호와 해당 지원자의 전용 링크를 함께 확인해주세요.',{class:'sms-notice'}));
 parent.append(el('a','Google 메시지 웹 열기 ↗',{href:GOOGLE_MESSAGES_URL,target:'_blank',rel:'noopener noreferrer',class:'sms-btn sms-primary'}));
 parent.append(el('p','이 화면은 번호와 문구만 준비합니다. 복사하거나 다음 사람으로 이동해도 발송 완료로 기록되지 않으며, 실제 발송 결과는 Google 메시지 웹에서 확인해야 합니다. 단체 대화에 개인 링크를 보내지 마세요.',{class:'sms-caption'}));
 const picker=el('select',null,{'aria-label':'문자 준비 대상',class:'sms-web-picker'});
 jobs.forEach((job,i)=>picker.append(el('option',`${i+1}. ${job.name} · ${job.phone}`,{value:i})));
 parent.append(picker);const card=el('section',null,{class:'sms-web-card'});parent.append(card);
 function render(){
  card.replaceChildren();const job=jobs[index];if(!job)return;
  card.append(el('h3',`${index+1} / ${jobs.length} · ${job.name}`));
  const phone=field(card,'받는 사람 번호','text',job.phone);phone.readOnly=true;
  const message=field(card,'이 사람에게 보낼 문구','textarea',job.message);message.readOnly=true;message.rows=9;
  const note=el('p','번호와 문구를 복사한 뒤 Google 메시지 웹에 붙여넣으세요.',{role:'status'});
  const actions=el('div',null,{class:'sms-heading-actions'});
  const copyValue=async(input,label)=>{if(now()>=preview.expires){note.textContent='준비한 지 10분이 지났습니다. 최신 명단·링크 다시 확인을 눌러주세요.';return;}try{if(validate)await validate(job);}catch(e){note.textContent=e.message;return;}try{await copy(input.value);note.textContent=label+'를 복사했습니다. 실제 발송은 Google 메시지 웹에서 확인해주세요.';}catch{input.focus();input.select();note.textContent='자동 복사에 실패했습니다. 선택된 내용을 직접 복사해주세요.';}};
  button(actions,'번호 복사',()=>copyValue(phone,'번호'));button(actions,'개인 문구 복사',()=>copyValue(message,'문구'));
  card.append(actions,note);const nav=el('div',null,{class:'sms-heading-actions'});
  const previous=button(nav,'이전 사람',()=>move(index-1)),next=button(nav,'다음 사람',()=>move(index+1));previous.disabled=index===0;next.disabled=index===jobs.length-1;
  card.append(nav);button(card,'최신 명단·링크 다시 확인',refresh);
  if(job.messageConfirmed??job.invitationConfirmed)card.append(el('p','관리자가 Google 메시지 웹에서 발송한 것으로 확인한 대상입니다. 수신 확인을 의미하지 않습니다.'));
  else if(confirmSent){const ack=el('label'),check=el('input',null,{type:'checkbox'});ack.append(check,el('span','Google 메시지 웹에서 이 사람에게 실제 전송했음을 확인했습니다.'));card.append(ack);const record=button(card,'발송한 것으로 기록',async()=>{record.disabled=true;check.disabled=true;try{await confirmSent(job);job.messageConfirmed=true;render();}catch(e){note.textContent=e.message;check.disabled=false;record.disabled=!check.checked;}});record.disabled=true;check.onchange=()=>record.disabled=!check.checked;}

 }
 function move(next){index=next;picker.value=String(index);render();}
 picker.onchange=()=>move(Number(picker.value));render();
}
