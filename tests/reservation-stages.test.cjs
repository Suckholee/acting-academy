const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const {stages,stageEligible,scheduleValues}=require('../src/messaging/reservation-stages.cjs');
const {recipients}=require('../api/_messaging');
const {prepare,templates}=require('../src/messaging/model.cjs');
const {createHandler}=require('../api/admin-messages');
const env={ADMIN_SESSION_SECRET:'stage-tests-only-'.repeat(4)};
function fixture(){
 const project={id:crypto.randomUUID(),title:'테스트 오디션',location:'테스트 장소',intake_hold_phones:[]};
 const start=new Date(Date.now()+86400000*5).toISOString(),end=new Date(Date.parse(start)+3600000).toISOString();
 const slot={id:crypto.randomUUID(),project_id:project.id,starts_at:start,ends_at:end,enabled:true};
 const guest={id:crypto.randomUUID(),project_id:project.id,name:'가상 지원자',phone:'01000000001',token_version:'v1',token_hash:'a'.repeat(64),revision:1,slot_id:slot.id,revoked:false};
 const confirmations=[],writes=[];
 const store={request:async(route,options)=>{
  if(route.startsWith('/rest/v1/academy_audition_message_confirmations')){if(options?.method==='POST'){const data=JSON.parse(options.body);writes.push(data);const i=confirmations.findIndex(c=>c.stage===data.stage);if(i>=0)confirmations[i]=data;else confirmations.push(data);return null;}return confirmations.filter(c=>route.includes('stage=eq.'+c.stage));}
  if(options)throw Error('unexpected write');
  if(route.startsWith('/rest/v1/academy_audition_guests'))return [guest];
  if(route.startsWith('/rest/v1/academy_audition_projects'))return [project];
  if(route.startsWith('/rest/v1/academy_audition_slots'))return [slot];
  throw Error(route);
 }};
 return {project,slot,guest,confirmations,writes,store};
}
test('stage timing uses Korean calendar day and excludes unbooked, canceled and disabled slots',()=>{
 const slot={starts_at:'2026-11-29T11:00:00+09:00',ends_at:'2026-11-29T12:00:00+09:00',enabled:true};
 assert(stageEligible('invite',null));assert(!stageEligible('invite',slot));
 assert(stageEligible('reminder',slot,Date.parse('2026-11-28T23:59:59+09:00')));
 assert(!stageEligible('reminder',slot,Date.parse('2026-11-29T00:00:00+09:00')));
 assert(!stageEligible('thanks',slot,Date.parse('2026-11-29T11:59:59+09:00')));
 assert(stageEligible('thanks',slot,Date.parse('2026-11-29T12:00:00+09:00')));
 for(const stage of stages.filter(s=>s.id!=='invite')){assert(!stageEligible(stage.id,null));assert(!stageEligible(stage.id,{...slot,enabled:false}));}
 assert.equal(scheduleValues(slot).reservationDateTime,'2026-11-29 11:00~12:00 (한국 시간)');
});
test('personal links stay stable across stages; confirmations are separate and reset after booking changes',async()=>{
 const f=fixture(),get=async(stage,now=Date.now())=>(await recipients(f.store,{source:'reservation',ids:[f.guest.id],stage,now,env}))[0];
 const confirmed=await get('confirmed'),reminder=await get('reminder',Date.parse(f.slot.starts_at)-86400000),thanks=await get('thanks',Date.parse(f.slot.ends_at)+1);
 assert(confirmed.eligible&&reminder.eligible&&thanks.eligible);
 assert.equal(confirmed.reservationLink,reminder.reservationLink);assert.equal(confirmed.reservationLink,thanks.reservationLink);
 assert.equal(confirmed.reservationCode,f.guest.id);assert.equal(confirmed.reservationCode,reminder.reservationCode);assert.equal(confirmed.projectId,f.project.id);
 f.confirmations.push({guest_id:f.guest.id,stage:'confirmed',context_hash:confirmed.messageContext});
 assert((await get('confirmed')).messageConfirmed);assert(!reminder.messageConfirmed);
 f.guest.revision++;assert(!(await get('confirmed')).messageConfirmed);assert.equal((await get('confirmed')).reservationLink,confirmed.reservationLink);
 f.guest.slot_id=null;assert(!(await get('confirmed')).eligible);assert((await get('invite')).eligible);
 f.project.intake_hold_phones=[f.guest.phone];assert(!(await get('invite')).eligible);
});
const response=()=>({code:200,setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;return this;},end(){return this;}});
test('stage previews personalize schedules, reject mismatches and never send; stale confirmations are refused',async()=>{
 const f=fixture(),handler=createHandler({store:f.store,env,requireAdmin:async()=>true});
 const run=async body=>{const res=response();await handler({method:'POST',url:'/api/admin-messages',body},res);return res;};
 const payload={source:'reservation',stage:'confirmed',ids:[f.guest.id],templateId:'reservation-confirmed',text:templates.find(t=>t.id==='reservation-confirmed').text,requestId:crypto.randomUUID()};
 const preview=await run({...payload,action:'preview'});assert.equal(preview.code,200);const job=preview.data.jobs[0];assert.match(job.message,/가상 지원자님/);assert.match(job.message,/테스트 장소/);assert(job.message.includes(scheduleValues(f.slot).reservationDateTime));assert(!job.message.includes('{'));assert.equal(f.writes.length,0);
 assert.equal((await run({...payload,action:'send'})).code,409);
 assert.equal((await run({...payload,action:'preview',projectId:crypto.randomUUID()})).code,409);
 assert.equal((await run({...payload,action:'preview',stage:'reminder'})).code,400);
 const confirm={action:'confirm_web_sent',source:'reservation',id:f.guest.id,hash:job.reservationHash,context:job.messageContext,stage:'confirmed',confirmed:true};
 assert.equal((await run(confirm)).code,200);assert.equal(f.writes.length,1);assert.equal(f.writes[0].stage,'confirmed');assert.equal(f.guest.invite_confirmed_hash,undefined);
 f.guest.revision++;assert.equal((await run(confirm)).code,409);assert.equal(f.writes.length,1);
 f.guest.slot_id=null;assert.equal((await run({...payload,action:'preview'})).code,400);
});
test('different people receive different links and correct dates in each prepared message',async()=>{
 const a=fixture(),b=fixture();b.guest.name='다른 신청자';b.guest.phone='01000000002';
 const people=[...(await recipients(a.store,{source:'reservation',ids:[a.guest.id],stage:'confirmed',env})),...(await recipients(b.store,{source:'reservation',ids:[b.guest.id],stage:'confirmed',env}))];
 const {jobs}=prepare(templates.find(t=>t.id==='reservation-confirmed').text,people);
 assert.notEqual(people[0].reservationLink,people[1].reservationLink);
 for(let i=0;i<2;i++){assert(jobs[i].message.includes(people[i].reservationLink));assert(!jobs[i].message.includes(people[1-i].reservationLink));}
});
test('stage confirmation storage remains private and independent per stage',async()=>{
 const {PGlite}=require('@electric-sql/pglite'),db=new PGlite();try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table academy_audition_guests(id uuid primary key);');
  await db.exec(fs.readFileSync('supabase/migrations/20261117150000_audition_message_stages.sql','utf8'));
  const id=crypto.randomUUID();await db.query('insert into academy_audition_guests values($1)',[id]);
  await db.query("insert into academy_audition_message_confirmations(guest_id,stage,context_hash) values($1,'confirmed',$2),($1,'reminder',$3)",[id,'a'.repeat(64),'b'.repeat(64)]);
  assert.equal((await db.query('select count(*)::int n from academy_audition_message_confirmations')).rows[0].n,2);
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query('select * from academy_audition_message_confirmations'));await db.exec('reset role');}
 }finally{await db.close();}
});

test('roster displays independent milestone records and drops stale messages after changing an appointment',async()=>{
 const {reservationStageConfirmations}=require('../api/_audition-message-context');
 const {rosterProgress}=require('../src/reservations/progress.cjs');
 const {project,slot,guest,store}=fixture();
 const now=Date.parse(slot.starts_at)-86400000;
 assert.deepEqual(rosterProgress({...guest,invitation_status:'pending'},null,now),['완료','대기','미확정','예약 전','예약 전']);
 const stages=['confirmed','reminder'];
 const entries=await Promise.all(stages.map(stage=>recipients(store,{source:'reservation',ids:[guest.id],stage,now,env})));
 guest.message_confirmations=entries.map(([entry])=>({stage:entry.messageStage,context_hash:entry.messageContext,confirmed_at:new Date(now).toISOString()}));
 const display=()=>rosterProgress({...guest,invitation_status:'confirmed',stage_confirmations:reservationStageConfirmations(guest,slot,project.location)},slot,now);
 assert.deepEqual(display(),['완료','완료','완료','완료','완료']);
 guest.revision++;
 assert.deepEqual(display(),['완료','완료','완료','대기','대기']);
 assert.equal(rosterProgress({...guest,intake_held:true},null,now)[0],'보류');
});
