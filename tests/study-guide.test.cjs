const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {parseHTML}=require('linkedom'),{buildStudyGuide,faqs}=require('../scripts/build-study-guide.cjs'),courses=require('../content/courses.json');
test('guide exposes verified course facts, accessible FAQ answers and matching schema without creating untranslated routes',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'study-guide-'));
 try{
  fs.mkdirSync(path.join(dir,'courses'));
  const html='<html lang="ko"><head><title>FAQ</title><meta name="description" content="old"><link rel="canonical" href="https://www.kactstar.com/faq"><link rel="alternate" hreflang="en" href="https://www.kactstar.com/en/faq"></head><body><header>학원</header><main><section class="subpage-banner"><h1>FAQ</h1></section></main><script src="/visitor-analytics.js"></script></body></html>';
  for(const name of ['faq','index','programs','facilities',...courses.map(c=>'courses/'+c.id)])fs.writeFileSync(path.join(dir,name+'.html'),html);
  fs.writeFileSync(path.join(dir,'sitemap.xml'),'<urlset><url><loc>https://www.kactstar.com/faq</loc><lastmod>2026-10-26</lastmod></url></urlset>');
  buildStudyGuide(dir);const text=fs.readFileSync(path.join(dir,'acting-guide.html'),'utf8'),d=parseHTML(text).document;
  assert.equal(d.querySelectorAll('h1').length,1);assert.equal(d.querySelector('link[rel=canonical]').href,'https://www.kactstar.com/acting-guide');assert.equal(d.querySelectorAll('link[hreflang]').length,0);
  assert.match(d.querySelector('main').textContent,/3개월 할인 금액은 16주 과정 전체 수강료를 의미하지 않습니다/);assert.match(d.querySelector('main').textContent,/주 1회 2시간/);assert.doesNotMatch(d.querySelector('main').textContent,/회당 3시간|합격 보장/);
  const schema=JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent),faq=schema['@graph'].find(e=>e['@type']==='FAQPage');assert.equal(faq.mainEntity.length,faqs.length);
  for(const q of faq.mainEntity){assert(d.querySelector('main').textContent.includes(q.name));assert(d.querySelector('main').textContent.includes(q.acceptedAnswer.text));}
  for(const c of courses){assert(d.querySelector(`a[href="/courses/${c.id}"]`));const page=parseHTML(fs.readFileSync(path.join(dir,'courses',c.id+'.html'),'utf8')).document;const item=JSON.parse(page.querySelector('#course-search-facts').textContent);assert.equal(item.description,c.intro);assert.equal(item.name,c.title);assert.equal(item.offers,undefined);}
  for(const name of ['index','programs','faq','facilities'])assert.match(fs.readFileSync(path.join(dir,name+'.html'),'utf8'),/href="\/acting-guide"/);
  const sitemap=fs.readFileSync(path.join(dir,'sitemap.xml'),'utf8');assert.match(sitemap,/acting-guide/);assert.doesNotMatch(sitemap,/en\/acting-guide|admin/);
  buildStudyGuide(dir);assert.equal(fs.readFileSync(path.join(dir,'acting-guide.html'),'utf8'),text);assert.equal(fs.readFileSync(path.join(dir,'sitemap.xml'),'utf8'),sitemap);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
