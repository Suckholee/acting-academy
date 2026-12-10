const languages = ['en', 'ja', 'zh'];
const alternateCodes = {ko:'ko', en:'en', ja:'ja', zh:'zh-Hans'};
const textAttributes = ['placeholder','title','aria-label','alt','aria-description'];
const excluded = 'script,style,textarea,template,[contenteditable],.language-picker,[data-no-translate]';
const metadata = 'meta[name="description"],meta[property="og:title"],meta[property="og:description"],meta[name="twitter:title"],meta[name="twitter:description"]';

function splitPath(pathname) {
  const first = pathname.split('/')[1];
  return languages.includes(first) ? {language:first, path:pathname.slice(first.length+1) || '/'} : {language:'ko', path:pathname};
}

function localizeLink(href, language, paths, origin) {
  if (!href || href.startsWith('#') || href.startsWith('?') || href.startsWith('//')) return href;
  let url;
  try { url = new URL(href, origin); } catch { return href; }
  if (url.origin !== origin || !/^https?:$/.test(url.protocol)) return href;
  const {path} = splitPath(url.pathname);
  if (url.searchParams.has('admin') || /^\/(?:admin|api|assets)(?:\/|$)/.test(path) ||
      /\.(?!html$)[a-z0-9]+$/i.test(path)) return href;
  const route = path.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  if (language === 'ko') {
    url.pathname = path;
    url.searchParams.delete('lang');
  } else if (paths.has(route)) {
    url.pathname = '/' + language + (route === '/' ? '' : route);
    url.searchParams.delete('lang');
  } else {
    url.pathname = path;
    url.searchParams.set('lang', language);
  }
  return url.pathname + url.search + url.hash;
}
module.exports = {languages, alternateCodes, textAttributes, excluded, metadata, splitPath, localizeLink};
