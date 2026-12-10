const fs = require('node:fs');
const path = require('node:path');
const courses = require('../content/courses.json');
const copy = require('../content/course-copy.json');
const foundation = require('../content/acting-foundation.json');
const source = path.resolve(__dirname, '../published-source');
const note = '세부 커리큘럼과 반별 수업 일정은 추후 안내합니다. 상담 시 관심 있는 반을 말씀해주세요.';
const scheduleNote = '반별 수업 일정과 등록은 상담 시 안내합니다.';
const display = c => c.title;
const localizedPoster = p => ['en','ja','zh'].map(code => {
  const suffix = code[0].toUpperCase() + code.slice(1);
  return p['poster' + suffix] ? ` data-poster-${code}="${p['poster' + suffix]}" data-original-${code}="${p['original' + suffix]}"` : '';
}).join('');
const list = items => `<ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>`;
function foundationDetails() {
  let weekNumber = 0;
  const stages = foundation.stages.map((stage, index) => {
    const firstWeek = weekNumber + 1;
    const lastWeek = weekNumber + stage.weeks.length;
    const weeks = stage.weeks.map(week => `<article><h4>${++weekNumber}주차 · ${week.title}</h4>${list(week.activities)}</article>`).join('');
    return `<div class="foundation-stage"><h3>${index + 1}단계. ${stage.title} (${firstWeek}~${lastWeek}주)</h3><div class="foundation-weeks">${weeks}</div></div>`;
  }).join('');
  return `<div class="foundation-plan"><h3>교육 목표</h3>${list(foundation.objectives)}${stages}<div class="curriculum-outcome"><h3>학생 개인의 완성 목표</h3>${list(foundation.outcomes)}<p>${foundation.next}</p></div></div>`;
}
function posterViewerAssets(html) {
  return html.replace(/<link rel="stylesheet" href="\/poster-viewer.css">/g, '').replace(/<script defer src="\/poster-viewer.js"><\/script>/g, '')
    .replace('</head>', '<link rel="stylesheet" href="/poster-viewer.css"></head>')
    .replace('</body>', '<script defer src="/poster-viewer.js"></script></body>');
}
const filters = '<div class="filters" role="group" aria-label="교육과정 분류">' + [['all','전체 과정'],...courses.map(c=>[c.id,display(c)])].map(([id,label],i)=>`<button data-filter="${id}" aria-pressed="${i===0}"${i===0?' class="active"':''}>${label}</button>`).join('') + '</div>';
const cards = '<div class="course-grid">' + courses.map((c,i)=>{
  const p = c.curriculum;
  const posterData = p ? ` data-curriculum-poster data-poster-ko="${p.poster}" data-original-ko="${p.original}"${localizedPoster(p)}` : '';
  return `<article class="course" data-category="${c.category}"><div class="course-art course-link"><span class="course-card-media${p ? ' course-card-poster' : ''}"${posterData}><a ${p ? 'data-poster-open' : ''} href="${p ? p.original : '/courses/'+c.id}"${p ? ' target="_blank" rel="noopener" aria-label="커리큘럼 이미지 크게 보기"' : ''}><img src="${p ? p.poster : c.image}" alt="${p ? `${p.title} — ${p.summary}` : c.imageAlt}" loading="lazy" decoding="async" width="${p ? 1024 : c.imageWidth || 1536}" height="${p ? 1536 : c.imageHeight || 1024}">${p ? '<span class="poster-open-hint">포스터 확대 ⤢</span>' : ''}</a></span><a class="course-content course-detail-link" href="/courses/${c.id}" data-course-id="${c.id}" aria-labelledby="course-title-${c.id}"><span class="art-label">${c.label}</span><span class="course-index" aria-hidden="true">${String(i+1).padStart(2,'0')} ↗</span><h3 id="course-title-${c.id}">${display(c)}</h3><p class="course-intro">${c.intro}</p><span class="course-detail-cta">과정 자세히 보기 ↗</span></a></div></article>`;

}).join('') + '</div>';
for (const page of ['index','programs']) {
  const file = path.join(source,page+'.html');
  let html = fs.readFileSync(file,'utf8');
  html = html.replace(/<div class="filters"[\s\S]*?<\/div>/,filters)
    .replace(/<div class="course-grid">[\s\S]*?<\/article><\/div>/,cards)
    .replace(/<div class="choices"[\s\S]*?<\/div>/,`<div class="choices" role="group" aria-label="관심 있는 수업">${courses.map((c,i)=>`<button data-recommend="${c.id}" aria-pressed="${i===0}"${i===0?' class="selected"':''}>${c.goal}</button>`).join('')}</div>`)
    .replace(/(<h3 id="recommend-title">)[\s\S]*?(<\/h3>)/,`$1${display(courses[0])}$2`)
    .replace(/(<p id="recommend-copy">)[\s\S]*?(<\/p>)/,`$1${courses[0].intro}$2`)
    .replace(/(id="recommend-button" data-course=")[^"]+/, '$1camera')
    .replace(/지금, 연기를 배우려는 이유는 무엇인가요\?/, '지금, 어떤 수업에 관심이 있나요?')
    .replace(/수업의 핵심 가치/g,'과정 안내')
    .replace(/href="\/courses\/basic" id="course-page-link"/g,'href="/courses/camera" id="course-page-link"')
    .replace(/(<p class="dialog-note">)[\s\S]*?(<\/p>)/,`$1${scheduleNote}$2`)
    .replace(/\s*<p class="class-arrangement-note">[\s\S]*?<\/p>/g,'');
  html = posterViewerAssets(html);
  fs.writeFileSync(file,html);
}

