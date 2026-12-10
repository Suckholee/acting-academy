const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
const courses = require('../content/courses.json');
const { scan } = require('../src/published-editor/scan.cjs');

test('rebuilding course pages preserves every poster mapping and leaves other courses intact', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kjt-curriculum-'));
  try {
    for (const file of ['scripts/build-confirmed-courses.cjs', 'content/courses.json', 'content/course-copy.json', 'content/acting-foundation.json', ...['trainers.html','faq.html','index.html','programs.html','app.js','sitemap.xml','courses/camera.html'].map(name => 'published-source/' + name)]) {
      const dest = path.join(temp, file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(root, file), dest);
    }
    for (let build = 0; build < 2; build++) {
      execFileSync(process.execPath, [path.join(temp, 'scripts/build-confirmed-courses.cjs')]);
      for (const page of ['index', 'programs']) {
        const { document } = parseHTML(fs.readFileSync(path.join(temp, 'published-source', page + '.html'), 'utf8'));
        assert.equal(document.querySelectorAll('.course-grid .course').length, courses.length);
        for (const group of scan(document, '/' + page).groups.filter(g => g.element.matches('.course'))) {
          const keys = group.fields.map(f => f.sharedId);
          assert.equal(new Set(keys).size, keys.length, 'Viewer controls must not collide with editable course fields');
          assert(group.fields.every(f => !f.node.matches('.poster-open-hint,.course-detail-cta')));
        }
        for (const course of courses) {
          const card = document.querySelector(`.course[data-category="${course.category}"]`);
          assert.equal(card.querySelector('.course-detail-link').getAttribute('href'), '/courses/' + course.id);
          if (course.curriculum) assert.equal(card.querySelector('[data-poster-open]').getAttribute('href'), course.curriculum.original);
          assert.equal(card.querySelector('img').getAttribute('src'), course.curriculum?.poster || course.image);
          assert.equal(card.querySelector('h3').textContent, course.title);
          if (course.curriculum) assert.equal(card.querySelector('[data-curriculum-poster]').dataset.posterKo, course.curriculum.poster);
        }
      }
      for (const course of courses) {
        const { document } = parseHTML(fs.readFileSync(path.join(temp, 'published-source/courses', course.id + '.html'), 'utf8'));
        const figures = document.querySelectorAll('[data-curriculum-poster]');
        assert.equal(figures.length, course.curriculum ? 1 : 0, course.id);
        if (!course.curriculum) continue;
        assert.equal(figures[0].dataset.posterKo, course.curriculum.poster, course.id);
        assert.equal(figures[0].querySelector('img').getAttribute('src'), course.curriculum.poster);
        assert(!document.querySelector('main').textContent.includes('추후 안내'));
        if (course.id === 'camera') {
          assert.equal(document.querySelectorAll('.foundation-stage').length, 4);
          assert.equal(document.querySelectorAll('.foundation-weeks article').length, 12);
          assert.match(document.querySelector('.foundation-plan').textContent, /자유연기와 지정연기를 촬영/);
          assert.match(document.querySelector('.curriculum-summary').textContent, /김형민 강사/);
        }
        for (const key of ['poster','original','posterEn','originalEn']) {
          if (course.curriculum[key]) assert(fs.existsSync(path.join(root, 'published-source', course.curriculum[key])));
        }
      }
    }
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

test('international curriculum switches image and original together, explains fallback, and restores Korean', () => {
  const code = esbuild.buildSync({ entryPoints: [path.join(root, 'src/i18n/curriculum.js')], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text;
  const context = { module: { exports: {} } };
  vm.runInNewContext(code, context);
  const { document } = parseHTML('<figure data-curriculum-poster data-poster-ko="ko.webp" data-original-ko="ko.png" data-poster-en="en.webp" data-original-en="en.png"><a class="curriculum-image-link"><img></a><a data-curriculum-original></a><span data-curriculum-language-note hidden></span></figure>');
  const { document: cards } = parseHTML('<a class="course-link" href="/courses/k-actor"><span data-curriculum-poster data-poster-ko="ko.webp" data-original-ko="ko.png" data-poster-en="en.webp" data-original-en="en.png"><img></span></a><span data-curriculum-poster data-poster-ko="ko.webp" data-original-ko="ko.png" data-poster-en="en.webp" data-original-en="en.png"><a data-poster-open href="ko.png"><img></a></span>');
  for (const lang of ['ko', 'en', 'ja', 'zh', 'ko']) {
    context.module.exports.applyCurriculumLanguage(document, lang);
    context.module.exports.applyCurriculumLanguage(cards, lang);
    const version = lang === 'ko' ? 'ko' : 'en';
    assert.equal(cards.querySelector('img').getAttribute('src'), version + '.webp');
    assert.equal(cards.querySelector('a').getAttribute('href'), '/courses/k-actor');
    assert.equal(cards.querySelector('[data-poster-open]').getAttribute('href'), version + '.png');
    assert.equal(document.querySelector('img').getAttribute('src'), version + '.webp');
    for (const a of document.querySelectorAll('a')) assert.equal(a.getAttribute('href'), version + '.png');
    assert.equal(document.querySelector('[data-curriculum-language-note]').hidden, !['ja', 'zh'].includes(lang));
  }
});
