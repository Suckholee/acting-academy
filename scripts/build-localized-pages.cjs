const fs = require('node:fs');
const path = require('node:path');
const {parseHTML} = require('linkedom');
const {languages, alternateCodes, textAttributes, excluded, metadata, localizeLink} = require('../src/i18n/locale.cjs');
const base = 'https://www.kactstar.com';

const alternateUrl = (route, language) => base + (language === 'ko' ? route : '/' + language + (route === '/' ? '' : route));
const lang = language => alternateCodes[language];
const seo = {
  '/': {
    en: ['Acting Classes in Magok, Seoul | Kim Jung Tae Acting Academy', 'Acting classes for adults in Magok, Seoul. Explore acting foundations, camera acting, after-work classes and K-ACTOR CLASS for foreigners who speak conversational Korean.'],
    ja: ['ソウル・麻谷の演技教室 | キム・ジョンテ演技アカデミー', 'ソウル・江西区麻谷の大人向け演技教室。基礎演技、カメラ演技、仕事帰りの趣味クラス、日常韓国語が話せる外国人向けクラスをご案内します。'],
    zh: ['首尔麻谷成人表演课程 | 金正泰表演学院', '首尔江西区麻谷成人表演培训。提供表演基础、镜头表演、职场人士兴趣班，以及面向具备日常韩语能力的外国人的韩语表演班。'],
  },
  '/courses/k-actor': {
    en: ['Korean Acting Class for Foreigners in Seoul | K-ACTOR CLASS', 'Practice Korean dialogue, commercials, drama scenes and auditions in a 16-week acting class for foreigners in Magok, Seoul. Conversational Korean required.'],
    ja: ['ソウルの外国人向け韓国語演技クラス | K-ACTOR CLASS', 'ソウル・麻谷で韓国語の台詞、CM、ドラマ、オーディションを練習する外国人向け16週間コース。日常会話レベルの韓国語が必要です。'],
    zh: ['首尔外国人韩语表演班 | K-ACTOR CLASS', '在首尔麻谷参加为期16周的外国人韩语表演班，练习韩语台词、广告表演、影视场景和试镜。需具备日常韩语交流能力。'],
  },
};

function buildLocalizedPages(out) {
  const dictionary = require('../src/i18n/translations.json');
  const sitemapFile = path.join(out, 'sitemap.xml');
  const sitemap = fs.readFileSync(sitemapFile, 'utf8');
  const indexed = new Set([...sitemap.matchAll(/<loc>https:\/\/www.kactstar.com([^<]*)<\/loc>/g)].map(match => match[1]));
  const routes = new Set([...indexed, '/apply','/login','/signup','/account','/reset-password','/notices','/ai-audition']);
  routes.delete('/press');
  const routeFile = route => route === '/' ? 'index.html' : route.slice(1) + '.html';
  for (const route of routes) if (!fs.existsSync(path.join(out, routeFile(route)))) routes.delete(route);
  const translate = (language, value) => {
    const key = value.replace(/\s+/g, ' ').trim();
    const result = dictionary[key]?.[language];
    return result ? value.replace(/\S[\s\S]*\S|\S/, () => result) : value;
  };

  const links = route => ['ko', ...languages, 'x-default'].map(code =>
    '<link rel="alternate" hreflang="' + (lang(code) || code) + '" href="' + alternateUrl(route, code === 'x-default' ? 'ko' : code) + '">').join('');
  for (const route of routes) {
    const source = path.join(out, routeFile(route));
    let original = fs.readFileSync(source, 'utf8');
    if (!original.includes('src="/languages.js"')) {
      original = original.replace('</head>', '<link rel="stylesheet" href="/languages.css"></head>')
        .replace('</body>', '<script defer src="/languages.js"></script></body>');
    }
    fs.writeFileSync(source, indexed.has(route) ? original.replace('</head>', links(route) + '</head>') : original);
    for (const language of languages) {
      const {document} = parseHTML(original);
      document.documentElement.lang = lang(language);
      if (!document.querySelector('script[src="/languages.js"]')) {
        document.head.insertAdjacentHTML('beforeend','<link rel="stylesheet" href="/languages.css">');
        document.body.insertAdjacentHTML('beforeend','<script defer src="/languages.js"></script>');
      }
      const walker = document.createTreeWalker(document.documentElement, 4);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement && !node.parentElement.closest(excluded)) node.data = translate(language, node.data);
      }
      for (const attribute of textAttributes) {
        for (const el of document.querySelectorAll('[' + attribute + ']')) {
          if (!el.closest(excluded)) el.setAttribute(attribute, translate(language, el.getAttribute(attribute)));
        }
      }
      for (const el of document.querySelectorAll(metadata)) if (el.hasAttribute('content')) el.setAttribute('content', translate(language, el.content));
      for (const figure of document.querySelectorAll('[data-curriculum-poster]')) {
        const poster = figure.getAttribute('data-poster-' + language);
        if (!poster) continue;
        const image = figure.querySelector('img');
        image.setAttribute('src', poster);
        image.setAttribute('lang', lang(language));
        for (const link of figure.querySelectorAll('.curriculum-image-link,[data-curriculum-original],[data-poster-open]')) {
          link.setAttribute('href', figure.getAttribute('data-original-' + language));
        }
      }
      for (const a of document.querySelectorAll('a[href]')) a.setAttribute('href', localizeLink(a.getAttribute('href'), language, routes, base));
      const pageSeo = seo[route]?.[language];
      if (pageSeo) {
        document.title = pageSeo[0];
        for (const node of document.querySelectorAll(metadata)) {
          node.content = (node.getAttribute('property') || node.getAttribute('name')).endsWith(':title') ? pageSeo[0] : pageSeo[1];
        }
      }
      for (const el of document.querySelectorAll('link[rel="canonical"],meta[property="og:url"]')) el.remove();
      for (const el of document.querySelectorAll('meta[property="og:locale"]')) el.content = ({en:'en_US',ja:'ja_JP',zh:'zh_CN'})[language];
      document.head.insertAdjacentHTML('beforeend', '<link rel="canonical" href="' + alternateUrl(route,language) + '"><meta property="og:url" content="' + alternateUrl(route,language) + '">' + (indexed.has(route) ? links(route) : ''));
      for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const content = JSON.parse(script.textContent);
          const translated = JSON.stringify(content, (key, value) => typeof value === 'string'
            ? (['url','@id'].includes(key) && value === alternateUrl(route,'ko') ? alternateUrl(route,language) : translate(language,value)) : value);
          script.textContent = translated.replace(/</g,'\\u003c');
        } catch { /* Preserve embedded data with a non-JSON format. */ }
      }
      const filename = path.join(out, language, routeFile(route));
      fs.mkdirSync(path.dirname(filename), {recursive:true});
      fs.writeFileSync(filename, document.toString());
    }
  }

  const entries = [...indexed].filter(route => routes.has(route)).flatMap(route =>
    languages.map(language => '  <url><loc>' + alternateUrl(route,language) + '</loc></url>')).join('\n');
  fs.writeFileSync(sitemapFile, sitemap.replace('</urlset>', entries + '\n</urlset>'));
  return [...routes];
}
module.exports = {buildLocalizedPages};
