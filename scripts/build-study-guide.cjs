const fs=require('node:fs'),path=require('node:path');
const courses=require('../content/courses.json'),copy=require('../content/course-copy.json');
const ORIGIN='https://www.kactstar.com',ROUTE='/acting-guide',TITLE='마곡 성인·직장인 연기 수업 선택 가이드 | 김정태 배우아카데미';
const DESCRIPTION='마곡역 인근 김정태 배우아카데미의 기초·중급·카메라 연기, 직장인 취미반, 시니어·외국인 수업을 비교하세요. 과정별 기간, 기본 교습비, 상담과 오시는 길을 안내합니다.';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c');
const faqs=[
 ['연기 경험이 없는 성인은 어떤 수업부터 시작하나요?',copy.beginner],
 ['직장인 취미반은 얼마나 자주 수업하나요?',courses.find(c=>c.id==='hobby').intro+' 반별 수업 요일과 개강 일정은 상담 시 확인해주세요.'],
 ['시니어도 연기와 모델 수업을 들을 수 있나요?',copy.senior],
 ['수강료는 얼마이고 16주 과정의 총액은 어떻게 확인하나요?',copy.tuition+' 3개월 할인 금액은 16주 과정 전체 수강료를 의미하지 않습니다.'],
 ['외국인도 수강할 수 있나요?',copy.international],
 ['김정태 배우아카데미는 어디에 있나요?','서울특별시 강서구 공항대로 186, 로뎀타워 3층입니다. 지하철 5호선 마곡역 인근에 있으며, 대표번호는 02-2666-4528입니다.'],
 ['수강 신청과 공개 오디션 지원은 같은가요?','수강 상담과 공개 오디션 지원은 별개입니다. 수강은 상담 신청에서, 공개 오디션의 모집 대상·지원 방법·일정은 각 오디션 공고에서 확인해주세요.'],
];
function buildStudyGuide(out){
 const source=path.join(out,'faq.html');if(!fs.existsSync(source))throw Error('FAQ template missing');
 let html=fs.readFileSync(source,'utf8').replace(/ aria-current="page"/g,'').replace(/<p class="scene-atmosphere-credit">[\s\S]*?<\/p>/g,'');
 const period=c=>c.id==='camera'?'12주':['camera-advanced','audition-prep','hobby','k-actor'].includes(c.id)?'16주':'상담 안내';
 const summary=`<section class="study-section" aria-labelledby="guide-facts"><h2 id="guide-facts">학원 정보를 한눈에</h2><dl class="study-facts"><div><dt>위치</dt><dd>서울 강서구 공항대로 186<br>로뎀타워 3층 · 마곡역 인근</dd></div><div><dt>수업 대상</dt><dd>성인·시니어, 연기 입문자와 직장인<br>일상 한국어가 가능한 외국인</dd></div><div><dt>기본 교습비</dt><dd>월 40만 원<br>기본 교습비 기준 3개월 등록 108만 원</dd></div><div><dt>문의</dt><dd><a href="tel:0226664528">02-2666-4528</a><br><a href="/apply">과정·일정 상담 신청</a></dd></div></dl><p class="study-note">${esc(copy.tuition)} 3개월 등록 금액과 16주 과정의 총 수강료는 구분해 확인해주세요.</p></section>`;
 const table=`<section class="study-section" aria-labelledby="guide-courses"><h2 id="guide-courses">나에게 맞는 연기 수업 비교</h2><p>처음 배우는지, 취미로 경험하고 싶은지, 촬영·오디션을 준비하는지에 따라 과정을 살펴보세요.</p><div class="study-table-wrap"><table><caption>김정태 배우아카데미 교육과정 · 기간과 수업 내용</caption><thead><tr><th scope="col">과정</th><th scope="col">기간</th><th scope="col">이런 수업입니다</th></tr></thead><tbody>${courses.map(c=>`<tr><th scope="row"><a href="/courses/${esc(c.id)}">${esc(c.title)}</a>${c.audience?'<small>'+esc(c.audience)+'</small>':''}</th><td>${period(c)}</td><td>${esc(c.intro)}</td></tr>`).join('')}</tbody></table></div><p class="study-note">${esc(copy.schedule)} 모든 과정이 같은 수업 시간·정원으로 운영되는 것은 아닙니다.</p></section>`;
 const body=`<main id="main" class="study-guide"><section class="study-hero"><p class="eyebrow">KIM JUNG TAE ACTING ACADEMY</p><h1>마곡에서 시작하는 연기,<br>나에게 맞는 수업 찾기.</h1><p>성인 입문부터 직장인 취미, 시니어·외국인 수업까지.<br>김정태 배우아카데미의 과정과 수강 정보를 함께 살펴보세요.</p><nav aria-label="수업 가이드 목차"><a href="#guide-courses">과정 비교</a><a href="#guide-questions">수강 질문</a><a href="/facilities">오시는 길</a></nav></section><div class="study-content">${summary}${table}<section class="study-section" aria-labelledby="guide-questions"><h2 id="guide-questions">수강 전 자주 묻는 질문</h2>${faqs.map(([q,a])=>`<article class="study-answer"><h3>${esc(q)}</h3><p>${esc(a)}</p></article>`).join('')}</section><section class="study-section study-next"><h2>강사와 수업을 확인하고 상담하세요</h2><p>담당 강사의 경력은 강사소개에서, 과정별 커리큘럼은 각 과정 상세 페이지에서 확인할 수 있습니다. 관심 과정과 가능한 시간을 상담 시 알려주세요.</p><nav aria-label="다음 안내"><a href="/trainers">강사진 소개</a><a href="/programs">전체 교육과정</a><a href="/facilities">시설·오시는 길</a><a href="/auditions">공개 오디션</a><a class="study-cta" href="/apply">수강 상담 신청</a></nav></section></div></main>`;
 html=html.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i,body).replace(/<title>[\s\S]*?<\/title>/i,'<title>'+TITLE+'</title>')
 .replace(/<meta\b(?=[^>]*\b(?:name|property)=["'](?:description|og:title|og:description|og:url|twitter:title|twitter:description)["'])[^>]*>/gi,'')
 .replace(/<link\b(?=[^>]*\brel=["'](?:canonical|alternate)["'])[^>]*>/gi,'')
 .replace(/<script\b(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/gi,'')
 .replace(/<script\b[^>]*src=["']\/languages.js["'][^>]*><\/script>/g,'');
 const schema={'@context':'https://schema.org','@graph':[
 {'@type':'WebPage','@id':ORIGIN+ROUTE+'#page',url:ORIGIN+ROUTE,name:TITLE,description:DESCRIPTION,inLanguage:'ko-KR',about:{'@id':ORIGIN+'/#academy'}},
 {'@type':'FAQPage','@id':ORIGIN+ROUTE+'#questions',mainEntity:faqs.map(([name,text])=>({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text}}))},
 {'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'홈',item:ORIGIN+'/'},{'@type':'ListItem',position:2,name:'수업 선택 가이드',item:ORIGIN+ROUTE}]}
 ]};
 html=html.replace('</head>',`<meta name="description" content="${esc(DESCRIPTION)}"><meta property="og:title" content="${esc(TITLE)}"><meta property="og:description" content="${esc(DESCRIPTION)}"><meta property="og:url" content="${ORIGIN+ROUTE}"><link rel="canonical" href="${ORIGIN+ROUTE}"><link rel="stylesheet" href="/study-guide.css"><script type="application/ld+json">${json(schema)}</script></head>`);
 fs.writeFileSync(path.join(out,'acting-guide.html'),html);fs.copyFileSync(path.join(__dirname,'../src/seo/study-guide.css'),path.join(out,'study-guide.css'));
 const card='<aside id="study-guide-link" class="study-guide-link" style="padding:24px max(4vw,20px);background:#f4f0e7;color:#242b28"><a href="/acting-guide" style="color:inherit;font-weight:700">성인·직장인·시니어 수업, 기간과 교습비 한눈에 보기 ↗</a></aside>';
 for(const name of ['index','programs','faq','facilities']){
  const file=path.join(out,name+'.html');let text=fs.readFileSync(file,'utf8').replace(/<aside id="study-guide-link"[\s\S]*?<\/aside>/g,'');
  text=name==='index'?text.replace('</main>',card+'</main>'):text.replace(/(<section\b[^>]*class="subpage-banner[\s\S]*?<\/section>)/, '$1'+card);
  fs.writeFileSync(file,text);
 }
 for(const c of courses){
  const file=path.join(out,'courses',c.id+'.html');let text=fs.readFileSync(file,'utf8').replace(/<script id="course-search-facts"[\s\S]*?<\/script>/g,'');
  const course={'@context':'https://schema.org','@type':'Course','@id':ORIGIN+'/courses/'+c.id+'#course',url:ORIGIN+'/courses/'+c.id,name:c.title,description:c.intro,inLanguage:'ko-KR',provider:{'@type':'EducationalOrganization','@id':ORIGIN+'/#academy',name:'김정태 배우아카데미',url:ORIGIN+'/'}};
  text=text.replace('</head>',`<script id="course-search-facts" type="application/ld+json">${json(course)}</script></head>`);fs.writeFileSync(file,text);
 }
 const sitemap=path.join(out,'sitemap.xml');let xml=fs.readFileSync(sitemap,'utf8');xml=xml.replace(/\s*<url>\s*<loc>https:\/\/www\.kactstar\.com\/acting-guide<\/loc>[\s\S]*?<\/url>/g,'');xml=xml.replace('</urlset>',`<url><loc>${ORIGIN+ROUTE}</loc><lastmod>2026-11-17</lastmod></url></urlset>`);
 xml=xml.replace(/<url>\s*<loc>https:\/\/www\.kactstar\.com(\/|\/programs|\/faq|\/facilities|\/courses\/[a-z-]+)<\/loc>[\s\S]*?<\/url>/g,entry=>entry.replace(/<lastmod>[^<]*<\/lastmod>/,'<lastmod>2026-11-17</lastmod>'));
 fs.writeFileSync(sitemap,xml);return {route:ROUTE,courses:courses.length,questions:faqs.length};
}
module.exports={buildStudyGuide,faqs};
if(require.main===module)console.log(buildStudyGuide(path.resolve(process.argv[2]||'dist-published')));
