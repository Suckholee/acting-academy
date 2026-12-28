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
  const [js,css,popup]=await Promise.all([read('/january-lecture.js'),read('/january-lecture.css'),read(script)]);
  assert.ok(popup.includes(path) && css.includes('.session') && js.includes('/api/event-application'));
  const {sessions}=JSON.parse(counts);
  assert.deepEqual(sessions.map(row=>row.id),Object.keys(januaryEvent.sessions));
  for(const s of sessions){
    assert.equal(s.capacity,50);
    assert.ok(Number.isInteger(s.remaining)&&s.remaining>=0&&s.remaining<=50);
    assert.equal(s.remaining>0,s.state==='open');
  }
  console.log('Registration page, home, notices, both sessions and live availability verified');
}
verify().catch(error=>{console.error(error.message);process.exitCode=1});
