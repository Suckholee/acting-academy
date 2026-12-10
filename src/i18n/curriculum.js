export function applyCurriculumLanguage(root, language) {
  root.querySelectorAll('[data-curriculum-poster]').forEach(figure => {
    const suffix = language[0].toUpperCase() + language.slice(1);
    const key = figure.dataset['poster' + suffix] ? suffix : figure.dataset.posterEn && language !== 'ko' ? 'En' : 'Ko';
    const image = figure.querySelector('img');
    if (!image) return;
    const source = figure.dataset['poster' + key];
    const original = figure.dataset['original' + key];
    if (image.getAttribute('src') !== source) image.setAttribute('src', source);
    image.setAttribute('lang', key === 'Zh' ? 'zh-Hans' : key.toLowerCase());
    figure.querySelectorAll('.curriculum-image-link,[data-curriculum-original],[data-poster-open]').forEach(link => {
      if (link.getAttribute('href') !== original) link.setAttribute('href', original);
    });
    const note = figure.querySelector('[data-curriculum-language-note]');
    if (note) note.hidden = !['ja', 'zh'].includes(language) || key === suffix;
  });
}
