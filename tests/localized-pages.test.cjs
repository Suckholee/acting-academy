const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {parseHTML}=require('linkedom');
const {buildLocalizedPages}=require('../scripts/build-localized-pages.cjs');
const {localizeLink}=require('../src/i18n/locale.cjs');

test('localized search pages have translated HTML, reciprocal alternates and language-specific assets',()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'academy-locales-'));
 try{
  fs.mkdirSync(path.join(out,'courses'));
  fs.writeFileSync(path.join(out,'courses/k-actor.html'),'<html lang="ko"><head><title>K-ACTOR CLASS</title><meta name="description" content="교육과정"><link rel="canonical" href="https://www.kactstar.com/courses/k-actor"></head><body><h1>K-ACTOR CLASS · 외국인 클래스</h1><a href="/apply?course=k-actor">수강 상담 안내</a><figure data-curriculum-poster data-poster-ja="/assets/ja.webp" data-original-ja="/assets/ja.webp"><a class="curriculum-image-link" href="/assets/ko.webp"><img src="/assets/ko.webp"></a></figure></body></html>');
  fs.writeFileSync(path.join(out,'apply.html'),'<html><head><meta name="robots" content="noindex"></head><body></body></html>');
  fs.writeFileSync(path.join(out,'sitemap.xml'),'<urlset><url><loc>https://www.kactstar.com/courses/k-actor</loc></url></urlset>');
  buildLocalizedPages(out);
  const get=(p)=>parseHTML(fs.readFileSync(path.join(out,p),'utf8')).document;
  const ko=get('courses/k-actor.html'),en=get('en/courses/k-actor.html'),ja=get('ja/courses/k-actor.html');
  assert.equal(en.querySelector('h1').textContent,'K-ACTOR CLASS · Class for Foreigners');
  assert.equal(en.querySelector('link[rel=canonical]').getAttribute('href'),'https://www.kactstar.com/en/courses/k-actor');
  assert.equal(en.querySelector('link[hreflang=ko]').getAttribute('href'),'https://www.kactstar.com/courses/k-actor');
  assert.equal(ko.querySelector('link[hreflang=en]').getAttribute('href'),'https://www.kactstar.com/en/courses/k-actor');
  assert.equal(ja.querySelector('img').getAttribute('src'),'/assets/ja.webp');
  assert.equal(en.querySelector('a').getAttribute('href'),'/en/apply?course=k-actor');
  assert.match(fs.readFileSync(path.join(out,'sitemap.xml'),'utf8'),/\/zh\/courses\/k-actor/);
  assert.doesNotMatch(fs.readFileSync(path.join(out,'sitemap.xml'),'utf8'),/\/apply/);
 } finally {fs.rmSync(out,{force:true,recursive:true});}
});

test('locale links preserve route parameters and leave private routes and files untouched',()=>{
 const paths=new Set(['/','/apply']);
 const origin='https://www.kactstar.com';
 assert.equal(localizeLink('/en/apply?course=hobby#details','ja',paths,origin),'/ja/apply?course=hobby#details');
 assert.equal(localizeLink('/ja/apply?course=hobby','ko',paths,origin),'/apply?course=hobby');
 assert.equal(localizeLink('/auditions?open=1','en',paths,origin),'/auditions?open=1&lang=en');
 assert.equal(localizeLink('/admin/casting','en',paths,origin),'/admin/casting');
 assert.equal(localizeLink('/assets/info.png','en',paths,origin),'/assets/info.png');
});
