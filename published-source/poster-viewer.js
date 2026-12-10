(() => {
  const labels = {
    ko: ['커리큘럼 포스터', '확대', '축소', '화면 맞춤', '원본 보기', '닫기', '확대 후 밀어서 읽을 수 있습니다.', '이미지를 불러오지 못했습니다. 원본 보기를 이용해주세요.'],
    en: ['Curriculum poster', 'Zoom in', 'Zoom out', 'Fit width', 'Open original', 'Close', 'Zoom in, then scroll to read.', 'Unable to load the image. Please open the original.'],
    ja: ['カリキュラムポスター', '拡大', '縮小', '幅に合わせる', '原本を見る', '閉じる', '拡大後、スクロールしてお読みください。', '画像を読み込めません。原本をご覧ください。'],
    zh: ['课程海报', '放大', '缩小', '适应宽度', '查看原图', '关闭', '放大后可滑动阅读。', '无法加载图片，请查看原图。']
  };
  let dialog, viewport, image, status, zoomIn, zoomOut, fit, original, close, opener, savedOverflow, scale;
  function setScale(next) {
    scale = Math.max(1, Math.min(3, next));
    image.style.width = `${scale * 100}%`;
    zoomOut.disabled = scale === 1;
    zoomIn.disabled = scale === 3;
    fit.textContent = `${(labels[document.documentElement.lang] || labels.ko)[3]} · ${scale * 100}%`;
    if (scale === 1) viewport.scrollTo(0, 0);
  }
  function createViewer() {
    dialog = document.createElement('dialog');
    dialog.className = 'poster-viewer';
    dialog.setAttribute('data-no-translate', '');
    dialog.setAttribute('aria-labelledby', 'poster-viewer-title');
    dialog.innerHTML = '<div class="poster-viewer-toolbar"><h2 id="poster-viewer-title"></h2><button type="button" data-close></button><div class="poster-viewer-controls"><button type="button" data-out></button><button type="button" data-fit></button><button type="button" data-in></button><a target="_blank" rel="noopener" data-original></a></div><p role="status"></p></div><div class="poster-viewer-scroll" tabindex="0"><img width="1024" height="1536" decoding="async"></div>';
    document.body.append(dialog);
    viewport = dialog.querySelector('.poster-viewer-scroll');
    image = viewport.querySelector('img');
    status = dialog.querySelector('[role="status"]');
    zoomIn = dialog.querySelector('[data-in]'); zoomOut = dialog.querySelector('[data-out]');
    fit = dialog.querySelector('[data-fit]'); original = dialog.querySelector('[data-original]'); close = dialog.querySelector('[data-close]');
    zoomIn.onclick = () => setScale(scale + 0.5);
    zoomOut.onclick = () => setScale(scale - 0.5);
    fit.onclick = () => setScale(1);
    close.onclick = () => dialog.close();
    image.onerror = () => { status.textContent = (labels[document.documentElement.lang] || labels.ko)[7]; };
    dialog.addEventListener('close', () => {
      document.body.style.overflow = savedOverflow;
      opener?.focus({ preventScroll: true });
    });
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-poster-open],.curriculum-image-link');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal) return;
    event.preventDefault();
    if (!dialog) createViewer();
    const text = labels[document.documentElement.lang] || labels.ko;
    opener = link;
    dialog.querySelector('h2').textContent = text[0];
    zoomIn.textContent = '+ ' + text[1]; zoomOut.textContent = '− ' + text[2];
    original.textContent = text[4] + ' ↗'; close.textContent = text[5] + ' ×'; status.textContent = text[6];
    viewport.setAttribute('aria-label', text[0]);
    image.alt = link.querySelector('img').alt;
    image.src = link.href;
    original.href = link.href;
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    setScale(1);
    zoomIn.focus();
  });
})();
