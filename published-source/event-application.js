(() => {
  const form = document.querySelector('#event-form');
  const intro = document.querySelector('#event-intro');
  const start = document.querySelector('#event-start');
  const status = document.querySelector('#event-status');
  const button = form.querySelector('button[type=submit]');
  const next = document.querySelector('#event-next');
  const back = document.querySelector('#event-back');
  const title = document.querySelector('#event-step-title');
  const progress = document.querySelector('#event-progress');
  const steps = [...form.querySelectorAll('[data-event-step]')];
  const eventId = form.dataset.eventId;
  const sessionSelect = form.querySelector('select[name="sessionId"]');
  const sessionRadios = [...form.querySelectorAll('input[name="sessionId"]')];
  const quick = sessionRadios.length > 0;
  const sessions = quick ? sessionRadios : [...(sessionSelect?.querySelectorAll('[data-starts-at]') || [])];
  let step = 0;
  let busy = false;
  const focus = element => element.focus({preventScroll:true});

  function updateAvailableSessions() {
    const closed = form.dataset.closesAt && Date.now() >= Date.parse(form.dataset.closesAt);
    for (const option of sessions) {
      if (!closed && Date.now() < Date.parse(option.dataset.startsAt)) continue;
      option.disabled = true;
      if (quick) option.checked = false;
      else if (!option.textContent.endsWith(' · 마감')) option.textContent += ' · 마감';
    }
    if (sessionSelect && sessions.some(option => option.disabled && option.value === sessionSelect.value)) {
      sessionSelect.value = '';
    }
    return sessions.some(option => !option.disabled);
  }

  function closeQuickForm() {
    button.disabled = true;
    form.hidden = true;
    document.querySelector('#event-closed').hidden = false;
  }

  function showStep(index) {
    step = index;
    steps.forEach((panel, i) => panel.hidden = i !== step);
    next.hidden = step !== 0;
    button.hidden = step !== 1;
    back.textContent = step === 0 ? '특강 안내' : '이전';
    title.textContent = step === 0 ? '참석 안내를 보내드릴게요.' : '어떤 연기에 관심 있으세요?';
    progress.textContent = `신청 ${step + 1} / 2`;
    status.textContent = '';
    focus(title);
    window.scrollTo?.(0, 0);
  }

  function fieldsAreValid(container, reveal = () => {}) {
    for (const field of container.querySelectorAll('input,select,textarea')) {
      if (field.disabled || field.checkValidity()) continue;
      reveal();
      field.reportValidity();
      focus(field);
      return false;
    }
    return true;
  }

  function validStep(index) {
    if (index === 0 && sessionSelect) updateAvailableSessions();
    return fieldsAreValid(steps[index], () => { if (step !== index) showStep(index); });
  }

  if (quick) {
    if (!updateAvailableSessions()) { closeQuickForm(); return; }
    form.hidden = false;
    document.querySelector('#event-closed').hidden = true;
    button.disabled = false;
  } else {
    if (sessionSelect ? !updateAvailableSessions() : Date.now() >= Date.parse('2026-11-07T14:00:00+09:00')) {
      start.textContent = '이번 무료특강 신청이 종료되었습니다.';
      start.disabled = true;
      button.disabled = true;
      return;
    }

    function openForm() {
      if (sessionSelect && !updateAvailableSessions()) {
        start.textContent = '이번 무료특강 신청이 종료되었습니다.';
        start.disabled = true;
        return;
      }
      intro.hidden = true;
      form.hidden = false;
      showStep(0);
    }
    start.addEventListener('click', openForm);
    if (sessionSelect && window.location.hash === '#application') openForm();
    back.addEventListener('click', () => {
      if (busy) return;
      if (step === 1) showStep(0);
      else { form.hidden = true; intro.hidden = false; focus(start); window.scrollTo?.(0, 0); }
    });
    next.addEventListener('click', () => {
      if (!busy && validStep(0)) showStep(1);
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const fields = form.elements;
    let survey = {};
    if (quick) {
      if (!updateAvailableSessions()) { closeQuickForm(); return; }
      if (!fieldsAreValid(form)) return;
    } else {
      if (step === 0) { next.click(); return; }
      if (!validStep(0) || !validStep(1)) return;
      const interests = [...form.querySelectorAll('input[name=interests]:checked')].map(input => input.value);
      if (!interests.length) {
        status.textContent = '관심 분야를 한 가지 이상 선택해주세요.';
        focus(form.querySelector('input[name=interests]'));
        return;
      }
      survey = {
        gender: fields.gender.value, ageGroup: fields.ageGroup.value, interests,
        experience: fields.experience.value, question: fields.question.value.trim()
      };
    }
    const selected = sessionRadios.find(option => option.checked) || sessionSelect?.selectedOptions[0];
    const sessionText = quick ? selected?.closest('label').querySelector('time')?.textContent : selected?.textContent;
    const payload = {
      ...(eventId ? {eventId, sessionId: selected?.value || ''} : {}),
      name: fields.name.value.trim(),
      phone: fields.phone.value,
      consent: fields.consent.checked,
      website: fields.website.value,
      attributionSource: window.kjtEntrySource?.() || 'unknown',
      ...survey
    };
    busy = true;
    button.disabled = true;
    if (back) back.disabled = true;
    status.textContent = '신청을 접수하고 있습니다…';
    try {
      const response = await fetch('/api/event-application', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (quick && response.status === 410) { closeQuickForm(); return; }
      if (!response.ok) throw Error(data.error || '접수를 확인하지 못했습니다.');
      if (sessionText) document.querySelector('#event-success-session').textContent = sessionText;
      form.reset();
      form.hidden = true;
      document.querySelector('#event-success-message').textContent = data.message;
      const success = document.querySelector('#event-success');
      success.hidden = false;
      focus(success);
    } catch (error) {
      status.textContent = error.message || '연결을 확인하고 다시 시도해주세요.';
      busy = false;
      button.disabled = false;
      if (back) back.disabled = false;
    }
  });
})();
