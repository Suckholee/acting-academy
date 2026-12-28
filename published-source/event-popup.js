(() => {
  const key = 'kjt-notices-20261210-hidden';
  const cutoff = Date.parse('2027-01-12T18:00:00+09:00');
  const slidesFrom = Date.parse('2026-12-28T00:00:00+09:00');
  const lectureEnd = Date.parse('2026-12-13T00:00:00+09:00');
  const today = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());

  function setupGallery(dialog) {
    const $=selector=>dialog.querySelector(selector);
    const pages=Array.from(dialog.querySelectorAll('[data-page]'));
    const slides=Array.from(dialog.querySelectorAll('.notice-slide'));
    const links=[$('.audition-results-link'),$('.jan-popup-link')];
    const viewport=$('.schedule-popup-content'), strip=$('.notice-strip');
    const control=$('[data-play]'), bar=$('.notice-progress span'), position=$('.notice-position');
    const delay=5000;
    let active=0,timer,paused=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let hovering=false,closed=false;
    function schedule() {
      window.clearTimeout?.(timer);
      control.textContent=paused?'▶':'Ⅱ';
      const title=paused?'자동 넘김 재생':'자동 넘김 일시정지';
      control.setAttribute('aria-label',title);
      control.title=title;
      position.setAttribute('aria-live',paused?'polite':'off');
      bar.style.animation='none';
      if (paused||hovering||closed||document.hidden) return;
      void bar.offsetWidth;
      bar.style.animation='notice-time '+delay+'ms linear forwards';
      timer=window.setTimeout?.(()=>show(active+1),delay);
    }
    function show(index,manual=false) {
      if (manual) paused=true;
      active=(index+slides.length)%slides.length;
      pages.forEach((tab,i)=>{
        tab.setAttribute('aria-pressed',String(i===active));
        links[i].hidden=i!==active;
        slides[i].toggleAttribute('inert',i!==active);
        slides[i].setAttribute('aria-hidden',String(i!==active));
      });
      strip.style.transform='translateX(-'+(active*100)+'%)';
      viewport.scrollTop=0;
      position.textContent=(active+1)+' / '+slides.length;
      schedule();
    }
    pages.forEach((tab,i)=>tab.addEventListener('click',()=>show(i,true)));
    $('[data-prev]').addEventListener('click',()=>show(active-1,true));
    $('[data-next]').addEventListener('click',()=>show(active+1,true));
    control.addEventListener('click',()=>{paused=!paused;schedule();});
    dialog.addEventListener('keydown',e=>{
      if (e.key==='ArrowRight'||e.key==='ArrowLeft') {
        const linkFocused=links.includes(document.activeElement);
        e.preventDefault();show(active+(e.key==='ArrowRight'?1:-1),true);
        if(linkFocused)links[active].focus();
        else if(pages.includes(document.activeElement))pages[active].focus();
      } else if (e.key==='Tab') { paused=true;schedule(); }
    });
    // Keep the destination stable as someone is about to open the current item.
    for (const link of links) {
      link.addEventListener('pointerenter',()=>{hovering=true;schedule();});
      link.addEventListener('pointerleave',()=>{hovering=false;schedule();});
      link.addEventListener('focus',()=>{paused=true;schedule();});
    }
    let touch;
    viewport.addEventListener('touchstart',event=>{
      touch=event.touches.length===1?event.touches[0]:null;
      if(touch)window.clearTimeout?.(timer);
    },{passive:true});
    viewport.addEventListener('touchend',event=>{
      const end=event.changedTouches[0],start=touch;touch=null;
      if (!start||!end) {schedule();return;}
      const dx=end.clientX-start.clientX,dy=end.clientY-start.clientY;
      if (Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.4)show(active+(dx<0?1:-1),true);
      else schedule();
    },{passive:true});
    viewport.addEventListener('touchcancel',()=>{touch=null;schedule();},{passive:true});
    document.addEventListener('visibilitychange',schedule);
    dialog.addEventListener('close',()=>{
      closed=true;window.clearTimeout?.(timer);
      document.removeEventListener('visibilitychange',schedule);
    },{once:true});
    show(0);
  }

  function openAnnouncement() {
    const now = Date.now();
    document.querySelector('.home-lecture-link')?.remove();
    const actions = document.querySelector('.hero--act-audition .hero-actions');
    const gallery = now >= slidesFrom && now < cutoff;
    if (!gallery) {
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
    dialog.setAttribute('aria-label', gallery ? '오디션 합격자 발표와 무료특강 신청' : '오디션 발표 안내');
    dialog.innerHTML = `
      <div class="event-popup-header"><span>김정태 배우아카데미</span><button type="button" data-close aria-label="팝업 닫기">✕</button></div>
      ${gallery ? `
        <div class="notice-switch" role="group" aria-label="공지 선택">
          <button type="button" data-page="0" aria-controls="notice-results" aria-pressed="true"><span>01</span> 합격자 발표</button>
          <button type="button" data-page="1" aria-controls="notice-classes" aria-pressed="false"><span>02</span> 무료특강 신청</button>
        </div>` : ''}
      <div class="schedule-popup-content">
       <div class="notice-strip">
        <div id="notice-results" class="notice-slide">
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
        ${gallery ? `
        <div id="notice-classes" class="notice-slide" aria-hidden="true" inert>
          <p class="schedule-popup-eyebrow">JANUARY 2027</p>
          <h2>김정태 배우와 함께하는<br>1월 무료특강</h2>
          <div class="class-line"><time datetime="2027-01-11T18:00:00+09:00">1월 11일(월)</time><strong>배우의 이해</strong></div>
          <div class="class-line"><time datetime="2027-01-12T18:00:00+09:00">1월 12일(화)</time><strong>배우의 표현과 기술</strong></div>
          <p class="class-meta">오후 6시 · 회차별 선착순 50명</p>
          <p class="class-hint">하루만 선택하거나 두 날짜를 한 번에 신청하세요.</p>
        </div>` : ''}
       </div>
      </div>
      ${gallery ? `
      <div class="notice-controls">
        <button type="button" data-prev aria-label="이전 공지">‹</button>
        <span class="notice-position" aria-live="off">1 / 2</span>
        <button type="button" data-next aria-label="다음 공지">›</button>
        <span class="notice-progress" aria-hidden="true"><span></span></span>
        <button type="button" data-play aria-label="자동 넘김 일시정지">Ⅱ</button>
      </div>
      <a class="jan-popup-link" href="/events/kim-jung-tae-20270111" hidden>무료특강 신청하기 <span aria-hidden="true">→</span></a>` : ''}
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
    if (gallery) setupGallery(dialog);
    document.body.style.overflow = 'hidden';
  }
  window.addEventListener('hashchange', openAnnouncement);
  openAnnouncement();
})();
