import {unzipSync, strFromU8} from 'fflate';

const local = node => node.localName.split(':').pop();
const children = (node, name) => Array.from(node?.children || []).filter(child => local(child) === name);
const nodes = (node, name) => Array.from(node.querySelectorAll('*')).filter(child => local(child) === name);
const content = node => nodes(node, 't').map(part => part.textContent).join('');
const digits = value => value.replace(/[\s()-]/g, '');

export function readReceiptWorkbook(bytes) {
  let total = 0;
  const files = unzipSync(bytes, {filter(entry) {
    if (!/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(entry.name)) return false;
    total += entry.originalSize;
    if (total > 32 * 1024 * 1024) throw Error('엑셀 데이터가 너무 큽니다.');
    return true;
  }});
  function xml(path) {
    if (!files[path]) throw Error('통합 명단 엑셀의 시트 구성을 확인해주세요.');
    const doc = new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml');
    if (!doc.documentElement || nodes(doc, 'parsererror').length) throw Error('엑셀 시트를 읽을 수 없습니다.');
    return doc;
  }
  const rels = new Map(nodes(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(rel => {
    const target = rel.getAttribute('Target');
    return [rel.getAttribute('Id'), target.startsWith('/') ? target.slice(1) : 'xl/' + target];
  }));
  const paths = new Map(nodes(xml('xl/workbook.xml'), 'sheet').map(sheet =>
    [sheet.getAttribute('name'), rels.get(sheet.getAttribute('r:id'))]));
  const strings = files['xl/sharedStrings.xml'] ? nodes(xml('xl/sharedStrings.xml'), 'si').map(content) : [];
  function records(name, headers) {
    const sheet = xml(paths.get(name));
    const rows = nodes(sheet, 'row').map(row => {
      const cells = [];
      for (const cell of children(row, 'c')) {
        const col = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
        if (!col) throw Error('엑셀 셀 주소를 확인해주세요.');
        const index = Array.from(col).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
        const value = children(cell, 'v')[0]?.textContent || '';
        const type = cell.getAttribute('t');
        cells[index] = type === 's' ? strings[Number(value)] : type === 'inlineStr' ? content(cell) : value;
      }
      return cells;
    }).filter(row => row.some(value => value?.trim()));
    const titles = rows.shift() || [];
    const indexes = headers.map(h => titles.indexOf(h));
    if (indexes.includes(-1)) throw Error(name + ' 시트의 열 제목을 확인해주세요.');
    return rows.map(row => indexes.map(index => (row[index] || '').trim()));
  }
  const messages = new Map();
  for (const [label, name, phone, flag, text, status] of records('1차 접수문자',
    ['내부 구분명','문자에 넣은 이름','수신 휴대전화','접수 유형','1차 접수 확인 문자 본문','발송 상태'])) {
    if (!label || messages.has(label)) throw Error('1차 접수문자 시트의 내부 구분명이 중복되거나 비어 있습니다. ' + label);
    messages.set(label, {name, phone, flag, text, status});
  }
  const labels = new Set();
  const rows = records('통합 명단', ['내부 구분명','접수 이름','수신 휴대전화','접수 유형','1차 문자 준비','보류 사유'])
    .map(([label, name, phone, flag, preparation, reason]) => {
      if (!label || labels.has(label)) throw Error('통합 명단의 내부 구분명을 확인해주세요. ' + label);
      labels.add(label);
      const draft = messages.get(label);
      messages.delete(label);
      if (preparation === '문자 준비' && !draft) throw Error(label + '님의 접수 문자 행이 없습니다.');
      if (draft && (preparation !== '문자 준비' || !/^01[016789]\d{7,8}$/.test(digits(phone)) ||
        digits(phone) !== digits(draft.phone) || flag !== draft.flag || !draft.text))
        throw Error(label + '님의 번호·접수 유형·문자 상태가 두 시트에서 일치하는지 확인해주세요.');
      return {label, name, phone, flag, text: draft?.text || '', status: draft?.status || preparation, reason};
    });
  if (messages.size) throw Error('통합 명단에 없는 문자 행을 확인해주세요. ' + messages.keys().next().value);
  const review = paths.has('원본 확인') ? records('원본 확인', ['접수 경로','대상 또는 메일','확인 내용']) : [];
  return {rows, review};
}
