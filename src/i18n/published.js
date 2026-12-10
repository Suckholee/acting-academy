import {translate} from './translate';
import {applyCurriculumLanguage} from './curriculum';
import {languages, alternateCodes, textAttributes, excluded, metadata, splitPath, localizeLink} from './locale.cjs';

const paths = new Set(__KJT_LOCALIZED_ROUTES__);
const labels = {ko:'한국어', en:'English', ja:'日本語', zh:'简体中文'};
const pickerLabels = {ko:'언어 선택', en:'Choose language', ja:'言語を選択', zh:'选择语言'};
const {language:routeLanguage} = splitPath(location.pathname);
const params = new URLSearchParams(location.search);
const language = routeLanguage === 'ko' && languages.includes(params.get('lang')) ? params.get('lang') : routeLanguage;
if (!location.pathname.startsWith('/admin') && !params.has('admin')) {
  document.documentElement.lang = alternateCodes[language];
  const picker = document.createElement('label');
  picker.className = 'language-picker';
  picker.textContent = '🌐 ';
  const select = document.createElement('select');
  select.setAttribute('aria-label', pickerLabels[language]);
  for (const [code, label] of Object.entries(labels)) select.add(new Option(label, code));
  select.value = language;
  picker.append(select);
  document.body.append(picker);

  const observer = new MutationObserver(apply);
  function apply() {
    observer.disconnect();
    applyCurriculumLanguage(document, language);
    if (language !== 'ko') {
      const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.parentElement || node.parentElement.closest(excluded)) continue;
        const result = translate(language, node.data);
        if (result !== node.data) node.data = result;
      }
      for (const name of textAttributes) {
        for (const node of document.querySelectorAll('[' + name + ']')) {
          if (node.closest(excluded)) continue;
          const value = node.getAttribute(name);
          const result = translate(language, value);
          if (result !== value) node.setAttribute(name, result);
        }
      }
      for (const node of document.querySelectorAll(metadata)) if (node.hasAttribute('content')) node.content = translate(language, node.content);
      for (const anchor of document.querySelectorAll('a[href]')) {
        const href = anchor.getAttribute('href');
        const target = localizeLink(href, language, paths, location.origin);
        if (target !== href) anchor.setAttribute('href', target);
      }
    }
    observer.observe(document.documentElement, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:[...textAttributes,'href']});
  }
  select.addEventListener('change', () => {
    try { localStorage.setItem('kjt-academy-language', select.value); } catch {}
    location.assign(localizeLink(location.pathname + location.search + location.hash, select.value, paths, location.origin));
  });
  apply();
}
