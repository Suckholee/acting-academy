const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {createDemo}=require('../scripts/demo-casting.cjs');
const casting=require('../api/casting').createHandler;
const adminCasting=require('../api/admin-casting').createHandler;
const core=require('../api/_casting');

const callId='11111111-1111-4111-8111-111111111111';
const memberId='00000000-0000-4000-8000-000000000010';
const applicationId='00000000-0000-4000-8000-000000000011';
const otherId='00000000-0000-4000-8000-000000000012';

async function post(handler,body,headers={}){
  const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},
    json(v){this.data=v;return this;},end(v){this.data=v;return this;}};
  await handler({method:'POST',url:'/api/test',body,headers:{host:'localhost',...headers}},res);
  return res;
}

test('submission records portfolio consent from the authenticated applicant only',async()=>{
  process.env.ADMIN_SESSION_SECRET='test-casting-member-portfolio-key-123';
  const {repo}=createDemo({showcase:true});
  const [example]=await repo.applications(callId,0);
  const file={name:'profile.pdf',size:10,type:'application/pdf',kind:'document',callId,
    path:callId+'/'+applicationId+'.pdf',expires:Date.now()+60000};
  const options={repo,limit:async()=>{},storage:()=>({info:async()=>({data:{size:10,content_type:'application/pdf'}})})};
  const body={action:'submit',callId,revision:0,answers:example.answers,includeMemberPortfolio:true};
  const guest=casting({...options,requireMember:async()=>null});
  assert.equal((await post(guest,{...body,receipt:core.signReceipt(file)})).code,403);
  const member=casting({...options,requireMember:async()=>({id:memberId})});
  const result=await post(member,{...body,memberId:otherId,receipt:core.signReceipt({...file,memberId})});
  assert.equal(result.code,201);
  const saved=await repo.application(result.data.id);
  assert.equal(saved.profile.memberId,memberId);
  assert.equal(saved.profile.memberPortfolio,true);
  assert.equal(saved.answers.includeMemberPortfolio,true);
});

test('admin portfolio read requires an authenticated admin, a matching snapshot and an unexpired application',async()=>{
  const body={action:'memberPortfolio',id:applicationId};
  let reads=0;
  const portfolioRepo={get:async id=>{reads++;assert.equal(id,applicationId);return {document:{name:'제출본'},attachments:[]};},
    file:async id=>{assert.equal(id,applicationId);return {mime:'image/jpeg',content:'\\xffd8ff'};}};
  const application={id:applicationId,profile:{memberPortfolio:true},expires_at:'2099-01-01'};
  const handler=(requireAdmin,record=application)=>adminCasting({repo:{application:async()=>record},portfolioRepo,requireAdmin});
  assert.equal((await post(handler(async(req,res)=>{res.status(401).json({});return false;}),body)).code,401);
  assert.equal((await post(handler(async()=>true,{...application,expires_at:'2020-01-01'}),body)).code,404);
  assert.equal((await post(handler(async()=>true,{...application,profile:{memberId}}),body)).code,404);
  assert.equal(reads,0);
  assert.equal((await post(handler(async()=>true),body)).data.document.name,'제출본');
  const photo=await post(handler(async()=>true),{...body,slot:1});
  assert.equal(photo.headers['Content-Type'],'image/jpeg');
  assert.equal(photo.data.toString('hex'),'ffd8ff');
});

