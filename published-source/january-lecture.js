(() => {
  const $=selector=>document.querySelector(selector);
  const form=$('#event-form'), info=$('#person'), button=form.querySelector('button[type=submit]');
  const retryStatus=$('#retry-status'),feedback=$('#event-status'),availability=$('#availability');
  const dates=[...form.querySelectorAll('input[name=sessionId]')], both=$('#both-dates');
  const success=$('#event-success'), endpoint='/api/event-application';
  const states={booked:'신청 완료',duplicate:'이미 신청한 회차입니다.',full:'정원 마감 · 미접수',closed:'접수 종료 · 미접수',unconfirmed:'접수 여부 확인 필요'};
  let revision=0,busy=false;
  const openDates=()=>dates.filter(input=>!input.disabled);
  const chosen=()=>openDates().filter(input=>input.checked);
  function selection() {
    const free=openDates(),selected=chosen();
    const all=selected.length===dates.length;
    both.disabled=busy||free.length<2;
    both.hidden=free.length<2;
    both.setAttribute('aria-pressed',String(all));
    both.textContent=all?'두 날짜 선택 해제':'두 날짜 모두 선택';
    button.disabled=busy||!selected.length;
    button.textContent=!free.length?'접수 마감':all?'1월 11일·12일 모두 신청하기':
      selected.length?selected[0].closest('label').querySelector('time').textContent.split('(')[0]+' 특강 신청하기':'날짜를 선택해 주세요';
  }
  function failed() {
    for (const input of dates) {
      input.disabled=true;
      input.closest('label').querySelector('.session-status').hidden=true;
    }
    availability.textContent='접수 가능 여부를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    retryStatus.hidden=false;
    both.disabled=button.disabled=true;
    button.textContent='접수 상태 확인 필요';
  }
  async function update() {
    if (busy || form.hidden) return;
    const token=++revision;
    retryStatus.disabled=true;
    try {
      const response=await fetch(endpoint+'?eventId='+form.dataset.eventId,{cache:'no-store'});
      if (!response.ok) throw Error();
      const {sessions}=await response.json();
      if (revision!==token) return;
      const lost=[];
      for (const input of dates) {
        const entry=sessions.find(row=>row.id===input.value);
        if (!entry || !['open','full','closed'].includes(entry.state)) throw Error();
        const open=entry.state==='open';
        const card=input.closest('label'), status=card.querySelector('.session-status');
        status.hidden=open;
        status.textContent=open?'':entry.state==='full'?'정원 마감':'접수 종료';
        input.disabled=!open;
        if (!open && input.checked) {
          lost.push(card.querySelector('time').textContent.split('(')[0]);
          input.checked=false;
        }
      }
      if (lost.length) feedback.textContent=lost.join(' · ')+' 접수가 마감되었습니다. 선택한 날짜를 다시 확인해 주세요.';
      retryStatus.hidden=true;
      const count=openDates().length;
      availability.textContent=count===2?'회차별 선착순 50명입니다. 두 날짜를 선택해도 신청자 정보는 한 번만 입력합니다.':
        count?'접수 가능한 날짜만 선택할 수 있습니다.':'두 회차 모두 접수가 마감되었습니다.';
      info.hidden=count===0;
      selection();
    } catch {
      if (revision===token) failed();
    } finally { if (revision===token) retryStatus.disabled=false; }
  }
  retryStatus.addEventListener('click',update);
  both.addEventListener('click',()=>{
    if (busy||openDates().length<2) return;
    const check=chosen().length!==dates.length;
    for(const date of dates)date.checked=check;
    feedback.textContent='';selection();
  });
  dates.forEach(input=>input.addEventListener('change',()=>{feedback.textContent='';selection();}));

  function receipt(selected,results) {
    const list=$('#receipt-session');
    list.replaceChildren();
    let confirmed=0,booked=0;
    const retry=[];
    for(const input of selected){
      const card=input.closest('label'), row=document.createElement('li'), status=document.createElement('strong');
      const state=results.find(item=>item.id===input.value)?.state;
      const ok=state==='booked'||state==='duplicate';
      if(ok)confirmed++;
      if(state==='booked')booked++;
      if(state==='unconfirmed')retry.push(input);
      if(!ok)row.className='pending';
      status.textContent=states[state];
      row.append(card.querySelector('time').cloneNode(true),card.querySelector('strong').textContent,status);
      list.append(row);
    }
    const complete=confirmed===selected.length;
    $('#receipt-title').textContent=complete?
      (booked===0?'이미 접수된 신청입니다.':confirmed===2?'두 날짜 모두 접수되었습니다.':'신청이 완료되었습니다.'):
      confirmed?'한 회차만 접수되었습니다.':retry.length?'접수 확인이 필요합니다.':'신청이 마감되었습니다.';
    $('#receipt-message').textContent=retry.length?
      '확인이 필요한 날짜만 같은 번호로 다시 신청해 주세요. 이미 처리된 신청은 중복 접수되지 않습니다.':
      confirmed?'접수된 회차의 일정과 준비 사항은 입력하신 번호로 안내드립니다.':'선택하신 회차의 접수가 마감되었습니다.';
    $('#again').hidden=!retry.length&&!openDates().some(input=>!selected.includes(input));
    $('#again').textContent=retry.length?'확인이 필요한 회차 다시 신청하기':'다른 회차 신청하기';
    if(!retry.length) form.reset();
    for(const input of dates)input.checked=retry.includes(input);
    form.hidden=$('.heading').hidden=true;
    success.hidden=false;
    success.focus();
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if (busy || button.disabled) return;
    const selected=chosen();
    if (!selected.length) {feedback.textContent='신청할 날짜를 선택해 주세요.';return;}
    const fields=form.elements;
    const payload={eventId:form.dataset.eventId, sessionIds:selected.map(input=>input.value), name:fields.namedItem('name').value.trim(),
      phone:fields.namedItem('phone').value.trim(), consent:fields.namedItem('consent').checked,
      website:fields.namedItem('website').value, attributionSource:window.kjtEntrySource?.() || 'unknown'};
    if (payload.name.length<2) {feedback.textContent='이름을 두 글자 이상 입력해 주세요.';fields.namedItem('name').focus();return;}
    if (!/^01[016789]\d{7,8}$/.test(payload.phone.replace(/[ -]/g,''))) {
      feedback.textContent='휴대전화 번호를 확인해 주세요.'; fields.namedItem('phone').focus(); return;
    }
    if (!payload.consent) {feedback.textContent='개인정보 수집·이용에 동의해 주세요.';return;}
    busy=true;revision++;
    $('#dates').disabled=info.disabled=button.disabled=retryStatus.disabled=true;
    feedback.textContent='';
    button.textContent='접수 중…';
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();
      if (!response.ok && data.error) {feedback.textContent=data.error;return;}
      if (!Array.isArray(data.results)||data.results.length!==selected.length||
          !selected.every(input=>data.results.some(item=>item.id===input.value&&Object.hasOwn(states,item.state)))) throw Error();
      receipt(selected,data.results);
    } catch {
      feedback.textContent='접수 결과를 확인하지 못했습니다. 같은 번호로 다시 신청하셔도 중복 접수되지 않습니다.';
    } finally {
      busy=false;
      $('#dates').disabled=info.disabled=retryStatus.disabled=false;
      if (!form.hidden) await update();
    }
  });
  $('#again').addEventListener('click',()=>{
    success.hidden=true;
    form.hidden=$('.heading').hidden=false;
    button.textContent='접수 확인 중';
    feedback.textContent='';
    update();
  });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) update();});
  window.addEventListener('pageshow',e=>{if(e.persisted) update();});
  setInterval(()=>{if(!document.hidden && !retryStatus.disabled) update();},45000);
  update();
})();
