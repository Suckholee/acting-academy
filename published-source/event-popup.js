(() => {
  const key = 'kjt-notices-20261210-hidden';
  const cutoff = Date.parse('2026-12-29T00:00:00+09:00');
  const lectureEnd = Date.parse('2026-12-13T00:00:00+09:00');
  const today = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());

  function openAnnouncement() {
    const now = Date.now();
    document.querySelector('.home-lecture-link')?.remove();
    const actions = document.querySelector('.hero--act-audition .hero-actions');
    if (now >= Date.parse('2027-01-12T18:00:00+09:00')) {
      actions?.querySelector('.january-cta')?.remove();
    } else if (actions && !actions.querySelector('.january-cta') && !new URLSearchParams(location.search).has('admin')) {
      const link = document.createElement('a');
      link.className = 'january-cta';
      link.href = '/events/kim-jung-tae-20270111';
      link.textContent = '1월 무료특강 신청 ↗';
      actions.prepend(link);
    }
    if (now >= cutoff) return;
    const requested = location.hash === '#announcement';
    const home = ['/', '/index', '/index.html'].includes(location.pathname);
    const params = new URLSearchParams(location.search);
    if ((!requested && (!home || location.hash)) || document.querySelector('#announcement')
        || params.has('admin') || params.get('chat') === '1') return;
    try { if (!requested && localStorage.getItem(key) === today()) return; } catch {}

    const dialog = document.createElement('dialog');
    dialog.id = 'announcement';
    dialog.className = 'academy-event-popup schedule-popup';
    dialog.setAttribute('aria-label', '오디션 발표 안내');
    dialog.innerHTML = `
      <div class="event-popup-header"><span>김정태 배우아카데미</span><button type="button" data-close aria-label="팝업 닫기">✕</button></div>
      <div class="schedule-popup-content">
        <p class="schedule-popup-eyebrow">ACADEMY NOTICE</p>
        <h2>함께해주셔서<br>감사합니다.</h2>
        ${now < lectureEnd ? `<section class="schedule-notice lecture-closed-notice" aria-labelledby="lecture-closed-title">
          <p class="schedule-notice-label">무료특강</p>
          <h3 id="lecture-closed-title">두 회차 모두 접수 마감</h3>
          <p>12월 11일(금) 오후 7시<br>12월 12일(토) 오후 2시</p>
          <a href="/events/kim-jung-tae-20261211">기존 신청자 일정·장소 확인 <span aria-hidden="true">↗</span></a>
        </section>` : ''}
        <section class="schedule-notice" aria-labelledby="audition-notice-title">
          <p class="schedule-notice-label">〈악인의 방식〉 오디션</p>
          <h3 id="audition-notice-title">1차 합격자 발표</h3>
          <p class="schedule-notice-date"><time datetime="2026-12-28">12월 28일<span>(월)</span></time></p>
          <p>1차 오디션 합격을 진심으로 축하드립니다!</p>
          <p>2차 오디션 일정과 준비 사항은 합격하신 분들께 개별 문자로 안내드리겠습니다.</p>
        </section>
      </div>
      <a class="jan-popup-link" href="/events/kim-jung-tae-20270111">1월 11일·12일 김정태 무료특강 신청 <span aria-hidden="true">↗</span></a>
      <a class="audition-results-link" href="/notices#first-round">1차 합격자 명단 보기 <span aria-hidden="true">→</span></a>
      <div class="event-popup-footer"><button type="button" data-hide>오늘 하루 보지 않기</button><button type="button" data-close>닫기</button></div>`;
    document.body.append(dialog);
    const priorFocus = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    dialog.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
    dialog.querySelector('[data-hide]').addEventListener('click', () => {
      try { localStorage.setItem(key, today()); } catch {}
      dialog.close();
    });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      document.body.style.overflow = oldOverflow;
      dialog.remove();
      priorFocus?.focus();
      if (location.hash === '#announcement') history.replaceState(null, '', location.pathname + location.search);
    });
    dialog.showModal();
    document.body.style.overflow = 'hidden';
  }
  window.addEventListener('hashchange', openAnnouncement);
  openAnnouncement();
})();
