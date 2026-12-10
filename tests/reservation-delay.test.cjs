const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {buildSync} = require('esbuild');
const {parseHTML} = require('linkedom');

const bundle = buildSync({
 entryPoints: ['src/reservations/guest.js'], bundle: true, write: false, format: 'iife'
}).outputFiles[0].text;
const tick = () => new Promise(resolve => setImmediate(resolve));
function timetable(booked = false) {
 return {
  project: {title:'오디션', is_open:true},
  guest: {name:'신청자', slot_id:booked ? 'morning' : null, revision:Number(booked)},
  slots: [{id:'morning', starts_at:'2030-01-01T01:00:00Z', ends_at:'2030-01-01T01:15:00Z', capacity:5, booked:Number(booked), enabled:true}]
 };
}
function openPage(t) {
 t.mock.timers.enable({apis:['setTimeout','Date'], now:10000});
 const {document, window} = parseHTML('<html><body><main id="reservation-guest"></main></body></html>');
 window.HTMLElement.prototype.showModal = function () { this.setAttribute('open',''); };
 window.HTMLElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new window.Event('close')); };
 window.HTMLElement.prototype.scrollIntoView = () => {};
 const calls = [];
 function fetch(url, options) {
  return new Promise(resolve => calls.push({
   action:JSON.parse(options.body).action,
   reply:(data, status = 200, headers = {}) => resolve({ok:status === 200, status, json:async () => data, headers:new Headers(headers)})
  }));
 }
 vm.runInNewContext(bundle, {document, window, navigator:{onLine:true}, location:{hash:'#personal'}, fetch, Date, Intl, AbortController, setTimeout, clearTimeout});
 return {document, calls};
}
const notice = doc => doc.querySelector('.reservation-delay')?.textContent || '';
test('waiting guests see the Seoul opening and refresh with the modal open despite a wrong device clock', async t => {
 const {document,calls}=openPage(t);
 const closed=timetable();
 closed.project={title:'오디션',is_open:false,opens_at:'2026-11-25T01:00:00Z'};
 calls[0].reply(closed,200,{Date:'Wed, 25 Nov 2026 00:58:00 GMT'});
 await tick();
 assert.match(document.querySelector('dialog[open]').textContent,/11월 25일\(수\) 오전 10시에 시간표 신청이 열립니다/);
 assert.equal(document.querySelector('.reservation-slot'),null);
 t.mock.timers.tick(119999);
 assert.equal(calls.length,1);
 t.mock.timers.tick(1002);
 assert.equal(calls.length,2);
 calls[1].reply(timetable());
 await tick();
 assert.equal(document.querySelector('dialog'),null);
 assert.equal(document.querySelector('.reservation-slot').disabled,false);
});
test('acknowledging does not reveal slots or re-open the notice on a routine refresh', async t => {
 const {document,calls}=openPage(t);
 const closed=timetable();
 closed.project={title:'오디션',is_open:false,opens_at:'2026-11-25T01:00:00Z'};
 calls[0].reply(closed,200,{Date:'Tue, 24 Nov 2026 23:00:00 GMT'});
 await tick();
 document.querySelector('dialog button').click();
 assert.equal(document.querySelector('.reservation-slot'),null);
 assert.match(document.body.textContent,/시간표 신청이 열립니다/);
 t.mock.timers.tick(601001);
 calls[1].reply(closed,200,{Date:'Tue, 24 Nov 2026 23:10:00 GMT'});
 await tick();
 assert.equal(document.querySelector('dialog'),null);
 assert.equal(document.querySelector('.reservation-slot'),null);
});
function confirmButton(doc) {
 doc.querySelector('.reservation-slot').click();
 return doc.querySelector('dialog .primary');
}