test('SQL snapshots the submitted profile and files and deletes them with the application',async()=>{
  const db=new PGlite();
  try{
    await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);');
    for(const name of ['20261012_members','20261111_casting','20261111_casting_concurrency','20261113_member_portfolio','20261113_member_portfolio_casting']){
      await db.exec(fs.readFileSync('supabase/migrations/'+name+'.sql','utf8'));
    }
    await db.query('insert into auth.users values ($1)',[memberId]);
    await db.query("insert into academy_members(user_id,email,consented_at) values ($1,'test@example.test',now())",[memberId]);
    const {repo}=createDemo({showcase:true});
    await db.query('insert into academy_casting_calls(id,document) values($1,$2)',[callId,(await repo.call(callId)).document]);
    await db.exec('set role service_role');
    const submit=(id,answers,profile)=>db.query('select submit_casting_application($1,$2,0,$3,$4)',[id,callId,answers,profile]);
    const profile={path:'submitted.pdf',submittedAs:'member',memberPortfolio:true,memberId};
    await assert.rejects(submit(applicationId,{consent:true},profile),/portfolio_missing/);
    await db.query('insert into academy_member_portfolios(user_id,document) values($1,$2)',[memberId,{name:'제출 당시'}]);
    await db.query("insert into academy_member_portfolio_files(user_id,slot,name,mime,content) values($1,1,'test.png','image/png',$2)",[memberId,new Uint8Array([1,2])]);
    await assert.rejects(submit(applicationId,{consent:true},{...profile,submittedAs:'guest'}),/portfolio_not_authorized/);
    await submit(applicationId,{consent:true,includeMemberPortfolio:true},profile);
    await assert.rejects(submit(otherId,{consent:true},profile),/request_conflict/);
    await submit(otherId,{consent:true},{path:'ordinary.pdf',submittedAs:'member',memberId});
    await db.query('update academy_member_portfolios set document=$1 where user_id=$2',[{name:'수정 이후'},memberId]);
    await db.query('delete from academy_member_portfolio_files where user_id=$1',[memberId]);
    const [snapshot]=(await db.query('select * from academy_casting_portfolios')).rows;
    assert.equal(snapshot.application_id,applicationId);
    assert.equal(snapshot.document.name,'제출 당시');
    assert.equal((await db.query('select * from academy_casting_portfolio_files')).rows.length,1);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select * from academy_casting_portfolio_files'),/permission denied/);
    await db.exec('reset role; set role service_role');
    await db.query('delete from academy_casting_applications where id=$1',[applicationId]);
    assert.equal((await db.query('select * from academy_casting_portfolio_files')).rows.length,0);
    assert.equal((await db.query('select * from academy_casting_portfolios')).rows.length,0);
  }finally{await db.close();}
});

test('the submission choice starts unchecked and the admin detail renders submitted data when opened',async()=>{
  const {buildSync}=require('esbuild');
  const {parseHTML}=require('linkedom');
  const vm=require('node:vm');
  const {document,window}=parseHTML('<html><body><section id="schedule"></section><dialog><main></main></dialog></body></html>');
  const built=buildSync({entryPoints:['src/casting/member-portfolio.js'],bundle:true,write:false,format:'cjs'}).outputFiles[0].text;
  const module={exports:{}};
  const requests=[];
  const profile={name:'시연 배우',credits:[{category:'영화',title:'시연 작품',period:'2026'}],videos:[]};
  vm.runInNewContext(built,{module,document,AbortController,URL,fetch:async(url,options)=>{
    requests.push([url,options]);
    return {ok:true,json:async()=>url==='/api/member-portfolio'
      ?{document:profile,revision:1}:{document:profile,attachments:[]}};
  }});
  const schedule=document.querySelector('#schedule');
  const choice=module.exports.portfolioChoice(schedule);
  assert.equal(schedule.querySelector('section').hidden,true);
  await choice.load(async()=>'demo-token');
  assert.equal(requests[0][1].headers.Authorization,'Bearer demo-token');
  assert.equal(choice.included,false);
  schedule.querySelector('input').checked=true;
  assert.equal(choice.included,true);
  const drawer=document.querySelector('dialog');
  const detail=drawer.querySelector('main');
  module.exports.applicantPortfolio(detail,{id:applicationId,profile:{memberPortfolio:true}},drawer);
  assert.equal(detail.querySelector('summary').textContent,'제출한 회원 포트폴리오');
  assert.equal(requests.length,1);
  const panel=detail.querySelector('details');
  panel.open=true;
  panel.dispatchEvent(new window.Event('toggle'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(JSON.parse(requests[1][1].body).id,applicationId);
  assert.match(detail.textContent,/시연 작품/);
});
