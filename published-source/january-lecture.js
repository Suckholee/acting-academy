(() => {
  const $=selector=>document.querySelector(selector);
  const form=$('#event-form'), info=$('#person'), button=form.querySelector('button[type=submit]');
  const refresh=$('#refresh'),feedback=$('#event-status'),availability=$('#availability');
  const dates=[...form.querySelectorAll('input[name=sessionId]')];
  const success=$('#event-success'), endpoint='/api/event-application';
  let revision=0, busy=false;
  const chosen=()=>dates.find(input=>input.checked && !input.disabled);
  function failed() {
    for (const input of dates) {
      input.disabled=true;
      input.closest('label').querySelector('.seats').textContent='확인 필요';
    }
    availability.textContent='잔여석을 불러오지 못했습니다. 새로고침을 눌러 다시 확인해 주세요.';
    button.disabled=true;
    button.textContent='접수 상태 확인 필요';
  }
  async function update() {
    if (busy || form.hidden) return;
    const token=++revision;
    refresh.disabled=true;
    try {
      const response=await fetch(endpoint+'?eventId='+form.dataset.eventId,{cache:'no-store'});
      if (!response.ok) throw Error();
      const {sessions}=await response.json();
      if (revision!==token) return;
      let count=0;
      for (const input of dates) {
        const entry=sessions.find(row=>row.id===input.value);
        if (!entry || !Number.isInteger(entry.remaining)) throw Error();
        const open=entry.state==='open' && entry.remaining>0;
        const badge=input.closest('label').querySelector('.seats');
        badge.textContent=open?'잔여 '+entry.remaining+'석':entry.state==='full'?'정원 마감':'접수 종료';
        input.disabled=!open;
        if(open) count++;
        else if(input.checked) {
          input.checked=false;
          feedback.textContent='선택하신 회차가 마감되었습니다.';
        }
      }
      availability.textContent=count?'날짜별로 한 번씩 신청할 수 있습니다. 두 강의 모두 들으실 분은 한 회차씩 신청해 주세요.':'두 회차 모두 접수가 마감되었습니다.';
      info.hidden=count===0;
      button.disabled=count===0;
      button.textContent=count?'무료특강 신청하기':'접수 마감';
    } catch {
      if (revision===token) failed();
    } finally { if (revision===token) refresh.disabled=false; }
  }
  refresh.addEventListener('click',update);
  dates.forEach(input=>input.addEventListener('change',()=>{feedback.textContent='';}));
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if (busy || button.disabled) return;
    const selected=chosen();
    if (!selected) {feedback.textContent='신청할 날짜를 선택해 주세요.';return;}
    const fields=form.elements;
    const payload={eventId:form.dataset.eventId, sessionId:selected.value, name:fields.namedItem('name').value.trim(),
      phone:fields.namedItem('phone').value.trim(), consent:fields.namedItem('consent').checked,
      website:fields.namedItem('website').value, attributionSource:window.kjtEntrySource?.() || 'unknown'};
    if (payload.name.length<2) {feedback.textContent='이름을 두 글자 이상 입력해 주세요.';fields.namedItem('name').focus();return;}
    if (!/^01[016789]\d{7,8}$/.test(payload.phone.replace(/[ -]/g,''))) {
      feedback.textContent='휴대전화 번호를 확인해 주세요.'; fields.namedItem('phone').focus(); return;
    }
    const card=selected.closest('label');
    const title=card.querySelector('time').textContent+' · '+card.querySelector('strong').textContent;
    busy=true;revision++;
    $('#dates').disabled=info.disabled=button.disabled=refresh.disabled=true;
    feedback.textContent='';
    button.textContent='접수 중…';
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();
      if(!response.ok) {
        feedback.textContent=data.error || '접수를 확인하지 못했습니다. 다시 시도해 주세요.';
        if(response.status===409 || response.status===410) selected.checked=false;
        return;
      }
      if (![200,201].includes(response.status) || !data.message) throw Error();
      $('#receipt-title').textContent=response.status===201?'신청이 완료되었습니다.':'이미 접수된 신청입니다.';
      $('#receipt-session').textContent=title;
      $('#receipt-message').textContent=data.message;
      $('#again').hidden=!dates.some(input=>input!==selected && !input.disabled);
      form.reset();
      form.hidden=$('.heading').hidden=true;
      success.hidden=false;
      success.focus();
    } catch {
      feedback.textContent='접수 결과를 확인하지 못했습니다. 같은 번호로 다시 신청하셔도 중복 접수되지 않습니다.';
    } finally {
      busy=false;
      $('#dates').disabled=info.disabled=refresh.disabled=false;
      if (!form.hidden) await update();
    }
  });
  $('#again').addEventListener('click',()=>{
    success.hidden=true;
    form.hidden=$('.heading').hidden=false;
    button.textContent='잔여석 확인 중';
    feedback.textContent='';
    update();
  });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) update();});
  window.addEventListener('pageshow',e=>{if(e.persisted) update();});
  setInterval(()=>{if(!document.hidden && !refresh.disabled) update();},45000);
  update();
})();
