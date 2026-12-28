const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {unzipSync,strFromU8}=require('fflate');
const {parseHTML}=require('linkedom');
const {januaryEvent:event}=require('../src/events/schedule.cjs');
const {createHandler}=require('../api/event-application');
const {createHandler:admin}=require('../api/admin-event-applications');
const roster=require('../src/events/roster-tools.cjs');
const [mon,tue]=Object.keys(event.sessions);
const sessions=Object.entries(event.sessions).map(([id,s])=>({id,...s,capacity:50}));
const response=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},json(v){this.data=v;return this}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const sample=(sessionId,name,phone)=>({eventId:event.id,sessionId,name,phone,consent:true});
const a=sample(mon,'테스트 가','01000000000'),b=sample(tue,'테스트 가','01000000000'),c=sample(tue,'테스트 나','01000000001');

test('registration, authenticated session roster and contact exports use the same records',async t=>{
  const old=process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SESSION_SECRET='fixture-only';
  t.after(()=>{if(old===undefined)delete process.env.ADMIN_SESSION_SECRET;else process.env.ADMIN_SESSION_SECRET=old});
  const rows=[];
  const database={ready:()=>true,request:async(path,options)=>{
    const q=new URL(path,'https://example.test').searchParams;
    if(options?.method==='POST'){
      const row={...JSON.parse(options.body),created_at:'2026-12-28T10:00:00Z'};
      rows.push(row);return [{id:row.id}];
    }
    if(q.has('id'))return rows.filter(row=>q.get('id').includes(row.id));
    assert.equal(q.get('courses'),'cs.'+JSON.stringify([event.title]));
    assert.ok(q.get('select').split(',').includes('consent'));
    return rows;
  }};
  const apply=createHandler({store:database,limit:async()=>0,now:()=>Date.parse('2026-12-28T10:00:00Z')});
  for(const body of [a,b,c]){
    const r=response();
    await apply({method:'POST',headers:{host:'example.test'},body},r);
    assert.equal(r.code,201);
  }
  const req={method:'GET',headers:{},query:{eventId:event.id}},blocked=response(),r=response();
  await admin({database})(req,blocked);
  assert.equal(blocked.code,401);
  await admin({database,requireAdmin:async()=>true})(req,r);
  assert.equal(r.headers['Cache-Control'],'private, no-store');
  assert.equal(r.code,200);
  assert.deepEqual(r.data.records.map(row=>row.sessionId),[mon,tue,tue]);
  assert.ok(r.data.records.every(row=>row.consent&&!('memo' in row)));
  const {contacts}=roster.recipients(r.data.records,r.data.sessions);
  assert.deepEqual(contacts.map(row=>row.phone),[a.phone,c.phone]);
  assert.equal(contacts[0].session,sessions.map(s=>s.label).join(' / '));
});

test('exports only valid, consented contacts for this lecture and treats cell values as text',()=>{
  const {contacts,excluded}=roster.recipients([
    {...a,name:'=1+1<&>'},{...b,phone:'010-0000-0000'},
    {...c,consent:false},{...c,sessionId:'unknown'},{...c,phone:'invalid'}
  ],sessions);
  assert.equal(excluded,3);
  assert.equal(contacts.length,1);
  const data=unzipSync(roster.workbook(contacts));
  const xml=strFromU8(data['xl/worksheets/sheet1.xml']);
  assert.match(xml,/<c r="A2" t="inlineStr"><is><t[^>]*>01000000000<\/t>/);
  assert.ok(xml.includes('=1+1&lt;&amp;&gt;'));
  assert.doesNotMatch(xml,/<f>|01000000001|adminNote/);
});

test('visible date, search, clipboard, xlsx and login state stay in sync',async()=>{
  const {document,Event}=parseHTML(fs.readFileSync('published-source/admin/event-applications.html','utf8'));
  const q=s=>document.querySelector(s);
  const records=[a,b,c].map((r,i)=>({...r,id:String(i),session:event.sessions[r.sessionId].label,created_at:'2026-12-28T09:01:00Z'}));
  let copied='',file,expired=false;
  const context={document,Intl,Date,URLSearchParams,window:{location:{search:''}},
    navigator:{clipboard:{writeText:async text=>{copied=text}}},KjtRoster:roster,
    fetch:async()=>expired?{ok:false,status:401,json:async()=>({})}:{ok:true,json:async()=>({sessions,records,capacity:null})},
    Blob:class{constructor(parts){file=parts[0]}},URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout:()=>{}};
  vm.runInNewContext(fs.readFileSync('published-source/admin-event-applications.js','utf8'),context);
  await tick();
  assert.match(q('#sms-count').textContent,/현재 목록 3건 · 수신번호 2개/);
  q('#copy-sms').click();await tick();
  assert.equal(copied,a.phone+'\n'+c.phone);
  const day=id=>q('#session-totals [data-session="'+id+'"]');
  assert.match(day(mon).textContent,/잔여 49석/);
  day(tue).click();
  assert.equal(document.querySelectorAll('#event-records tr').length,2);
  q('#search').value='테스트 나';
  q('#search').dispatchEvent(new Event('input'));
  assert.match(q('#sms-count').textContent,/현재 목록 1건 · 수신번호 1개/);
  q('#copy-sms').click();await tick();assert.equal(copied,c.phone);
  q('#export-sms').click();
  const sheet=strFromU8(unzipSync(file)['xl/worksheets/sheet1.xml']);
  assert.ok(sheet.includes(c.phone)&&!sheet.includes(a.phone));
  q('#export').click();assert.ok(file.includes(c.name)&&!file.includes(a.name));
  day(mon).click();
  assert.equal(q('#export-sms').disabled,true);
  assert.equal(q('#copy-sms').disabled,true);
  expired=true;q('#refresh').click();await tick();
  assert.equal(q('#sms-tools').hidden,true);
  assert.equal(q('#event-records').children.length,0);
  assert.equal(q('#login').hidden,false);
});

test('notice links to the January application and shows its real times and topics',()=>{
  const {document}=parseHTML(fs.readFileSync('published-source/notices.html','utf8'));
  const notice=document.querySelector('#january-lecture');
  assert.equal(notice.querySelector('a').getAttribute('href'),'/events/'+event.id);
  assert.deepEqual(Array.from(notice.querySelectorAll('time'),e=>e.getAttribute('datetime')),sessions.map(s=>s.startsAt));
  for(const session of sessions)assert.ok(notice.textContent.includes(session.topic));
});
