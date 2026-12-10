const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {deliver,configuration}=require('../api/_casting-notifications');

const callId='ffc75f4b-4ef8-45fd-b966-e8a4e16bfb32';
const appId='00000000-0000-4000-8000-000000000002';

test('queues only new submissions and changed confirmed slots, claims once, and keeps staff jobs free of applicant phones',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);');
  for(const name of ['20261111_casting','20261111_casting_workflow','20261113_casting_notifications'])await db.exec(readFileSync(`supabase/migrations/${name}.sql`,'utf8'));
  await db.query("insert into academy_casting_calls(id,document) values($1,'{\"status\":\"published\",\"title\":\"Test\"}')",[callId]);
  await db.query("insert into academy_casting_applications(id,call_id,answers,profile,consent_notice) values($1,$2,'{\"phone\":\"01000000001\"}','{}','{}')",[appId,callId]);
  const draft={callRevision:0,schedule:{confirmed:false,assigned:[{id:appId,date:'2099-12-01',time:'14:00',room:1}]}};
  await db.query('insert into academy_casting_workflows(call_id,document) values($1,$2)',[callId,draft]);
  const claim=async()=> (await db.query("select claim_casting_notifications('2020-01-01'::timestamptz) as jobs")).rows[0].jobs;
  const receipt=await claim();assert.equal(receipt.length,2);assert.equal(receipt.find(j=>j.kind==='staff').phone,null);assert.deepEqual(await claim(),[]);
  await db.query('update academy_casting_workflows set document=$1,revision=1',[{...draft,schedule:{...draft.schedule,confirmed:true}}]);
  const [scheduled]=await claim();assert.equal(scheduled.kind,'schedule');assert.equal(scheduled.eligible,true);
  await db.query("update academy_casting_workflows set document=document||'{\"template\":\"New preview\"}',revision=2");
  assert.deepEqual(await claim(),[]);
 }finally{await db.close();}
});

test('disabled dispatch does not read recipients and ambiguous provider outcomes are not marked accepted',async()=>{
 assert.deepEqual(await deliver({config:configuration({}),db:{request(){throw Error('unexpected read');}}}),{enabled:false,processed:0});
 const config={since:new Date('2026-11-13T00:00Z'),staffPhones:['01000000001'],key:'test-key',secret:'test-secret',profile:'test-profile',templates:{receipt:'test-receipt',staff:'test-staff',schedule:'test-schedule'}};
 const patches=[];
 const result=await deliver({config,db:{async request(path,options){if(path.includes('/rpc/'))return [{id:1,kind:'staff',callId,eligible:true,title:'Test'},{id:2,kind:'receipt',callId,eligible:true,title:'Test',phone:'01000000002'}];patches.push(JSON.parse(options.body));}},fetcher:async(url,opts)=>{
  const [message]=JSON.parse(opts.body).messages;
  assert.equal(message.kakaoOptions.disableSms,true);
  assert.match(opts.headers.Authorization,/^HMAC-SHA256 /);
  if(message.kakaoOptions.templateId==='test-staff')return {ok:true,json:async()=>({groupInfo:{groupId:'test'}})};
  throw Error('connection lost');
 }});
 assert.equal(result.accepted,1);assert.equal(result.unknown,1);assert.deepEqual(patches.map(p=>p.status),['accepted','unknown']);
});

test('phone gateway authenticates and keeps live dispatch disabled until configured',async()=>{
 const {createHandler}=require('../api/casting-sms-device');
 const token='t'.repeat(40), patches=[];
 const env={CASTING_SMS_DEVICE_TOKEN:token};
 const store={async request(path,opts){
  const body=JSON.parse(opts.body);
  if(path.includes('/rpc/')){
   assert.equal(body.p_limit,1);
   return [{id:7,kind:'receipt',eligible:true,callId,title:'테스트 오디션',phone:'01000000001'}];
  }
  patches.push({path,body});
 }};
 const handler=createHandler({store,env});
 const run=async(body,credential=token)=>{
  const res={code:200,setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;return this;}};
  await handler({method:'POST',headers:{authorization:`Bearer ${credential}`},body},res);
  return res;
 };
 assert.equal((await run({action:'next'},'wrong')).code,401);
 assert.deepEqual((await run({action:'next'})).data,{enabled:false,job:null});
 Object.assign(env,{CASTING_SMS_ENABLED:'true',CASTING_SMS_START_AT:'2026-11-13T00:00Z'});
 const {job}= (await run({action:'next'})).data;
 assert.deepEqual(job.recipients,['01000000001']);
 assert.match(job.message,/지원서가 접수되었습니다/);
 assert.equal((await run({action:'report',id:7,status:'accepted'})).code,200);
 assert.match(patches[0].path,/id=eq\.7&status=in\.\(sending,unknown\)/);
 assert.equal(patches[0].body.status,'accepted');
});

