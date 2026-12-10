const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {createHandler,generate}=require('../api/_inquiries'),auth=require('../api/_admin');
const {inquiryRepository}=require('../scripts/demo-scope.cjs');
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',id='00000000-0000-4000-8000-000000000003',reply='00000000-0000-4000-8000-000000000004';
const member=id=>({user_id:id,status:'active',consented_at:'2026-10-30',verified:true});
async function call(handler,body,method='POST',url='/api/member-inquiries',headers={}){const res={code:200,setHeader(){},status(n){this.code=n;return this;},json(data){this.data=data;return this;}};await handler({method,url,body,headers:{host:'localhost',...headers}},res);return res;}
test('member ownership, consent, idempotent creation and AI failure preserve accepted inquiries',async()=>{
 const repo=inquiryRepository(),one=createHandler({repo,identify:async()=>member(a),answer:async()=>{throw Error('provider');}}),two=createHandler({repo,identify:async()=>member(b)});
 assert.equal((await call(one,{action:'create',requestId:id,text:'수업 문의'})).code,400);
 const payload={action:'create',requestId:id,text:'수업 문의',consent:true,aiConsent:true,user_id:b};const saved=await call(one,payload);assert.equal(saved.code,201);assert.equal(saved.data.thread.user_id,a);assert.equal(saved.data.messages.length,1);assert.match(saved.data.aiError,/저장/);
 assert.equal((await call(one,payload)).data.messages.length,1);
 assert.equal((await call(two,null,'GET','/api/member-inquiries?id='+id)).code,404);assert.deepEqual((await call(two,null,'GET')).data.threads,[]);
 assert.equal((await call(one,payload,'POST','/api/member-inquiries',{origin:'https://evil.test'})).code,403);
 assert.equal((await call(createHandler({repo,identify:async()=>null}),null,'GET')).code,401);
 assert.equal((await call(createHandler({repo,identify:async()=>({...member(a),status:'inactive'})}),null,'GET')).code,403);
});
test('AI and staff replies are distinct; stale writes and non-admin delivery are refused',async()=>{
 const repo=inquiryRepository(),one=createHandler({repo,identify:async()=>member(a),answer:async()=>'승인 자료 안내'});await call(one,{action:'create',requestId:id,text:'질문',consent:true,aiConsent:true});
 assert.deepEqual((await repo.detail(id,a)).messages.map(m=>m.role),['member','ai']);
 const admin=createHandler({repo,admin:true}),before=auth.requireAdmin;
 assert.equal((await call(admin,null,'GET')).code,401);
 try{auth.requireAdmin=async()=>true;const data={id,requestId:reply,text:'담당자가 확인했습니다.',revision:1};assert.equal((await call(admin,{id,status:'answered',revision:1},'PATCH')).code,400);const sent=await call(admin,data);assert.equal(sent.data.delivery,'member_inbox');assert.equal(sent.data.thread.status,'answered');assert.equal(sent.data.messages.at(-1).role,'staff');assert.equal((await call(admin,data)).data.messages.length,3);
 assert.equal((await call(one,{id,requestId:b,text:'추가 질문',revision:0})).code,409);
 const sentByMember=await call(one,{id,requestId:b,text:'추가 질문',revision:2,role:'staff'});assert.equal(sentByMember.data.messages.at(-1).role,'member');assert.equal(sentByMember.data.thread.status,'awaiting_staff');
 assert.equal((await call(admin,{id,confirm:'wrong'},'DELETE')).code,400);assert.equal((await call(admin,{id,confirm:'문의 삭제'},'DELETE')).code,200);assert.equal(await repo.detail(id,a),null);
 }finally{auth.requireAdmin=before;}
});
test('inquiry SQL transactions enforce revisions, request reuse, roles, quotas and cascading deletion',async()=>{
 const db=new PGlite();try{await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);');await db.exec(fs.readFileSync('supabase/migrations/20261012_members.sql','utf8'));await db.exec(fs.readFileSync('supabase/migrations/20261030_member_inquiries.sql','utf8'));
 await db.query('insert into auth.users values ($1),($2)',[a,b]);await db.query("insert into public.academy_members(user_id,email,consented_at) values($1,'a@test.example',now()),($2,'b@test.example',now())",[a,b]);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query('select * from public.academy_inquiry_messages'));await assert.rejects(db.query('select public.create_member_inquiry($1,$2,$3)',[id,a,'질문']));await db.exec('reset role');}
 await db.exec('set role service_role');const create=async(i,u,text)=>(await db.query('select public.create_member_inquiry($1,$2,$3) as result',[i,u,text])).rows[0].result;
 assert.equal((await create(id,a,'질문')).created,true);assert.equal((await create(id,a,'질문')).created,false);await assert.rejects(create(id,b,'질문'));await assert.rejects(create(id,a,'다른 질문'));
 const append=async(role,revision,body='답변')=>(await db.query('select public.append_member_inquiry($1,$2,$3,$4,$5,$6) as result',[id,a,reply,role,body,revision])).rows[0].result;
 assert.equal((await append('staff',0)).thread.status,'answered');assert.equal((await append('staff',0)).created,false);await assert.rejects(append('staff',1,'다른 답변'));await assert.rejects(append('member',0));
 await db.query("update public.academy_members set status='inactive' where user_id=$1",[a]);await assert.rejects(append('member',1));await db.query("update public.academy_members set status='active' where user_id=$1",[a]);
 for(let n=0;n<19;n++)await create(crypto.randomUUID(),a,'새 문의');await assert.rejects(create(crypto.randomUUID(),a,'한도 초과'));
 await db.query('delete from public.academy_members where user_id=$1',[a]);assert.equal((await db.query('select count(*)::int as n from public.academy_inquiry_messages')).rows[0].n,0);
 }finally{await db.close();}
});

test('AI generation preserves inherited HTTP request headers',async()=>{const req=Object.create({headers:{host:'localhost'},socket:{remoteAddress:'127.0.0.1'}});assert.match(await generate(req,'카메라 연기 문의',true),/과정/);});
