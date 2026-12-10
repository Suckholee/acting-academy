const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {createHandler,demoRepository}=require('../api/member-portfolio');
const {emptyPortfolio}=require('../src/members/portfolio-model.cjs');

const first='00000000-0000-4000-8000-000000000001';
const second='00000000-0000-4000-8000-000000000002';
const member=user_id=>({user_id,name:'테스트 배우',status:'active',consented_at:'2026-11-13',verified:true});

async function call(handler,method='GET',suffix='',body){
  const headers={};
  const res={code:200,headers,setHeader(key,value){headers[key]=value;},status(code){this.code=code;return this;},
    json(data){this.data=data;},end(data){this.data=data;}};
  await handler({method,url:'/api/member-portfolio'+suffix,headers:{host:'localhost'},body},res);
  return res;
}

test('portfolio data and attachments belong to the authenticated member and stale saves fail',async()=>{
  const repo=demoRepository();
  const one=createHandler({repo,identify:async()=>member(first)});
  const two=createHandler({repo,identify:async()=>member(second)});
  const anonymous=createHandler({repo,identify:async()=>null});
  const document={...emptyPortfolio('배우 테스트'),bio:'배우 소개'};
  assert.equal((await call(anonymous)).code,401);
  assert.equal((await call(one,'PUT','',{document,revision:0,user_id:second})).data.revision,1);
  assert.equal((await call(one,'PUT','',{document,revision:0})).code,409);
  assert.deepEqual((await call(one)).data.document,document);
  assert.equal((await call(two)).data.revision,0);

  const photo=Buffer.from('89504e470d0a1a0a','hex');
  const upload={name:'photo.png',mime:'image/png',data:photo.toString('base64'),user_id:second};
  assert.equal((await call(one,'POST','?slot=1',upload)).data.file.name,'photo.png');
  assert.equal((await call(one,'POST','?slot=1',upload)).code,409);
  assert.equal((await call(one,'POST','?slot=2',{...upload,data:'PGh0bWw+'})).code,400);
  assert.equal((await call(two,'GET','?slot=1')).code,404);
  assert.deepEqual((await call(one,'GET','?slot=1')).data,photo);

  const pdf=Buffer.from('%PDF-1.7\n');
  assert.equal((await call(one,'POST','?slot=0',{name:'profile.pdf',mime:'application/pdf',data:pdf.toString('base64')})).code,200);
  const download=await call(one,'GET','?slot=0');
  assert.equal(download.headers['Content-Disposition'],'attachment');
  assert.deepEqual(download.data,pdf);
  await call(two,'DELETE','?slot=1');
  assert.equal((await call(one,'GET','?slot=1')).code,200);
  await call(one,'DELETE','?slot=1');
  assert.equal((await call(one,'GET','?slot=1')).code,404);
});

test('portfolio migration blocks direct member reads and removes attachments when the member is deleted',async()=>{
  const db=new PGlite();
  try{
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
    for(const name of ['20261012_members','20261113_member_portfolio']){
      await db.exec(fs.readFileSync('supabase/migrations/'+name+'.sql','utf8'));
    }
    await db.query('insert into auth.users values ($1)',[first]);
    await db.query("insert into public.academy_members(user_id,email) values($1,'test@example.test')",[first]);
    await db.exec('set role service_role');
    await db.query("insert into public.academy_member_portfolios(user_id,document) values($1,'{}')",[first]);
    await db.query("insert into public.academy_member_portfolio_files(user_id,slot,name,mime,content) values($1,1,'photo.png','image/png',$2)",[first,new Uint8Array([1])]);
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await assert.rejects(db.query('select * from public.academy_member_portfolios'),/permission denied/);
      await assert.rejects(db.query('select * from public.academy_member_portfolio_files'),/permission denied/);
    }
    await db.exec('reset role');
    await db.query('delete from auth.users where id=$1',[first]);
    assert.equal((await db.query('select * from public.academy_member_portfolio_files')).rows.length,0);
  }finally{await db.close();}
});