test('1,000 applicants drain all three notification types in recoverable batches without sending real SMS',async()=>{
 const {randomUUID}=require('node:crypto');
 const {createHandler}=require('../api/casting-sms-device');
 const {createHandler:dashboard}=require('../api/admin-casting-sms');
 const db=new PGlite();
 const token='t'.repeat(40);
 const env={CASTING_SMS_DEVICE_TOKEN:token,CASTING_SMS_START_AT:'2020-01-01T00:00:00Z',CASTING_SMS_STAFF_PHONES:'01000000002'};
 const posted=[];
 const store={async request(path,options){
  const body=JSON.parse(options.body);
  if(path.endsWith('/claim_casting_sms_batch'))return (await db.query('select claim_casting_sms_batch($1,$2) as result',[body.p_batch,body.p_since])).rows[0].result;
  if(path.endsWith('/report_casting_sms_batch'))return db.query('select report_casting_sms_batch($1,$2)',[body.p_batch,JSON.stringify(body.p_results)]);
  if(path.endsWith('/casting_sms_dashboard'))return (await db.query('select casting_sms_dashboard($1,$2) as result',[body.p_call,body.p_since])).rows[0].result;
  if(path.includes('/academy_casting_sms_device?'))return db.query('insert into academy_casting_sms_device values($1,$2,$3) on conflict(id) do update set last_seen_at=excluded.last_seen_at,state=excluded.state',[body.id,body.last_seen_at,body.state]);
  throw Error('Unexpected database route');
 }};
 const handle=createHandler({store,env});
 const read=dashboard({store,env,requireAdmin:async(req,res)=>req.admin||!!(res.status(401).end()&&false)});
 async function run(handler,req){
  const res={code:200,setHeader(){},status(code){this.code=code;return this;},end(){},json(data){this.data=data;return this;}};
  await handler(req,res);
  return res;
 }
 const device=(body,credential=token)=>run(handle,{method:'POST',headers:{authorization:'Bearer '+credential},body});
 const stats=(admin=true)=>run(read,{method:'GET',url:'/api/admin-casting-sms?callId='+callId,admin});
 try{
  await db.exec('create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);');
  for(const name of ['20261111_casting','20261111_casting_workflow','20261113_casting_notifications','20261113_casting_sms_dashboard']){
   await db.exec(readFileSync(`supabase/migrations/${name}.sql`,'utf8'));
  }
  await db.query('insert into academy_casting_calls(id,document) values($1,$2)',[callId,{status:'published',title:'테스트 오디션',location:'가상 심사실'}]);
  const applicants=Array.from({length:1000},()=>randomUUID());
  await db.query("insert into academy_casting_applications(id,call_id,answers,profile,consent_notice) select id,$1,'{\"phone\":\"01000000001\"}','{}','{}' from unnest($2::uuid[]) id",[callId,applicants]);
  await db.query('insert into academy_casting_workflows(call_id,document) values($1,$2)',[callId,{callRevision:0,schedule:{confirmed:true,assigned:applicants.map(id=>({id,date:'2099-12-01',time:'14:00',room:1}))}}]);
  assert.equal((await stats(false)).code,401);
  assert.equal((await device({action:'heartbeat',state:'ready'},'wrong')).code,401);
  assert.deepEqual((await device({action:'heartbeat',state:'ready'})).data,{enabled:false});
  const before=(await stats()).data;
  assert.equal(before.enabled,false);
  assert.equal(before.device.state,'ready');
  assert.equal(before.counts.reduce((sum,row)=>sum+row.count,0),3000);
  assert(!JSON.stringify(before).includes('01000000001'));
  assert.equal((await device({action:'nextBatch',batch:randomUUID()})).data.enabled,false);
  env.CASTING_SMS_ENABLED='true';
  const canceled=randomUUID();
  assert.equal((await device({action:'reportBatch',batch:canceled,results:[]})).code,200);
  assert.deepEqual((await device({action:'nextBatch',batch:canceled})).data.jobs,[]);
  const first=randomUUID();
  const initial=(await device({action:'nextBatch',batch:first})).data.jobs;
  assert.equal(initial.length,20);
  assert.deepEqual((await device({action:'nextBatch',batch:first})).data.jobs,initial);
  const interrupted={id:initial[0].id,status:'unknown'};
  const finished={id:initial[1].id,status:'accepted'};
  const partial={action:'reportBatch',batch:first,results:[interrupted,finished]};
  assert.equal((await device(partial)).code,200);
  assert.equal((await device(partial)).code,200);
  posted.push(finished.id);
  assert.deepEqual((await device({action:'nextBatch',batch:first})).data.jobs,[]);

  let batches=1;
  while(true){
   const batch=randomUUID();
   const response=(await device({action:'nextBatch',batch})).data;
   assert(response.jobs.length<=20);
   const results=response.jobs.map(job=>{
    assert(job.recipients.length===1);
    posted.push(job.id);
    return {id:job.id,status:'accepted'};
   });
   assert.equal((await device({action:'reportBatch',batch,results})).code,200);
   if(!response.more)break;
   assert(++batches<=151);
  }
  assert.equal(posted.length,2999);
  assert.equal(new Set(posted).size,2999);
  assert(!posted.includes(interrupted.id));
  const final=(await stats()).data;
  assert.equal(final.counts.find(row=>row.status==='unknown').count,1);
  assert.equal(final.counts.filter(row=>row.status==='accepted').reduce((sum,row)=>sum+row.count,0),2999);
  assert.equal(final.oldestPendingAt,null);
 }finally{await db.close();}
});
