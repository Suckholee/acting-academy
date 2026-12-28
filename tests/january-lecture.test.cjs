const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {parseHTML}=require('linkedom');
const {januaryEvent:event}=require('../src/events/schedule.cjs');
const {createHandler}=require('../api/event-application');
const {createHandler:admin}=require('../api/admin-event-applications');
const {seatIds}=require('../src/events/session-seats.cjs');
const [monday,tuesday]=Object.keys(event.sessions);
const response=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},json(v){this.data=v;return this}});
function fixture(){
  const rows=new Map();
  const store={ready:()=>true,async request(route,options){
    const params=new URL(route,'https://test.invalid').searchParams;
    if(!options) {
      const ids=params.get('id').slice(4,-1).split(',');
      assert.equal(ids.length,50);
      return ids.filter(id=>rows.has(id)).map(id=>rows.get(id));
    }
    assert.equal(options.method,'POST');
    assert.equal(params.get('on_conflict'),'id');
    assert.match(options.headers.Prefer,/resolution=ignore-duplicates/);
    const row=JSON.parse(options.body);
    if(rows.has(row.id)) return [];
    rows.set(row.id,row);
    return [{id:row.id}];
  }};
  let time=Date.parse('2026-12-28T12:00:00+09:00');
  const handle=createHandler({store,limit:async()=>0,now:()=>time});
  async function apply(sessionId,number,changes={}){
    const r=response();
    const data={eventId:event.id,sessionId,name:'시험 신청',phone:'010'+String(number).padStart(8,'0'),consent:true,...changes};
    await handle({method:'POST',headers:{origin:'https://test.invalid',host:'test.invalid'},body:data},r);
    return r.code;
  }
  async function availability(){
    const r=response();
    await handle({method:'GET',url:'/api/event-application?eventId='+event.id},r);
    assert.equal(r.code,200);
    assert.equal(r.headers['Cache-Control'],'no-store');
    assert.doesNotMatch(JSON.stringify(r.data),/phone|시험 신청|memo|contact/);
    return r.data.sessions;
  }
  return {rows,apply,availability,advance:at=>time=Date.parse(at)};
}
test('exactly 50 per day, including overlapping applications and the last seat',async t=>{
  const old=process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SESSION_SECRET='test-only-january';
  t.after(()=>{if(old===undefined) delete process.env.ADMIN_SESSION_SECRET;else process.env.ADMIN_SESSION_SECRET=old;});
  const f=fixture();
  assert.equal(new Set([...seatIds(event,monday),...seatIds(event,tuesday)]).size,100);
  assert.equal(await f.apply('2026-12-11',0),400);
  assert.equal(await f.apply(monday,0,{consent:false}),400);
  const flood=await Promise.all(Array.from({length:80},(_,i)=>f.apply(monday,i)));
  assert.equal(flood.filter(n=>n===201).length,50);
  assert.equal(flood.filter(n=>n===409).length,30);
  assert.deepEqual((await f.availability()).map(s=>s.remaining),[0,50]);
  const repeats=await Promise.all(Array.from({length:12},()=>f.apply(tuesday,0)));
  assert.equal(repeats.filter(n=>n===201).length,1);
  assert.equal(repeats.filter(n=>n===200).length,11);
  assert.equal(await f.apply(tuesday,0,{phone:'010-0000-0000'}),200);
  for(let i=1;i<49;i++) assert.equal(await f.apply(tuesday,i),201);
  const final=await Promise.all(Array.from({length:20},(_,i)=>f.apply(tuesday,i+100)));
  assert.equal(final.filter(n=>n===201).length,1);
  assert.equal(final.filter(n=>n===409).length,19);
  assert.equal(f.rows.size,100);
  f.rows.delete(seatIds(event,tuesday)[7]);
  assert.deepEqual((await f.availability()).map(s=>s.remaining),[0,1]);
  f.advance(event.sessions[monday].startsAt);
  assert.equal(await f.apply(monday,200),410);
  assert.equal(await f.apply(tuesday,200),201);
  f.advance(event.sessions[tuesday].startsAt);
  assert.deepEqual((await f.availability()).map(s=>s.state),['closed','closed']);
});
test('a stale admin view cannot delete a new occupant of a released seat',async()=>{
  const r=response();
  await admin({requireAdmin:async()=>true,database:{request:async route=>{
    assert.equal(new URL(route,'https://test.invalid').searchParams.get('created_at'),'eq.2026-12-28T08:00:00+00:00');
    return [];
  }}})({method:'DELETE',query:{eventId:event.id},body:{id:seatIds(event,monday)[0],createdAt:'2026-12-28T08:00:00+00:00'}},r);
  assert.equal(r.code,404);
});
test('both January dates and public entry points use the same schedule',()=>{
  const url='/events/'+event.id;
  const {document}=parseHTML(fs.readFileSync('published-source'+url+'.html','utf8'));
  assert.equal(document.querySelector('form').dataset.eventId,event.id);
  for(const [day,s] of Object.entries(event.sessions)){
    const item=document.querySelector('input[value="'+day+'"]').closest('label');
    assert.equal(item.querySelector('time').getAttribute('datetime'),s.startsAt);
    assert.ok(item.textContent.includes(s.topic));
  }
  assert.ok(fs.readFileSync('published-source/notices.html','utf8').includes('href="'+url+'"'));
  const popup=fs.readFileSync('published-source/event-popup.js','utf8');
  assert.ok(popup.includes('href="'+url+'"'));
  assert.ok(popup.includes("link.href = '"+url+"'"));
});