test('only a slow foreground timetable read shows the delay notice', async t => {
 const {document, calls} = openPage(t);
 t.mock.timers.tick(1499);
 assert.equal(notice(document), '');
 t.mock.timers.tick(1);
 assert.match(notice(document), /시간표.*동시 접속자/);
 calls[0].reply(timetable());
 await tick();
 assert.equal(notice(document), '');
 t.mock.timers.tick(31000);
 t.mock.timers.tick(1500);
 assert.equal(calls.length, 2);
 assert.equal(notice(document), '');
 document.querySelector('.reservation-footer').previousElementSibling.click();
 t.mock.timers.tick(1500);
 assert.match(notice(document), /시간표/);
 assert.equal(calls.length, 2);
 calls[1].reply(timetable());
 await tick();
 assert.equal(notice(document), '');
});

test('quick confirmations stay quiet and delayed confirmations announce once and clear on success', async t => {
 const {document, calls} = openPage(t);
 calls[0].reply(timetable());
 await tick();
 const button = confirmButton(document);
 button.click();
 const dialog = document.querySelector('dialog');
 t.mock.timers.tick(1499);
 assert.equal(notice(dialog), '');
 t.mock.timers.tick(1);
 assert.match(notice(dialog), /예약 요청.*동시 접속자/);
 assert.ok(button.disabled);
 button.onclick();
 assert.equal(calls.length, 2);
 calls[1].reply(timetable(true));
 await tick();
 assert.equal(document.querySelector('dialog'), null);
 assert.match(document.body.textContent, /예약이 완료되었습니다/);
 assert.ok(document.querySelector('.reservation-confirmed'));
});

test('a quick booking and a later successful reload never show a pending notice', async t => {
 const {document, calls} = openPage(t);
 calls[0].reply(timetable());
 await tick();
 confirmButton(document).click();
 calls[1].reply(timetable(true));
 await tick();
 t.mock.timers.tick(1600);
 assert.equal(notice(document), '');
 assert.ok(document.querySelector('.reservation-confirmed'));
 document.querySelector('.reservation-footer').previousElementSibling.click();
 calls[2].reply(timetable(true));
 await tick();
 assert.ok(document.querySelector('.reservation-confirmed'));
});

test('a server congestion response replaces the pending notice and only rereads the reservation', async t => {
 const {document, calls} = openPage(t);
 calls[0].reply(timetable());
 await tick();
 confirmButton(document).click();
 t.mock.timers.tick(1500);
 calls[1].reply({error:'예약 요청이 몰리고 있습니다. 잠시 후 다시 확인해주세요.'}, 503);
 await tick();
 assert.equal(notice(document), '');
 assert.match(document.querySelector('dialog').textContent, /예약 요청이 몰리고/);
 assert.deepEqual(calls.map(r => r.action), ['view','book','view']);
 calls[2].reply(timetable());
 await tick();
 assert.equal(document.querySelector('.reservation-confirmed'), null);
 assert.equal(document.querySelector('dialog button:last-child').disabled, false);
});

test('a returning guest sees the confirmed time first and opts in to schedule changes', async t => {
 const {document, calls} = openPage(t);
 const saved = timetable(true);
 saved.project.instructions = '현장 안내';
 calls[0].reply(saved);
 await tick();
 const receipt = document.querySelector('.reservation-confirmed');
 assert.equal(receipt.parentElement.firstElementChild, receipt);
 assert.equal(receipt.querySelector('h1').textContent, '오디션 예약 확정');
 assert.match(receipt.textContent, /1월 1일.*화.*10:00–10:15/);
 assert.doesNotMatch(document.body.textContent, /시간을 선택해주세요/);
 assert.equal(document.querySelector('.reservation-slot'), null);
 document.querySelector('button[aria-expanded="false"]').click();
 assert.ok(document.querySelector('.reservation-slot.own'));
 const cancel = [...document.querySelectorAll('button')].find(b => b.textContent === '현재 예약 취소');
 cancel.click();
 document.querySelector('dialog .primary').click();
 calls[1].reply(timetable());
 await tick();
 assert.equal(document.querySelector('.reservation-confirmed'), null);
 assert.ok(document.querySelector('.reservation-slot'));
});
