import {el, button} from '../operations/ui.js';

export function renderReceipts(root, {rows, review}) {
  root.replaceChildren();
  root.classList.add('receipt-roster');
  const ready = rows.filter(row => row.text);
  const agency = rows.filter(row => row.flag === '소속사형');
  const hold = rows.length - ready.length;
  const phones = new Set(ready.map(row => row.phone.replace(/\D/g, '')));
  root.append(el('h2', '접수 확인 문자'), el('p', '수신 번호 ' + phones.size + '개 · 배우별 문자 ' + ready.length + '건'),
    el('a','Google 메시지 웹 열기 ↗',{href:'https://messages.google.com/web/',target:'_blank',rel:'noopener noreferrer'}),
    el('p','배우 이름을 누르면 그 배우의 접수 문자와 복사 버튼이 열립니다. 소속사형은 같은 번호에 배우별로 한 건씩 보내세요.'));
  const tools = el('div', null, {class:'receipt-tools'});
  const query = el('input', null, {type:'search', placeholder:'이름 또는 휴대전화', 'aria-label':'이름 또는 휴대전화 검색'});
  const filter = el('select', null, {'aria-label':'명단 구분'});
  for (const [key, label, count] of [['all','전체',rows.length],['ready','문자 준비',ready.length],['agency','소속사형',agency.length],['hold','확인 보류',hold]])
    filter.append(el('option',label + ' ' + count + '명',{value:key}));
  const count = el('span',rows.length + '명 표시',{role:'status'});
  tools.append(query, filter, count);
  root.append(tools);
  const list = el('div',null,{class:'receipt-people'});
  root.append(list);
  for (const person of rows) {
    const item = el('details',null,{class:'receipt-person'});
    const heading = el('summary');
    heading.append(el('strong',person.label),el('span',person.phone || '번호 미확인'),
      el('small',[person.flag, person.text ? person.status : '확인 보류'].filter(Boolean).join(' · ')));
    item.append(heading);
    if (person.text) {
      const text = el('p',person.text,{class:'receipt-text'});
      const actions = el('div',null,{class:'receipt-actions'});
      const feedback = el('span','',{role:'status'});
      async function copy(value, label, source) {
        try {
          await navigator.clipboard.writeText(value);
          feedback.textContent = person.label + ' · ' + label + ' 복사됨';
        } catch {
          const range = document.createRange();
          range.selectNodeContents(source);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          feedback.textContent = label + '가 선택되었습니다. 직접 복사해주세요.';
        }
      }
      button(actions,'번호 복사',() => copy(person.phone,'번호',heading.children[1]));
      button(actions,'문구 복사',() => copy(person.text,'문구',text));
      actions.append(feedback);
      item.append(text, actions);
    } else item.append(el('p',person.reason || person.status));
    list.append(item);
  }
  const items = Array.from(list.children);
  function apply() {
    const q = query.value.trim().normalize('NFC').toLowerCase();
    let visible = 0;
    rows.forEach((row,i) => {
      const type = filter.value;
      const typeMatch = type === 'all' || (type === 'agency' && row.flag === '소속사형') ||
        (type === 'ready' && !!row.text) || (type === 'hold' && !row.text);
      const phoneQuery = q.replace(/[\s()-]/g,'');
      const nameMatch = [row.label,row.name].some(n => n.normalize('NFC').toLowerCase().includes(q));
      const phoneMatch = /^\d+$/.test(phoneQuery) && row.phone.replace(/\D/g,'').includes(phoneQuery);
      items[i].hidden = !(typeMatch && (nameMatch || phoneMatch));
      if (!items[i].hidden) visible++;
    });
    count.textContent = visible + '명 표시';
  }
  query.oninput = apply;
  filter.onchange = apply;
  if (review.length) {
    const notes = el('details',null,{class:'receipt-notes'});
    notes.append(el('summary','접수 원본 확인 메모 ' + review.length + '건'));
    for (const [source, subject, text] of review) notes.append(el('h3',subject),el('p',source + ' · ' + text));
    tools.after(notes);
  }
}

export function chooseReceiptWorkbook(parent) {
  const label = el('label', '확정 명단 엑셀 선택 ',{class:'receipt-file'});
  const input = el('input',null,{type:'file',accept:'.xlsx'});
  const note = el('p','‘통합 명단’과 ‘1차 접수문자’ 시트가 있는 파일을 선택하세요. 선택한 파일은 이 브라우저에서만 열립니다.',{role:'status'});
  const result = el('section');
  label.append(input);
  parent.append(label,note,result);
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    result.replaceChildren();
    note.textContent = '명단 대조 중…';
    try {
      if (file.size > 16 * 1024 * 1024) throw Error('16MB 이하 엑셀 파일을 선택해주세요.');
      const {readReceiptWorkbook} = await import('./receipt-workbook.js');
      const data = readReceiptWorkbook(new Uint8Array(await file.arrayBuffer()));
      renderReceipts(result,data);
      note.textContent = file.name;
    } catch(e) {
      note.textContent = '명단을 열 수 없습니다. ' + e.message;
    } finally { input.disabled = false; }
  };
}
