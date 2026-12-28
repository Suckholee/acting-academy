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
    for(const session of r.data.sessions) assert.deepEqual(Object.keys(session).sort(),['id','state']);
    return r.data.sessions;
  }
  function remaining(){
    return [monday,tuesday].map(day=>seatIds(event,day).filter(id=>!rows.has(id)).length);
  }
  return {rows,apply,availability,remaining,handle,advance:at=>time=Date.parse(at)};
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
  assert.deepEqual(f.remaining(),[0,50]);
  assert.deepEqual((await f.availability()).map(s=>s.state),['full','open']);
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
  assert.deepEqual(f.remaining(),[0,1]);
  assert.deepEqual((await f.availability()).map(s=>s.state),['full','open']);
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

test('both dates share a submission but preserve individual seats, capacity and retries',async t=>{
  const old=process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SESSION_SECRET='test-only-january';
  t.after(()=>{if(old===undefined) delete process.env.ADMIN_SESSION_SECRET;else process.env.ADMIN_SESSION_SECRET=old;});
  const f=fixture(),both=[monday,tuesday];
  async function send(ids,number=80,opts={}){
    const r=response();
    const body={eventId:event.id,sessionIds:ids,name:'테스트',phone:'010'+String(number).padStart(8,'0'),consent:true,...opts};
    await f.handle({method:'POST',headers:{host:'test.invalid'},body},r);
    return r;
  }
  for(const ids of [null,[],[monday,monday],[monday,'invalid'],[tuesday,monday,monday],monday])assert.equal((await send(ids)).code,400);
  assert.equal((await send(both,0,{sessionId:tuesday})).code,400);
  assert.equal((await send(both,0,{consent:false})).code,400);
  assert.equal(f.rows.size,0);
  const attempts=await Promise.all(Array.from({length:10},()=>send(both)));
  assert.equal(f.rows.size,2);
  assert.equal(attempts.flatMap(r=>r.data.results).filter(r=>r.state==='booked').length,2);
  assert.deepEqual(f.remaining(),[49,49]);
  assert.deepEqual((await f.availability()).map(s=>s.state),['open','open']);
  assert.deepEqual((await send(both)).data.results.map(r=>r.state),['duplicate','duplicate']);
  assert.deepEqual((await send([monday],81)).data.results,[{id:monday,state:'booked'}]);
  assert.deepEqual((await send(both,81)).data.results.map(r=>r.state),['duplicate','booked']);
  for(let n=0;n<48;n++)assert.equal(await f.apply(monday,n),201);
  assert.deepEqual((await send(both,82)).data.results.map(r=>r.state),['full','booked']);
  f.advance(event.sessions[monday].startsAt);
  assert.deepEqual((await send(both,83)).data.results.map(r=>r.state),['closed','booked']);
  assert.deepEqual(f.remaining(),[0,46]);
  assert.deepEqual((await f.availability()).map(s=>s.state),['closed','open']);
});

test('choosing both checkboxes sends one request and shows a separate result for each day',async()=>{
  const {document,Event}=parseHTML(fs.readFileSync('published-source/events/'+event.id+'.html','utf8'));
  const q=s=>document.querySelector(s),form=q('#event-form'),requests=[];
  const inputs=Array.from(form.querySelectorAll('input[name=sessionId]'));
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  assert.equal(inputs.length,2);
  assert.ok(inputs.every(x=>x.type==='checkbox'&&!x.hasAttribute('required')));
  form.reset=()=>{};q('#event-success').focus=()=>{};
  Object.defineProperty(form,'elements',{value:{namedItem:name=>q('input[name="'+name+'"]')}});
  const fetch=async (path,options)=>{
    if(options.method==='POST'){
      requests.push(JSON.parse(options.body));
      return {ok:true,status:201,json:async()=>({results:[{id:monday,state:'booked'},{id:tuesday,state:'full'}]})};
    }
    return {ok:true,json:async()=>({sessions:[monday,tuesday].map(id=>({id,state:'open'}))})};
  };
  require('node:vm').runInNewContext(fs.readFileSync('published-source/january-lecture.js','utf8'),{document,fetch,window:{addEventListener(){}},setInterval(){}});
  await tick();
  assert.doesNotMatch(form.textContent,/잔여|[0-9]+석|50명/);
  assert.ok(!q('#refresh'));
  assert.ok(q('#retry-status').hidden);
  assert.ok(inputs.every(input=>input.closest('label').querySelector('.session-status').hidden));
  assert.equal(q('button[type=submit]').disabled,true);
  q('#both-dates').click();
  assert.ok(inputs.every(input=>input.checked));
  assert.match(q('button[type=submit]').textContent,/모두 신청/);
  q('input[name=name]').value='테스트';q('input[name=phone]').value='01000000000';q('input[name=consent]').checked=true;
  form.dispatchEvent(new Event('submit',{cancelable:true}));
  form.dispatchEvent(new Event('submit',{cancelable:true}));
  await tick();
  assert.equal(requests.length,1);assert.deepEqual(requests[0].sessionIds,[monday,tuesday]);
  assert.match(q('#receipt-title').textContent,/한 회차만/);
  assert.match(q('#receipt-session').textContent,/11일.*신청 완료.*12일.*정원 마감/);
});

test('public form only marks unavailable dates and recovers from a failed status check',async()=>{
  const {document}=parseHTML(fs.readFileSync('published-source/events/'+event.id+'.html','utf8'));
  const q=s=>document.querySelector(s);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  let fn,states=null;
  const fetch=async()=>states?{ok:true,json:async()=>({sessions:[monday,tuesday].map((id,i)=>({id,state:states[i]}))})}:{ok:false};
  require('node:vm').runInNewContext(fs.readFileSync('published-source/january-lecture.js','utf8'),{document,fetch,window:{addEventListener(){}},setInterval(callback){fn=callback}});
  await tick();
  assert.equal(q('#retry-status').hidden,false);
  assert.ok(q('button[type=submit]').disabled);
  states=['full','open'];
  q('#retry-status').click();await tick();
  assert.ok(q('#retry-status').hidden);
  const [first,second]=document.querySelectorAll('input[name=sessionId]');
  const label=input=>input.closest('label').querySelector('.session-status');
  assert.ok(first.disabled);assert.equal(label(first).textContent,'정원 마감');
  assert.ok(!second.disabled&&label(second).hidden);
  assert.ok(q('#both-dates').hidden);
  states=['open','open'];fn();await tick();
  assert.ok(!first.disabled&&label(first).hidden&&!q('#both-dates').hidden);
  states=['closed','closed'];fn();await tick();
  assert.ok(first.disabled&&second.disabled&&q('button[type=submit]').disabled);
  assert.equal(label(second).textContent,'접수 종료');
  assert.doesNotMatch(document.body.textContent,/잔여|[0-9]+석/);
  assert.doesNotMatch(fs.readFileSync('published-source/notices.html','utf8'),/잔여석/);
});
