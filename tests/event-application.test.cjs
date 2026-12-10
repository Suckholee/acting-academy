const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHandler,EVENT,TAG}=require('../api/event-application');
const {createHandler:adminHandler}=require('../api/admin-event-applications');
const {createHandler:generalHandler}=require('../api/admin-inquiries');
const body={name:'특강 신청자',phone:'010-1234-5678',consent:true,gender:'응답 안 함',ageGroup:'30대',interests:['취미·자기표현'],experience:'처음이에요',question:'연기 입문 방법'};
const response=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(data){this.data=data;return this;}});
const req=data=>({method:'POST',headers:{origin:'https://example.com',host:'example.com'},body:data});
async function run(store,data=body,options={}){const secret=process.env.ADMIN_SESSION_SECRET;process.env.ADMIN_SESSION_SECRET='test-only';try{const res=response();await createHandler({store,limit:async()=>0,now:()=>Date.parse('2026-10-22T00:00:00Z'),...options})(req(data),res);return res;}finally{if(secret===undefined)delete process.env.ADMIN_SESSION_SECRET;else process.env.ADMIN_SESSION_SECRET=secret;}}
test('event applications save fixed event identity and never accept injected fields',async()=>{let saved;const r=await run({ready:()=>true,request:async(route,options)=>{if(!options){assert(route.includes('phone=eq.01012345678'));return [];}saved=JSON.parse(options.body);return [{id:saved.id}];}},{...body,courses:['fake'],status:'확정',memo:'injection'});assert.equal(r.code,201);assert.deepEqual(saved.courses,[EVENT]);assert.deepEqual(saved.purposes,[TAG]);assert.equal(saved.status,'신규');assert.equal(saved.phone,'01012345678');assert(!saved.memo.includes('injection'));assert.equal(JSON.parse(saved.memo).question,'연기 입문 방법');assert(!r.data.id);});
test('duplicate event phone does not insert again or expose private records',async()=>{const r=await run({ready:()=>true,request:async(route,options)=>{assert.equal(options,undefined);return [{id:'private-id'}];}});assert.equal(r.code,200);assert(!r.data.id);});
test('invalid name, phone, consent, spam and malformed payload never write',async()=>{for(const data of [null,{...body,name:'a'},{...body,phone:'123'},{...body,consent:false},{...body,website:'spam'},{...body,ageGroup:'bad'},{...body,gender:'bad'},{...body,interests:[]},{...body,interests:['bad']},{...body,question:'a'.repeat(501)},'{broken']){const r=await run({ready:()=>true,request:()=>assert.fail()},data);assert.equal(r.code,400);}});
test('closed event and rate limit reject before writing',async()=>{const store={ready:()=>true,request:()=>assert.fail()};assert.equal((await run(store,body,{now:()=>Date.parse('2026-11-07T05:00:00Z')})).code,410);const limited=await run(store,body,{limit:async()=>60});assert.equal(limited.code,429);assert.equal(limited.headers['Retry-After'],'60');});
test('cross-origin requests and unavailable storage cannot report success',async()=>{const r=response();await createHandler()({...req(body),headers:{origin:'https://evil.test',host:'example.com'}},r);assert.equal(r.code,403);assert.equal((await run({ready:()=>false})).code,503);assert.equal((await run({ready:()=>true,request:async()=>{throw Error('offline');}})).code,503);});
test('event roster is private and its query isolates the event in reception order',async()=>{const denied=response();await adminHandler({requireAdmin:async(req,res)=>{res.status(401).json({error:'login'});return false;},database:{request:()=>assert.fail()}})({method:'GET'},denied);assert.equal(denied.code,401);const r=response();await adminHandler({requireAdmin:async()=>true,database:{request:async(route)=>{assert(decodeURIComponent(route).includes('purposes=cs.["'+TAG+'"]'));assert(decodeURIComponent(route).includes('courses=cs.["'+EVENT+'"]'));assert(route.includes('created_at.asc,id.asc'));return [];}}})({method:'GET'},r);assert.equal(r.code,200);assert.deepEqual(r.data.records,[]);assert.equal(r.headers['Cache-Control'],'private, no-store');});
test('general consultation list excludes free lecture applications at database level',async()=>{const r=response();await generalHandler({requireAdmin:async()=>true,database:{request:async(route)=>{if(route.includes('academy_inquiries?'))assert(decodeURIComponent(route).includes('purposes=not.cs.["'+TAG+'"]'));return [];}}})({method:'GET'},r);assert.equal(r.code,200);});
test('admin event roster returns survey answers without internal memo and handles older records',async()=>{const r=response();await adminHandler({requireAdmin:async()=>true,database:{request:async()=>[{id:'new',memo:JSON.stringify({eventId:'kim-jung-tae-20261107',gender:'응답 안 함',ageGroup:'30대',interests:['배우 준비'],experience:'처음이에요',question:'입문 방법'})},{id:'old',memo:'이전 신청'}]}})({method:'GET'},r);assert.equal(r.data.records[0].survey.question,'입문 방법');assert.equal(r.data.records[0].survey.ageGroup,'30대');assert(!('memo' in r.data.records[0]));assert.deepEqual(r.data.records[1].survey,{});});
test('event contact links remain separate from general consultation form',()=>{const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{unifyConsultationLinks}=require('../scripts/unify-consultation-links.cjs');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'event-links-'));try{fs.mkdirSync(path.join(dir,'events'));fs.writeFileSync(path.join(dir,'events','lecture.html'),'<a href="tel:0226664528">문의</a>');fs.writeFileSync(path.join(dir,'index.html'),'<a href="tel:0226664528">상담</a>');unifyConsultationLinks(dir);assert(fs.readFileSync(path.join(dir,'events','lecture.html'),'utf8').includes('tel:0226664528'));assert(fs.readFileSync(path.join(dir,'index.html'),'utf8').includes('/apply'));}finally{fs.rmSync(dir,{recursive:true,force:true});}});

