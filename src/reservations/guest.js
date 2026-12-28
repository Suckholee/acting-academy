import {el,button,request,day,time,when,dialog,status} from './shared.js';
const root=document.querySelector('#reservation-guest'),token=location.hash.slice(1),API='/api/audition-reservations';
let data=null,busy=false,selected=null,loadVersion=0,loading=false,stale=false,pollTimer=null,failures=0,lastLoad=0;
const brand=el('div','KIM JUNG TAE · ACTING ACADEMY',{class:'reservation-brand'}),feedback=status(root),body=el('div');root.prepend(brand);root.append(body);
const delayNoticeMs = 1500;
const receiptDate = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric', weekday:'short'});
let managingBooking = false;
let clearViewNotice = null;
let openingWait = null, openingDialog = null, announcedOpening = null;
function updateOpening(project, serverNow) {
 const remaining = Date.parse(project.opens_at) - serverNow;
 openingWait = !project.is_open && remaining > 0
  ? {at:project.opens_at, deadline:Date.now() + remaining}
  : null;
 if (!openingWait && openingDialog) openingDialog.close();
}
function showOpening() {
 const date = new Date(openingWait.at);
 const format = options => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', ...options}).format(date);
 const dateText = format({month:'long', day:'numeric'}) + '(' + format({weekday:'short'}) + ')';
 const clock = format({hour:'numeric', ...(date.getUTCMinutes() ? {minute:'2-digit'} : {}), hour12:true});
 const message = dateText + ' ' + clock + '에 시간표 신청이 열립니다.';
 const detail = '한국 시간 기준입니다. 이 화면을 열어 두면 신청 시간에 시간표가 자동으로 표시됩니다.';
 body.replaceChildren(el('h1',data.project.title), el('h2',message), el('p',detail));
 const booked = data.slots.find(slot => slot.id === data.guest.slot_id);
 if (booked) {
  body.prepend(bookingReceipt(data.project, data.guest, booked));
  return;
 }
 if (announcedOpening === openingWait.at) return;
 openingDialog?.close();
 announcedOpening = openingWait.at;
 const d = dialog('시간표 신청 안내');
 openingDialog = d;
 d.addEventListener('close', () => { if (openingDialog === d) openingDialog = null; });
 d.append(el('p',message),el('p',detail));
 button(d,'확인',()=>d.close(),{class:'primary'});
}
function canRefresh() {
 const modal = document.querySelector('dialog[open]');
 return !busy && (!modal || modal === openingDialog);
}
function startDelayNotice(anchor, progress) {
 const notice = el('p', null, {role:'status', class:'reservation-delay'});
 anchor.after(notice);
 const timer = setTimeout(() => {
  if (navigator.onLine === false) return;
  notice.textContent = progress + ' 동시 접속자가 많으면 처리가 지연될 수 있습니다. 이 화면에서 잠시만 기다려 주세요.';
 }, delayNoticeMs);
 return () => {
  clearTimeout(timer);
  notice.remove();
 };
}
function finishViewNotice() {
 clearViewNotice?.();
 clearViewNotice = null;
}
function scheduleRefresh(delay,quiet=true){clearTimeout(pollTimer);if(!document.hidden&&navigator.onLine!==false)pollTimer=setTimeout(()=>{if(canRefresh())load(quiet);else scheduleRefresh(20000+Math.random()*10000);},delay);}
async function load(quiet=false){
 if(navigator.onLine===false){stale=true;feedback.textContent='인터넷 연결을 확인해주세요. 다시 연결되면 예약 현황을 확인합니다.';if(data)render();return;}
 if(loading){if(!quiet && !clearViewNotice) clearViewNotice=startDelayNotice(feedback,'시간표를 불러오고 있습니다.');return;}
 const gap=Date.now()-lastLoad;if(gap<1500){scheduleRefresh(1500-gap,quiet);return;}
 loading=true;lastLoad=Date.now();clearTimeout(pollTimer);const version=++loadVersion;let delay=20000+Math.random()*10000;
 if(!quiet || !data) clearViewNotice=startDelayNotice(feedback,'시간표를 불러오고 있습니다.');
 try{
  let serverNow;
  const next=await request(API,{action:'view',token},response=>{serverNow=Date.parse(response.headers.get('Date'));});
  if(version!==loadVersion)return;
  data=next;stale=false;failures=0;
  updateOpening(data.project,Number.isFinite(serverNow)?serverNow:Date.now());
  if(openingWait) delay=Math.min(600000,Math.max(0,openingWait.deadline-Date.now()))+Math.random()*1000;
  render();
  if(!quiet||feedback.dataset.connection){feedback.textContent='';delete feedback.dataset.connection;}
 }
 catch(e){if(version!==loadVersion)return;stale=true;failures++;delay=Math.max(e.retryAfter*1000||0,Math.min(120000,20000*2**Math.min(failures,3)))+Math.random()*5000;feedback.dataset.connection='true';feedback.textContent=e.message;
  if(data){render();}else{body.replaceChildren(el('h1','예약 현황을 확인하지 못했습니다.'),el('p','문자로 받은 본인 전용 링크와 인터넷 연결을 확인해주세요.'));button(body,'다시 확인하기',()=>load());}
 }finally{if(version===loadVersion){finishViewNotice();loading=false;scheduleRefresh(delay);}}
}
function bookingReceipt(project, guest, slot) {
 const heading = stale ? '마지막으로 확인한 예약' : '오디션 예약 확정';
 const card = el('section', null, {class:'reservation-confirmed', 'aria-labelledby':'my-booking-title'});
 card.append(
  el('h1', heading, {id:'my-booking-title'}),
  el('h2', receiptDate.format(new Date(slot.starts_at)) + ' ' + time(slot.starts_at) + '–' + time(slot.ends_at)),
  el('p', guest.name + '님 · ' + project.title)
 );
 if (project.location) card.append(el('p', '장소 · ' + project.location));
 card.append(el('p', stale ? '연결이 복구되면 최신 예약을 확인합니다.' : '예약된 시간에 맞춰 참석해 주세요. 이 링크를 다시 열면 언제든 예약 시간을 확인할 수 있습니다.'));
 return card;
}

