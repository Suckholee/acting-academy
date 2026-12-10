const {test}=require('node:test');const assert=require('node:assert/strict');const {readFileSync}=require('node:fs');const {randomUUID}=require('node:crypto');const {PGlite}=require('@electric-sql/pglite');
const {prepare,templates}=require('../src/messaging/model.cjs');
const person={id:randomUUID(),source:'casting',name:'가상 지원자',phone:'01000000001',eligible:true,title:'가상 공고',location:'가상 심사실'};
test('personalization, duplicate phone exclusion and incomplete template rejection',()=>{
 const result=prepare(templates[0].text,[person,{...person,id:randomUUID(),name:'중복 번호'}]);assert.equal(result.jobs.length,1);assert.deepEqual(result.duplicates,['중복 번호']);assert.match(result.jobs[0].message,/가상 지원자님/);
 assert.throws(()=>prepare('안내 드립니다. [날짜와 시간 입력]',[person]),/먼저 입력/);assert.throws(()=>prepare('상담 시간 안내: {상담일시}',[person]),/정보를 먼저/);assert.throws(()=>prepare(templates[0].text,[{...person,eligible:false}]),/발송할 수 없는/);assert.throws(()=>prepare('안내 드립니다. {없는항목}',[person]),/정보를 먼저/);
});
test('transactional queue is idempotent, private, cancellable, and recovers ambiguous sends without repeats',async()=>{
 const db=new PGlite();try{
  await db.exec("create role anon;create role authenticated;create role service_role;create table academy_casting_applications(id uuid primary key,expires_at timestamptz,answers jsonb);create table academy_inquiries(id uuid primary key,consent boolean,phone text,purposes jsonb);");
  await db.exec(readFileSync('supabase/migrations/20261115_manual_sms.sql','utf8'));
  const id=randomUUID(),a=randomUUID(),b=randomUUID(),c=randomUUID();
  await db.query("insert into academy_casting_applications values($1,now()+interval '1 year',$2),($3,now()+interval '1 year',$4)",[a,{phone:'01000000001'},b,{phone:'01000000002'}]);
  await db.query("insert into academy_inquiries values($1,true,'01000000003','[]')",[c]);
  const jobs=[{...person,recipientId:a,message:'[테스트] 가상 발송 안내입니다.'},{...person,recipientId:b,phone:'01000000002',message:'[테스트] 두 번째 가상 발송 안내입니다.'}];
  const enqueue=(campaign=id,hash='hash',source='casting',rows=jobs)=>db.query('select enqueue_academy_sms($1,$2,$3,$4,$5,$6) as result',[campaign,hash,source,'custom','직접 작성',JSON.stringify(rows)]);
  assert.equal((await enqueue()).rows[0].result.total,2);assert.equal((await enqueue()).rows[0].result.repeated,true);await assert.rejects(enqueue(id,'changed'),/request_conflict/);
  assert.equal((await db.query('select count(*)::int as n from academy_sms_jobs')).rows[0].n,2);
  const batch=randomUUID();const claim=async b=>(await db.query('select claim_academy_sms($1) as jobs',[b])).rows[0].jobs;
  const first=await claim(batch);assert.equal(first.length,2);assert.deepEqual(await claim(batch),first);assert.deepEqual(await claim(randomUUID()),[]);
  const report=results=>db.query('select report_academy_sms($1,$2)',[batch,JSON.stringify(results)]);
  await report([{id:first[0].id,status:'unknown'}]);await report([{id:first[0].id,status:'unknown'}]);assert.deepEqual(await claim(batch),[]);
  const next=await claim(randomUUID());assert.equal(next.length,1);assert.equal(next[0].id,first[1].id);
  await db.query("update academy_sms_jobs set updated_at=now()-interval '11 minutes' where status='sending'");await claim(randomUUID());
  assert.equal((await db.query("select count(*)::int as n from academy_sms_jobs where status='unknown'")).rows[0].n,2);
  const canceled=randomUUID();await enqueue(canceled,'new');assert.equal((await db.query('select cancel_academy_sms($1) as n',[canceled])).rows[0].n,2);assert.deepEqual(await claim(randomUUID()),[]);
  const consultation=randomUUID();await enqueue(consultation,'consult','consultation',[{...person,recipientId:c,phone:'01000000003',message:'[테스트] 가상 상담 안내입니다.'}]);await db.query('update academy_inquiries set consent=false where id=$1',[c]);assert.deepEqual(await claim(randomUUID()),[]);
  assert.equal((await db.query("select status from academy_sms_jobs where campaign_id=$1",[consultation])).rows[0].status,'skipped');
  await assert.rejects(enqueue(randomUUID(),'no-consent','consultation',[{...person,recipientId:c,phone:'01000000003',message:'[테스트] 가상 상담 안내입니다.'}]),/recipient_changed/);
  const erased=randomUUID();await enqueue(erased,'erase');await db.query('delete from academy_casting_applications where id in ($1,$2)',[a,b]);assert.deepEqual(await claim(randomUUID()),[]);
  const privacy=await db.query("select has_table_privilege('anon','academy_sms_jobs','select') as jobs,has_function_privilege('anon','claim_academy_sms(uuid)','execute') as claim");assert.deepEqual(privacy.rows[0],{jobs:false,claim:false});
  assert((await db.query('select academy_sms_history() as data')).rows[0].data.length>0);
 }finally{await db.close();}
});
const response=()=>({code:200,setHeader(){},status(n){this.code=n;return this;},json(data){this.data=data;return this;},end(){return this;}});
test('preview proof blocks changes, unsigned sends, missing records, wrong source, and unauthenticated access',async()=>{
 const {createHandler}=require('../api/admin-messages');const records=[{id:person.id,call_id:randomUUID(),answers:{name:person.name,phone:person.phone},status:'접수'}];const writes=[];
 const store={async request(route,options){if(route.startsWith('/rest/v1/academy_casting_applications'))return records;if(route.startsWith('/rest/v1/academy_casting_calls'))return [{id:records[0].call_id,document:{title:person.title}}];if(route.endsWith('/enqueue_academy_sms')){writes.push(JSON.parse(options.body));return {id:writes.at(-1).p_id,total:1};}throw Error(route);}};
 const env={ADMIN_SESSION_SECRET:'test'.repeat(12),SMS_MANUAL_ENABLED:'true'};
 const handler=createHandler({store,env,requireAdmin:async(req,res)=>{if(req.admin)return true;res.status(401).json({error:'login'});return false;}});
 const base={source:'casting',ids:[person.id],templateId:'casting-receipt',text:templates[0].text,requestId:randomUUID()};
 const run=async(body,admin=true)=>{const res=response();await handler({method:'POST',url:'/api/admin-messages',admin,body},res);return res;};
 assert.equal((await run({...base,action:'send'},false)).code,401);assert.equal((await run({...base,action:'send'})).code,409);
 const preview=await run({...base,action:'preview'});assert.equal(preview.code,200);assert.equal(preview.data.jobs.length,1);
 assert.equal((await run({...base,action:'send',proof:preview.data.proof,text:base.text+' 바뀜'})).code,409);
 assert.equal((await run({...base,action:'send',proof:preview.data.proof})).code,200);assert.equal(writes.length,1);
 assert.equal((await run({...base,action:'preview',templateId:'consultation-call'})).code,400);
 records.length=0;assert.equal((await run({...base,action:'send',proof:preview.data.proof})).code,409);
});
test('new device endpoint requires token and manual dispatch can run while automatic notifications stay disabled',async()=>{
 const {createHandler}=require('../api/sms-device');const calls=[],env={CASTING_SMS_DEVICE_TOKEN:'t'.repeat(40),SMS_MANUAL_ENABLED:'true'};
 const store={async request(route,options){calls.push(route);if(route.endsWith('claim_academy_sms'))return [{id:1,message:'테스트',recipients:['01000000001']}];return null;}};
 const handler=createHandler({store,env});const run=async(body,token=env.CASTING_SMS_DEVICE_TOKEN)=>{const r=response();await handler({method:'POST',headers:{authorization:'Bearer '+token},body},r);return r;};
 assert.equal((await run({action:'nextBatch',batch:randomUUID()},'wrong')).code,401);assert.equal(calls.length,0);
 assert.equal((await run({action:'heartbeat',state:'ready'})).data.enabled,true);
 const r=await run({action:'nextBatch',batch:randomUUID()});assert.equal(r.data.jobs.length,1);assert(!calls.some(s=>s.endsWith('claim_casting_sms_batch')));
 const batch=randomUUID();await run({action:'reportBatch',batch,results:[{id:1,status:'unknown'}]});assert(calls.some(s=>s.endsWith('report_academy_sms')));assert(calls.some(s=>s.endsWith('report_casting_sms_batch')));
 assert.equal((await run({action:'reportBatch',batch,results:[{id:1,status:'pending'}]})).code,400);
});

test('Google Messages keeps each actor sharing an agency phone and their own reservation link',()=>{
 const projectId=randomUUID();
 const people=Array.from({length:12},(_,i)=>({...person,id:randomUUID(),projectId,source:'reservation',
  name:'배우'+i,phone:i<5?'01000000001':i<8?'01000000002':'01000000003',reservationLink:'https://example.test/#'+i}));
 const namesake={...people[0],id:randomUUID(),phone:'01000000004',reservationLink:'https://example.test/#other'};
 const result=prepare('{이름}님 오디션 예약 안내입니다. {예약링크}',[...people,namesake,{...people[0],id:randomUUID()}]);
 assert.deepEqual(result.jobs.map(j=>j.recipientId),[...people,namesake].map(p=>p.id));
 assert.deepEqual(result.duplicates,[people[0].name]);
 for(const [index,job] of result.jobs.entries())assert(job.message.endsWith([...people,namesake][index].reservationLink));
});
