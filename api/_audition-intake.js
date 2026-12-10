const crypto=require('node:crypto');
const storage=require('./_cms-store');
const {planImport}=require('../src/reservations/roster.cjs');
async function syncApplications(projectId,{store=storage,env=process.env,applicationId=null}={}){
 const [project]=await store.request('/rest/v1/academy_audition_projects?id=eq.'+projectId+'&select=id,call_id,intake_hold_phones');
 if(!project?.call_id)return {created:0,review:[]};
 const apps=[];for(let offset=0;offset<20000;offset+=500){const rows=await store.request('/rest/v1/academy_casting_applications?select=id,answers&call_id=eq.'+project.call_id+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&order=created_at,id&limit=500&offset='+offset+(applicationId?'&id=eq.'+applicationId:''));apps.push(...rows);if(rows.length<500)break;if(offset===19500)throw Error('roster_limit');}
 const guests=[];for(let offset=0;offset<20000;offset+=500){const rows=await store.request('/rest/v1/academy_audition_guests?select=id,name,phone,email,application_id,sources&project_id=eq.'+projectId+'&order=id&limit=500&offset='+offset);guests.push(...rows);if(rows.length<500)break;if(offset===19500)throw Error('roster_limit');}
 const plan=planImport(apps.map(a=>({name:a.answers.name,phone:a.answers.phone,email:a.answers.email||'',application_id:a.id,sources:['홈페이지 · '+a.id]})),guests);
 const {tokenFor,hashToken}=require('./_audition-reservations');let created=0,merged=0;const review=[...plan.review];
 for(const row of plan.ready){if((project.intake_hold_phones||[]).includes(row.phone)){review.push({...row,issue:'외부 명단 연락처 충돌 · 확인 보류'});continue;}const old=guests.find(g=>g.id===row.existing_id);if(old&&row.sources.every(s=>(old.sources||[]).includes(s)))continue;
  const g={...row,project_id:projectId,id:crypto.randomUUID(),token_version:crypto.randomBytes(24).toString('hex')};g.token_hash=hashToken(tokenFor(g,env));
  const r=await store.request('/rest/v1/rpc/import_audition_guest',{method:'POST',body:JSON.stringify({p_data:g})});
  if(r.error)review.push({...row,issue:'기존 연락처와 충돌 · 확인 필요'});else if(r.status==='created')created++;else merged++;
 }
 return {created,merged,review:review.map(r=>({name:r.name,phone:r.phone,application_id:r.application_id,issue:r.issue}))};
}
async function syncApplication(callId,applicationId,{store=storage,env=process.env}={}){
 const projects=await store.request('/rest/v1/academy_audition_projects?call_id=eq.'+callId+'&select=id');
 for(const p of projects)await syncApplications(p.id,{store,env,applicationId});
}
module.exports={syncApplications,syncApplication};