// Keep course introductions, FAQs and class-hours copy consistent with the posters.
const answers = {
  '시니어도 수강할 수 있나요?': copy.senior,
  '연기를 처음 배우는데 괜찮을까요?': copy.beginner,
  '연기를 처음 배우는데 비전공자나 초보자도 괜찮을까요?': copy.beginner,
  '어떤 교육과정을 선택하면 좋을까요?': copy.choice,
  '어떤 교육과정을 선택해야 할지 고민됩니다.': copy.choice,
  '직장인 취미반에서는 무엇을 배우나요?': courses.find(c=>c.id==='hobby').intro,
  '한 클래스당 수업 정원은 몇 명인가요?': copy.schedule,
  '수업을 위해 무엇을 준비해야 하나요?': copy.preparation,
  '카메라 연기는 어떤 과정인가요?': courses.find(c=>c.id==='audition-prep').intro,
  '수강료 안내와 등록 절차는 어떻게 되나요?': copy.tuition + ' ' + copy.schedule,
  '외국인도 한국어로 연기를 배울 수 있나요?': copy.international,
};
for (const name of ['index','programs','faq','trainers']) {
  const file = path.join(source, name+'.html');
  let html = fs.readFileSync(file,'utf8');
  html = html.replaceAll('퇴근 후 연기에서는 무엇을 배우나요?', '직장인 취미반에서는 무엇을 배우나요?').replaceAll('취미반에서는 어떤 분야를 배우나요?', '직장인 취미반에서는 무엇을 배우나요?').replaceAll('오디션 트레이닝은 어떤 과정인가요?', '카메라 연기는 어떤 과정인가요?');
  html = html.replace(/(<details[^>]*>\s*<summary>)([^<]*)(<\/summary>\s*<p>)[\s\S]*?(<\/p>)/g, (all,start,question,middle,end) => answers[question.trim()] ? start+question+middle+answers[question.trim()]+end : all);
  if (name==='faq') {
    html=html.replace(/<details><summary>외국인도 한국어로 연기를 배울 수 있나요\?<\/summary><p>[\s\S]*?<\/p><\/details>/g,'');
    const end=html.lastIndexOf('</details>')+'</details>'.length;
    html=html.slice(0,end)+'<details><summary>외국인도 한국어로 연기를 배울 수 있나요?</summary><p>'+copy.international+'</p></details>'+html.slice(end);
  }
  if (name==='index') html=html.replace(/(<section[^>]*id="programs"[^>]*><div class="section-top"><div>[\s\S]*?<\/div><p>)[\s\S]*?(<a href="\/programs")/, '$1'+copy.overview+'<br>$2');
  if (name==='programs') html=html.replace(/<p class="banner-desc">[\s\S]*?<\/p>/, '<p class="banner-desc">'+copy.overview+'</p>');
  if (['index','programs'].includes(name)) {
    html=html.replace(/<meta name="description"[^>]*>/, '<meta name="description" content="'+copy.searchDescription+'">')
      .replace(/<meta property="og:description"[^>]*>/, '<meta property="og:description" content="'+copy.searchDescription+'">')
      .replace(/(<dt>[\s\S]*?주당 수업 횟수<\/dt><dd>)[\s\S]*?<\/dd>/, '$1과정별 안내<small>직장인 취미반·K-ACTOR CLASS 주 1회</small></dd>')
      .replace(/(<dt>[\s\S]*?회당 수업 시간<\/dt><dd>)[\s\S]*?<\/dd>/, '$1과정별 안내<small>직장인 취미반·K-ACTOR CLASS 2시간</small></dd>')
      .replace(/(<dt>[\s\S]*?반별 정원<\/dt><dd>)[\s\S]*?<\/dd>/, '$1과정별 안내<small>직장인 취미반·K-ACTOR CLASS 3~8명</small></dd>');
  }
  fs.writeFileSync(file,html);
}

