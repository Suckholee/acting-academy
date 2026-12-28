import {el} from './ui.js';
const {isPublished} = require('../published-editor/notice-schedule.cjs');

export const resultCall = 'ffc75f4b-4ef8-45fd-b966-e8a4e16bfb32';
const anchor = 'first-round';
const title = '〈악인의 방식(가제)〉 1차 오디션 합격자 명단';
const link = '/notices#' + anchor;

// Both views use the published notice. Never load applicant or reservation records.
export function publishedNotices(pages) {
  return Object.entries(pages).filter(([key]) => key.startsWith('/collections/notices-'))
    .flatMap(([,entries]) => entries.flatMap(entry => {
      try {
        const r = JSON.parse(entry.value);
        return r.id && r.values && isPublished(r) ? [r] : [];
      } catch { return []; }
    }));
}

export function resultNames(record) {
  const values = record?.values;
  if (!values || values['p-1'] !== '2026-12-28') return null;
  const names = (values['p-2'] || '').trim().split(/[\s·]+/);
  if (values['h2-1'] !== title + ' (' + names.length + '명)') return null;
  return names.every(name => /^[가-힣]{2,4}$/.test(name)) ? names : null;
}

function nameList(names) {
  const panel = el('div', null, {class:'round-results', 'data-nosnippet':'', translate:'no'});
  const greeting = el('div', null, {class:'round-greeting', translate:'yes'});
  greeting.append(
    el('h3', '1차 오디션 합격을 진심으로 축하드립니다!'),
    el('p', '한 장면을 위해 수없이 대사를 되뇌며 오디션을 준비해 주신 모든 배우분께 감사드립니다.'),
    el('p', '2차 오디션에서 여러분을 다시 뵙기를 기대합니다.'),
    el('p', '김정태 배우아카데미 드림', {class:'round-signature'}),
    el('p', '2차 오디션 일정과 준비 사항은 합격하신 분들께 개별 문자로 안내드리겠습니다.', {class:'round-next'})
  );
  const bar = el('div', null, {class:'round-tools'});
  const search = el('input', null, {
    type:'search', placeholder:'이름 검색', 'aria-label':'1차 합격자 이름 검색',
    autocomplete:'off', autocorrect:'off', spellcheck:'false'
  });
  const count = el('span', null, {role:'status', 'aria-live':'polite'});
  const list = el('ul', null, {class:'round-names', 'aria-label':'1차 합격자 명단'});
  const empty = el('p', '일치하는 이름이 없습니다. 입력한 이름을 확인해 주세요.', {class:'round-empty'});
  const rows = names.map(name => el('li',name));
  list.append(...rows);
  function filter() {
    const term = search.value.normalize('NFC').replace(/\s/g,'');
    let hits = 0;
    rows.forEach((row, i) => {
      row.hidden = !names[i].includes(term);
      if (!row.hidden) hits++;
    });
    count.textContent = term ? '검색 결과 ' + hits + '명' : '가나다순 · 총 ' + names.length + '명';
    empty.hidden = hits !== 0;
    list.hidden = hits === 0;
  }
  search.addEventListener('input', filter);
  filter();
  bar.append(search, count);
  panel.append(greeting,bar,list,empty);
  return panel;
}

export function enhanceNotice(article, record) {
  const names = resultNames(record);
  if (!names) return;
  article.id = anchor;
  article.querySelector('p:not(.notice-date)').replaceWith(nameList(names));
}

export async function mountResults(after) {
  const box = el('details',null,{id:anchor,class:'round-call'});
  box.hidden = true;
  after.after(box);
  try {
    const response = await fetch('/api/site-content?public=1',{credentials:'omit',cache:'no-store'});
    if (!response.ok) throw Error('notice unavailable');
    const records = publishedNotices((await response.json()).pages || {});
    const record = records.find(resultNames);
    if (!record) { box.remove(); return; }
    const summary = el('summary');
    summary.append(el('strong',record.values['h2-1']),el('span','명단 보기'),el('span','명단 접기'));
    box.append(summary,nameList(resultNames(record)),el('a','공지사항에서 보기 ↗',{href:link}));
    box.hidden = false;
    if (location.hash === '#' + anchor) {
      box.open = true;
      box.scrollIntoView({block:'start'});
    }
  } catch {
    box.replaceWith(el('a','1차 합격자 명단 공지 확인 ↗',{class:'round-fallback',href:link}));
  }
}