function render() {
 if (openingWait) { showOpening(); return; }
 const {project, guest} = data;
 const slots = data.slots.filter(s => s.enabled || s.booked || s.id === guest.slot_id);
 const booked = slots.find(s => s.id === guest.slot_id);
 const canManage = booked && project.is_open && !booked.past && !stale;
 body.replaceChildren();
 if (booked) {
  body.append(bookingReceipt(project, guest, booked));
  if (guest.phone) body.append(el('p', '신청자 연락처 · ' + guest.phone, {class:'muted'}));
 } else {
  managingBooking = false;
  body.append(el('h1', project.title), el('p', guest.name + (guest.phone ? ' · ' + guest.phone : '') + ' 님, 오디션 시간을 선택해주세요.'));
  if (project.location) body.append(el('p', '장소 · ' + project.location, {class:'reservation-location'}));
 }
 if (/악인의\s*방식/.test(project.title) && !project.is_open)
  body.append(el('a', '1차 오디션 합격자 명단 보기 ↗', {href:'/notices#first-round',class:'reservation-notice'}));
 if (project.instructions) body.append(el('p', project.instructions, {class:'reservation-instructions'}));
 if (!booked && project.opens_at) body.append(el('p', '예약 시작 · ' + day(project.opens_at) + ' ' + time(project.opens_at) + ' (한국 시간)', {class:'reservation-notice'}));
 if (project.closes_at) body.append(el('p', '예약 종료 · ' + day(project.closes_at) + ' ' + time(project.closes_at) + ' (한국 시간)', {class:'muted'}));
 if (!project.is_open) body.append(el('p', '지금은 예약·변경 접수가 닫혀 있습니다.', {class:'reservation-notice'}));
 if (canManage) {
  button(body, managingBooking ? '예약 관리 닫기' : '예약 변경·취소', () => {
   managingBooking = !managingBooking;
   if (managingBooking) selected = day(booked.starts_at);
   render();
  }, {'aria-expanded':String(managingBooking)});
 }
 if (!booked || (canManage && managingBooking)) {
  if (booked) button(body, '현재 예약 취소', () => confirmBooking(null));
  body.append(el('h2', booked ? '변경할 시간 선택' : '예약 가능한 시간'), el('p', '한국 시간 기준 · 시간대별 선착순 · 최종 예약 완료 순서로 확정됩니다.', {class:'muted'}));
  const dates = [...new Set(slots.map(s => day(s.starts_at)))];
  if (!dates.length) body.append(el('p', '준비 중인 시간표입니다. 담당자의 안내를 기다려주세요.'));
  if (!dates.includes(selected)) selected = booked ? day(booked.starts_at) : dates[0];
  const tabs = el('div', null, {class:'reservation-dates', 'aria-label':'오디션 날짜'});
  for (const date of dates) button(tabs, date, () => { selected = date; render(); }, {'aria-pressed':String(selected === date)});
  const grid = el('div', null, {class:'reservation-slots'});
  for (const s of slots.filter(s => day(s.starts_at) === selected)) {
   const own = s.id === guest.slot_id;
   const left = Math.max(0, s.capacity - s.booked);
   const slotButton = button(grid, '', () => confirmBooking(s), {class:'reservation-slot' + (own ? ' own' : '')});
   slotButton.append(el('strong', time(s.starts_at) + '–' + time(s.ends_at)), el('span', own ? '내 예약' : s.past ? '시작됨' : !s.enabled ? '접수 중지' : left ? '잔여 ' + left + ' / ' + s.capacity + '명' : '마감'));
   slotButton.disabled = busy || stale || own || !project.is_open || !s.enabled || s.past || left === 0;
  }
  body.append(tabs, grid);
 }
 button(body, booked ? '내 예약 새로고침' : '잔여 자리 새로고침', () => load());
 body.append(el('p', '본인 전용 링크입니다. 다른 사람에게 전달하지 말아주세요.', {class:'muted reservation-footer'}));
}
function confirmBooking(slot) {
 if (busy || stale) return;
 const revision = data.guest.revision, slotId = slot?.id || null;
 const d = dialog(slot ? '이 시간으로 예약할까요?' : '예약을 취소할까요?');
 d.append(el('p', slot ? when(slot) : '취소한 자리는 다른 신청자가 예약할 수 있습니다.'));
 if (slot && data.guest.slot_id) d.append(el('p','새 시간 예약에 성공하면 기존 예약이 자동으로 변경됩니다.'));
 const note = status(d);
 function showResult() {
  managingBooking = false;
  d.close();
  feedback.textContent = slot ? '예약이 완료되었습니다. 아래 예약 시간을 확인해주세요.' : '예약을 취소했습니다.';
  feedback.scrollIntoView({block:'start'});
 }
 d.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
 const yes = button(d, slot ? '예약 확정' : '예약 취소', async () => {
  if (busy || stale || yes.disabled) return;
  busy = true;
  clearTimeout(pollTimer);
  loadVersion++;
  finishViewNotice();
  loading = false;
  yes.disabled = cancel.disabled = true;
  const clearBookingNotice = startDelayNotice(note, '예약 요청을 처리하고 있습니다.');
  try {
   data = await request(API, {action:'book', token, slot_id:slotId, revision});
   stale = false;
   showResult();
  } catch (error) {
   clearBookingNotice();
   stale = true;
   note.textContent = error instanceof TypeError ? '인터넷 연결이 끊겼을 수 있습니다. 예약 현황을 다시 확인합니다.' : error.message;
   lastLoad = 0;
   await load(true);
   if (!stale && data.guest.slot_id === slotId) showResult();
   else yes.textContent = '최신 시간표에서 다시 선택해주세요';
  } finally {
   clearBookingNotice();
   busy = false;
   cancel.disabled = false;
   if (data) render();
   if (!stale) scheduleRefresh(20000 + Math.random()*10000);
  }
 }, {class:'primary'});
 const cancel = button(d, '닫기', () => d.close());
}
if(!token){body.append(el('h1','개인 예약 링크가 필요합니다.'),el('p','문자로 받은 링크를 눌러 접속해주세요.'));}else{
 load();
 document.addEventListener('visibilitychange',()=>{clearTimeout(pollTimer);if(!document.hidden&&canRefresh())load(true);});
 window.addEventListener('online',()=>{if(!busy)load(true);});
 window.addEventListener('offline',()=>{clearTimeout(pollTimer);finishViewNotice();stale=true;feedback.dataset.connection='true';feedback.textContent='인터넷 연결이 끊겼습니다. 연결 후 예약 현황을 다시 확인합니다.';if(data)render();});
}
