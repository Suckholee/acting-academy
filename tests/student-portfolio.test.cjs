const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite'),{validPortfolio,publicPortfolio}=require('../src/portfolio/model.cjs');
const api=require('../api/portfolio'),page=require('../api/portfolio-page'),auth=require('../api/_admin');
const {portfolioRepository}=require('../scripts/demo-scope.cjs');
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',w='00000000-0000-4000-8000-000000000003';
function data(){return {profiles:[a,b].map((id,i)=>({id,name:i?'비공개 수강생':'공개 수강생',bio:'소개',photo:'/photo.jpg',visible:!i,consent:!i})),works:[{id:w,title:'공동 작품',description:'현장 실습',date:'2026-10-30',course:'카메라 연기',type:'group',video:'https://youtu.be/abcdefghijk',poster:'/poster.jpg',photos:['/photo.jpg'],participants:[a,b].map(profileId=>({profileId,role:'배우',notes:'장면 연습'})),visible:true,consent:true}]};}
async function call(handler,body,method='GET',url='/api/portfolio'){const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(data){this.data=data;return this;},end(text){this.text=text;return this;}};await handler({method,url,body,headers:{host:'localhost'}},res);return res;}
test('portfolio validates relationships, consent, media and private participant projection',()=>{
 const value=data();assert.ok(validPortfolio(value));const publicData=publicPortfolio(value);assert.equal(publicData.profiles.length,1);assert.equal(publicData.works[0].participants.length,1);assert.ok(!JSON.stringify(publicData).includes(b));assert.ok(!JSON.stringify(publicData).includes('비공개 수강생'));
 for(const mutate of [d=>d.profiles[0].consent=false,d=>d.works[0].video='javascript:alert(1)',d=>d.works[0].participants[0].profileId=w,d=>d.works[0].participants.push(d.works[0].participants[0]),d=>d.works[0].type='individual',d=>d.works[0].date='2026-02-30',d=>d.works[0].poster='//evil.test',d=>d.profiles.push(d.profiles[0])]){const next=structuredClone(value);mutate(next);assert.equal(validPortfolio(next),false);}
});
test('only admin can save; public detail rejects hidden items and escapes page content',async()=>{
 const repo=portfolioRepository(),handler=api.createHandler({repo}),detail=page.createHandler({repo}),before=auth.requireAdmin;
 assert.equal((await call(handler,{portfolio:data(),revision:0},'PUT')).code,401);assert.equal((await call(handler,null,'GET','/api/portfolio?admin=1')).code,401);
 try{auth.requireAdmin=async()=>true;assert.equal((await call(handler,{portfolio:data(),revision:0},'PUT')).data.revision,1);assert.equal((await call(handler,{portfolio:data(),revision:0},'PUT')).code,409);
 const publicData=await call(handler);assert.equal(publicData.data.revision,undefined);assert.equal(publicData.data.portfolio.profiles.length,1);
 assert.equal((await call(handler,null,'GET','/api/portfolio?type=profile&id='+b)).code,404);
 assert.equal((await call(detail,null,'GET','/student-profiles/'+b)).code,404);const next=data();next.profiles[0].name='<script>alert(1)</script>';await call(handler,{portfolio:next,revision:1},'PUT');const visible=await call(detail,null,'GET','/student-profiles/'+a);assert.equal(visible.code,200);assert.ok(visible.text.includes('&lt;script&gt;'));assert.ok(!visible.text.includes('<script>alert(1)'));
 }finally{auth.requireAdmin=before;}
});
test('portfolio SQL preserves version history, rejects stale saves and denies browser roles',async()=>{
 const db=new PGlite();try{await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');await db.exec(fs.readFileSync('supabase/migrations/20261030_student_portfolio.sql','utf8'));
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.exec('select * from public.academy_portfolio'));await assert.rejects(db.query('select public.save_student_portfolio($1::jsonb,$2)',[JSON.stringify(data()),0]));await db.exec('reset role');}
 await db.exec('set role service_role');const save=async revision=>(await db.query('select public.save_student_portfolio($1::jsonb,$2) as revision',[JSON.stringify(data()),revision])).rows[0].revision;assert.equal(await save(0),1);assert.equal(await save(0),null);assert.equal(await save(1),2);assert.equal((await db.query('select * from public.academy_portfolio_history')).rows.length,3);
 }finally{await db.close();}
});

test('private member inquiry pages are excluded from visitor measurement',()=>{const {isPublicVisit}=require('../src/analytics/policy.cjs');assert.equal(isPublicVisit('https://www.kactstar.com/inquiries?id=private'),false);});