const appFile = path.join(source,'app.js');
let app = fs.readFileSync(appFile,'utf8');
const modalCourses = Object.fromEntries(courses.map(c=>[c.id,{title:display(c),label:c.label,intro:c.intro,steps:c.curriculum?[c.curriculum.summary,c.curriculum.outcome,scheduleNote]:[note]}]));
app = app.replace(/^const courses=.*?;\n/,`const courses=${JSON.stringify(modalCourses)};\n`);
fs.writeFileSync(appFile,app);
// Preserve the existing navigation, styles and telephone consultation dialog.
const template = fs.readFileSync(path.join(source,'courses/camera.html'),'utf8');
for (const c of courses) {
  const url = `https://www.kactstar.com/courses/${c.id}`;
  const title = `${display(c)} | 김정태 배우아카데미 · 마곡`;
  const description = `${c.intro} ${c.curriculum?.summary || note}`;
  let main = `<main><section class="course-page-hero"><img style="object-position:${c.imagePosition || '50% 0%'}" src="${c.image}" alt="${c.imageAlt}" width="${c.imageWidth || 1536}" height="${c.imageHeight || 1024}"><div><p class="eyebrow">/ ${c.label} /</p><h1>${display(c)}</h1><p>${c.intro}</p></div></section><section class="section course-overview"><div><p class="eyebrow dark">/ Class Information /</p><h2>나에게 맞는 수업,<br>함께 찾아갑니다.</h2></div><p>${c.intro} ${note}</p></section><section class="section curriculum class-values"><p class="eyebrow dark">/ Class Information /</p><h2>과정 안내</h2><article><h3>${display(c)}</h3><p>${c.intro}</p></article><article><h3>커리큘럼 및 일정 안내</h3><p>${note}</p></article></section><section class="section course-notes"><h2>수강 상담 안내</h2><p>희망하는 반과 수강 목적을 알려주시면 담당자가 안내합니다.</p><a class="button gold" href="/?consult=${c.id}">이 과정 상담하기</a></section></main>`;
  if (c.curriculum) {
    const p = c.curriculum;
    const localized = localizedPoster(p);
    main = `<main class="poster-course"><section class="course-page-hero"><img style="object-position:${c.imagePosition || '50% 0%'}" src="${c.image}" alt="${c.imageAlt}" width="${c.imageWidth || 1536}" height="${c.imageHeight || 1024}"><div><p class="eyebrow">/ ${c.label} /</p><h1>${display(c)}</h1><p>${c.intro}</p></div></section><section class="section curriculum curriculum-poster" aria-labelledby="curriculum-title"><p class="eyebrow dark">/ CURRICULUM /</p><h2 id="curriculum-title">${p.title}</h2><p class="curriculum-summary">${p.summary}</p><figure data-curriculum-poster data-poster-ko="${p.poster}" data-original-ko="${p.original}"${localized}><a class="curriculum-image-link" href="${p.original}" target="_blank" rel="noopener" aria-label="커리큘럼 이미지 크게 보기"><img src="${p.poster}" alt="${p.title} — ${p.summary}" width="1024" height="1536" decoding="async"></a><figcaption><span>이미지를 누르면 원본 크기로 볼 수 있습니다.</span><a data-curriculum-original href="${p.original}" target="_blank" rel="noopener">커리큘럼 원본 보기 ↗</a></figcaption></figure><div class="curriculum-outcome"><h3>과정 목표와 수료 안내</h3><p>${p.outcome}</p></div></section><section class="section course-notes"><h2>수강 상담 안내</h2><p>${scheduleNote}</p><a class="button gold" href="/?consult=${c.id}">이 과정 상담하기</a></section></main>`;
    if (c.id === 'camera') {
      main = main.replace(`<p class="curriculum-summary">${p.summary}</p>`, `<p class="curriculum-summary">${foundation.instructor} · ${p.summary}</p>`)
        .replace(/<div class="curriculum-outcome">[\s\S]*?<\/div>/, foundationDetails());
    }
  }
  let html = template.replace(/<title>[\s\S]*?<\/title>/,`<title>${title}</title>`)
    .replace(/<meta name="description"[^>]*>/,`<meta name="description" content="${description}">`)
    .replace(/<meta property="og:title"[^>]*>/g,'')
    .replace(/<meta property="og:description"[^>]*>/g,'')
    .replace(/<link rel="stylesheet" href="\/curriculum-posters.css">/g,'')
    .replace('</head>',`<link rel="stylesheet" href="/curriculum-posters.css"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"></head>`)
    .replace(/<link rel="canonical"[^>]*>/,`<link rel="canonical" href="${url}">`)
    .replace(/<meta property="og:url"[^>]*>/,`<meta property="og:url" content="${url}">`)
    .replace(/href="\/\?consult=[^"]*"/g,`href="/?consult=${c.id}"`)
    .replace(/<main\b[^>]*>[\s\S]*?<\/main>/,main);
  html = posterViewerAssets(html);
  fs.writeFileSync(path.join(source,'courses',c.id+'.html'),html);
}
for (const [id,target] of [['basic','/programs'],['coaching','/programs'],['audition','/courses/audition-prep'],['stage','/courses/camera-advanced'],['speech','/programs']]) {
  fs.writeFileSync(path.join(source,'courses',id+'.html'),`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="robots" content="noindex, follow"><meta http-equiv="refresh" content="0;url=${target}"><title>교육과정 안내 | 김정태 배우아카데미</title></head><body><a href="${target}">확정 교육과정 보기</a></body></html>`);
}
const sitemapFile = path.join(source,'sitemap.xml');
let sitemap = fs.readFileSync(sitemapFile,'utf8').replace(/\s*<url><loc>[^<]*\/courses\/[^<]*<\/loc>[\s\S]*?<\/url>/g,'');
sitemap = sitemap.replace('</urlset>',courses.map(c=>`  <url><loc>https://www.kactstar.com/courses/${c.id}</loc><lastmod>2026-11-12</lastmod></url>`).join('\n')+'\n</urlset>');
fs.writeFileSync(sitemapFile,sitemap);
console.log('Confirmed courses: '+courses.map(display).join(', '));