test('December registration validates the session and closes each at its posted start', async () => {
  const {decemberEvent} = require('../src/events/schedule.cjs');
  const store = {ready: () => true, request: () => assert.fail('invalid session must not reach storage')};
  const selected = {...body, eventId: decemberEvent.id};
  const afterFriday = {now: () => Date.parse('2026-12-11T19:00:00+09:00')};
  assert.equal((await run(store, selected, afterFriday)).code, 400);
  assert.equal((await run(store, {...selected, sessionId: '__proto__'}, afterFriday)).code, 400);
  assert.equal((await run(store, {...selected, sessionId: '2026-12-11'}, afterFriday)).code, 410);
  assert.equal((await run({ready: () => false}, {...selected, sessionId: '2026-12-12'}, afterFriday)).code, 410);
});

test('December closure rejects both sessions before storage or rate limiting', async () => {
  for (const sessionId of ['2026-12-11', '2026-12-12']) {
    const r = await run({ready: () => assert.fail('closed registration must not use storage')},
      {...body, eventId: 'kim-jung-tae-20261211', sessionId},
      {now: () => Date.parse('2026-12-10T00:00:00+09:00'), limit: () => assert.fail('no quota consumed')});
    assert.equal(r.code, 410);
    assert.match(r.data.error, /마감/);
  }
});

test('December registrations are idempotent per session and the roster identifies the chosen session', async () => {
  const {decemberEvent} = require('../src/events/schedule.cjs');
  const writes = [];
  const store = {
    ready: () => true,
    request: async (route, options) => {
      if (!options) return [];
      assert.match(route, /on_conflict=id$/);
      assert.match(options.headers.Prefer, /resolution=ignore-duplicates/);
      const record = JSON.parse(options.body);
      const duplicate = writes.some(row => row.id === record.id);
      writes.push(record);
      return duplicate ? [] : [record];
    }
  };
  for (const [sessionId, code] of [['2026-12-11', 201], ['2026-12-11', 200], ['2026-12-12', 201]]) {
    const reply = await run(store, {...body, eventId: decemberEvent.id, sessionId});
    assert.equal(reply.code, code);
    assert.equal(reply.data.id, undefined);
  }
  assert.equal(writes[0].id, writes[1].id);
  assert.notEqual(writes[0].id, writes[2].id);
  assert.deepEqual(writes[2].courses, [decemberEvent.title]);

  const roster = response();
  await adminHandler({requireAdmin: async () => true, database: {request: async route => {
    assert.equal(new URL(route, 'https://test').searchParams.get('courses'), 'cs.' + JSON.stringify([decemberEvent.title]));
    return [writes[0], writes[2]];
  }}})({method: 'GET', query: {eventId: decemberEvent.id}}, roster);
  assert.equal(roster.data.capacity, null);
  assert.deepEqual(roster.data.records.map(row => row.session), ['12월 11일(금) 오후 7시', '12월 12일(토) 오후 2시']);
});

test('December saves only the selected session even when a cached form sends survey answers', async () => {
  const {decemberEvent} = require('../src/events/schedule.cjs');
  const minimal = {
    eventId: decemberEvent.id, sessionId: '2026-12-12',
    name: body.name, phone: body.phone, consent: true
  };
  const saved = [];
  const store = {ready: () => true, request: async (_, options) => {
    if (!options) return [];
    const record = JSON.parse(options.body);
    saved.push(record);
    return [{id: record.id}];
  }};
  for (const request of [minimal, {...body, ...minimal}]) {
    assert.equal((await run(store, request)).code, 201);
  }
  assert.equal((await run(store, {...minimal, consent: false})).code, 400);
  assert.equal(saved.length, 2);
  for (const row of saved) {
    assert.deepEqual(JSON.parse(row.memo), {eventId: decemberEvent.id, sessionId: '2026-12-12'});
    assert.equal(row.consent, true);
  }
});
