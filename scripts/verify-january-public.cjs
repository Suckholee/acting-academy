// Read-only checks for the deployed January registration flow. Never submit the form.
const assert = require('node:assert/strict');
const {parseHTML} = require('linkedom');
const {januaryEvent} = require('../src/events/schedule.cjs');
const base='https://www.kactstar.com';
async function read(path) {
  const response=await fetch(base+path,{signal:AbortSignal.timeout(15000),cache:'no-store'});
  assert.equal(response.status,200,'GET '+path);
  return response.text();
}
async function verify(){
  const path='/events/'+januaryEvent.id;
  const [page,counts,notices,home]=await Promise.all([
    read(path),read('/api/event-application?eventId='+januaryEvent.id),read('/notices'),read('/')
  ]);
  const {document}=parseHTML(page);
  assert.equal(document.querySelector('#event-form').dataset.eventId,januaryEvent.id);
  assert.equal(document.querySelectorAll('input[name="sessionId"]').length,2);
  assert.ok(notices.includes('href="'+path+'"'));
  const {document:front}=parseHTML(home);
  assert.ok(front.querySelector('.hero--act-audition .hero-actions'));
  const script=front.querySelector('script[src*="event-popup.js"]').getAttribute('src');
  const [js,css,popup]=await Promise.all([read(document.querySelector('script[src^="/january-lecture.js"]').getAttribute('src')),read(document.querySelector('link[href^="/january-lecture.css"]').getAttribute('href')),read(script)]);
  assert.ok(popup.includes(path) && css.includes('.session') && js.includes('/api/event-application'));
  assert.doesNotMatch(page+notices+js+popup,/잔여|[0-9]+석|remaining/);
  assert.equal(document.querySelector('#refresh'),null);
  assert.equal(document.querySelectorAll('input[name="sessionId"][type="checkbox"]').length,2);
  assert.ok(document.querySelector('#both-dates'));
  assert.ok(notices.includes('무료특강 신청하기'));
  const {sessions}=JSON.parse(counts);
  assert.deepEqual(sessions.map(row=>row.id),Object.keys(januaryEvent.sessions));
  for(const s of sessions){
    assert.deepEqual(Object.keys(s).sort(),['id','state']);
    assert.ok(['open','full','closed'].includes(s.state));
  }
  assert.ok(document.querySelector('#person').textContent.includes('안내 문자'));
  const {document:board}=parseHTML(notices);
  const top=board.querySelector('#january-lecture');
  assert.equal(top.querySelector('a').getAttribute('href'),path);
  assert.deepEqual(Array.from(top.querySelectorAll('time'),e=>e.getAttribute('datetime')),Object.values(januaryEvent.sessions).map(s=>s.startsAt));
  for(const item of Object.values(januaryEvent.sessions))assert.ok(top.textContent.includes(item.topic));
  assert.ok(!/phone|memo|contact|created_at/.test(counts));
  const [admin,pageCss,privateResponse]=await Promise.all([
    read('/admin/event-applications?eventId='+januaryEvent.id),
    read(board.querySelector('link[href^="/notices.css"]').getAttribute('href')),
    fetch(base+'/api/admin-event-applications?eventId='+januaryEvent.id,{signal:AbortSignal.timeout(15000),cache:'no-store'})
  ]);
  assert.equal(privateResponse.status,401);
  assert.match(privateResponse.headers.get('cache-control')||'',/no-store/);
  assert.ok(pageCss.includes('.jan-program'));
  const {document:adminDoc}=parseHTML(admin);
  for(const id of ['sms-tools','session-totals','export-sms','copy-sms','event-records'])assert.ok(adminDoc.getElementById(id));
  assert.ok(adminDoc.querySelector('#sms-tools').hasAttribute('hidden'));
  assert.equal(adminDoc.querySelectorAll('#event-records tr').length,0);
  const [bundle,controller,style]=await Promise.all([
    read(adminDoc.querySelector('script[src^="/event-roster.js"]').getAttribute('src')),
    read(adminDoc.querySelector('script[src^="/admin-event-applications.js"]').getAttribute('src')),
    read(adminDoc.querySelector('link[href^="/admin-event-applications.css"]').getAttribute('href'))
  ]);
  assert.ok(bundle.includes('KjtRoster')&&bundle.includes('inlineStr'));
  assert.ok(controller.includes('KjtRoster.recipients')&&controller.includes('clipboard.writeText'));
  assert.ok(controller.includes('잔여 '));
  assert.ok(style.includes('#sms-tools')&&style.includes('@media'));
  console.log('Verified live notice and registration, aggregate availability, admin assets and anonymous denial.');
}
verify().catch(error=>{console.error(error.message);process.exitCode=1});
