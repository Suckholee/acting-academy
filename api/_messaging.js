const {reservationMessageContext}=require('./_audition-message-context');
const {stageById,stageEligible,scheduleValues}=require('../src/messaging/reservation-stages.cjs');
const {normalizePhone,mobile}=require('../src/messaging/model.cjs');
const {normalizeStage}=require('../src/admissions/model.cjs');
const generalFilter='purposes=not.cs.'+encodeURIComponent(JSON.stringify(['무료특강 신청']));
async function recipients(store,{source,ids,offset=0,callId,projectId,stage='invite',now=Date.now(),env=process.env}){
 if(ids?.length>100){const rows=[];for(let i=0;i<ids.length;i+=100)rows.push(...await recipients(store,{source,ids:ids.slice(i,i+100),offset,callId,projectId,stage,now,env}));return rows;}
 const subset=ids?'&id=in.('+ids.join(',')+')':`&order=created_at.desc,id.asc&offset=${offset}&limit=101`;
 if(source==='reservation'){
  const rows=await store.request('/rest/v1/academy_audition_guests?select=*'+subset+(projectId?'&project_id=eq.'+projectId:''));
  const projects=rows.length?await store.request('/rest/v1/academy_audition_projects?select=id,title,location,opens_at,closes_at,intake_hold_phones&id=in.('+[...new Set(rows.map(r=>r.project_id))].join(',')+')'):[];
  if(!stageById(stage))throw Error('invalid stage');
  const slotIds=[...new Set(rows.map(r=>r.slot_id).filter(Boolean))];
  const slots=slotIds.length?await store.request('/rest/v1/academy_audition_slots?select=id,project_id,starts_at,ends_at,enabled&id=in.('+slotIds.join(',')+')'):[];
  const confirmations=stage!=='invite'&&rows.length?await store.request('/rest/v1/academy_audition_message_confirmations?select=guest_id,stage,context_hash,confirmed_at&stage=eq.'+stage+'&guest_id=in.('+rows.map(r=>r.id).join(',')+')'):[];
  const {tokenFor}=require('./_audition-reservations');const origin=new URL(env.ACADEMY_SITE_URL||'https://www.kactstar.com').origin;
  return rows.map(r=>{
   const p=projects.find(p=>p.id===r.project_id),slot=slots.find(s=>s.id===r.slot_id&&s.project_id===r.project_id);
   const context=reservationMessageContext(r,stage,slot,p?.location);
   const confirmed=stage==='invite'?r.invite_confirmed_hash===r.token_hash:confirmations.some(c=>c.guest_id===r.id&&c.context_hash===context);
   const eligible=!r.revoked&&!(p?.intake_hold_phones||[]).includes(r.phone)&&mobile(r.phone)&&!!p&&(stage==='invite'?!r.slot_id:stageEligible(stage,slot,now));
   return {id:r.id,source,projectId:r.project_id,reservationCode:r.id,name:r.name,phone:r.phone,status:r.revoked?'링크 중지':r.slot_id?'예약 완료':'미예약',title:p?.title||'',location:p?.location||'',createdAt:r.created_at,invitationConfirmed:r.invite_confirmed_hash===r.token_hash,messageStage:stage,messageContext:context,messageConfirmed:confirmed,invitationStatus:(p?.intake_hold_phones||[]).includes(r.phone)?'확인 보류':confirmed?'발송 확인 (관리자)':'발송 대기',eligible,...scheduleValues(slot),reservationNotice:p?.opens_at?'예약 시작: '+new Date(p.opens_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' (한국 시간)':'예약 페이지에서 접수 상태와 시간을 확인해주세요.',reservationHash:r.token_hash,reservationLink:origin+'/audition-reservation#'+tokenFor(r,env)};
  });
 }
 if(source==='casting'){
  const rows=await store.request('/rest/v1/academy_casting_applications?select=id,call_id,answers,status,expires_at,created_at&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+subset+(callId?'&call_id=eq.'+callId:''));
  const calls=rows.length?await store.request('/rest/v1/academy_casting_calls?select=id,document&id=in.('+[...new Set(rows.map(r=>r.call_id))].join(',')+')'):[];
  return rows.map(r=>{const c=calls.find(c=>c.id===r.call_id);const phone=normalizePhone(r.answers.phone);return {id:r.id,source,name:r.answers.name||'이름 없음',phone,status:r.status,title:c?.document.title||'',location:c?.document.location||'',createdAt:r.created_at,eligible:mobile(phone)&&!!c};});
 }
 const rows=await store.request('/rest/v1/academy_inquiries?select=id,name,phone,status,courses,consent,created_at&'+generalFilter+subset);
 const workflows=rows.length?await store.request('/rest/v1/academy_inquiry_workflow?select=inquiry_id,stage,starts_at&inquiry_id=in.('+rows.map(r=>r.id).join(',')+')'):[];
 return rows.map(r=>{const w=workflows.find(w=>w.inquiry_id===r.id),phone=normalizePhone(r.phone);return {id:r.id,source,name:r.name,phone,status:w?.stage||normalizeStage(r.status),course:(r.courses||[]).join(' · ')||'수강 과정',appointment:w?.starts_at?new Date(w.starts_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'',createdAt:r.created_at,eligible:r.consent===true&&mobile(phone)};});
}
module.exports={recipients};
