import {button, el, request, time} from '../operations/ui.js';

const kinds = [['receipt', '접수 확인'], ['schedule', '확정 일정 안내'], ['staff', '운영진 새 접수 알림']];
const statuses = [
  ['pending', '대기'], ['sending', '처리 중'], ['accepted', '발송 요청 성공'],
  ['failed', '실패'], ['unknown', '결과 미확인'], ['skipped', '발송 제외'],
];
const states = {
  ready: '발송 준비됨', no_sim: '기본 문자 회선 확인 필요', no_permission: '문자 권한 확인 필요',
  limited: '발송 제한으로 대기 중',
};
const count = n => Number(n || 0).toLocaleString('ko-KR');

export function renderSmsDashboard(root, call) {
  const heading = el('div', null, {class: 'sms-dashboard-heading'});
  const status = el('p', '발송 현황을 불러오고 있습니다.', {class: 'notice', role: 'status'});
  const content = el('div');
  heading.append(el('h2', '문자 발송 현황'));
  const refresh = button(heading, '새로고침', load);
  root.replaceChildren(heading, status, content);
  load();

  async function load() {
    refresh.disabled = true;
    status.textContent = '발송 현황을 불러오고 있습니다.';
    try {
      const data = await request('/api/admin-casting-sms?' + new URLSearchParams({callId: call.id}));
      const seen = data.device?.last_seen_at;
      const stale = seen && Date.now() - Date.parse(seen) > 30 * 60 * 1000;
      const device = !seen ? '연결 기록 없음' : stale ? '최근 연결 없음' : states[data.device.state] || '상태 확인 필요';
      const info = el('dl', null, {class: 'sms-dashboard-info'});
      for (const [label, value] of [
        ['자동 발송', data.enabled ? '켜짐' : '꺼짐'],
        ['법인폰', device],
        ['마지막 연결', seen ? time(seen) : '—'],
        ['가장 오래된 대기 건', data.oldestPendingAt ? time(data.oldestPendingAt) : '—'],
      ]) {
        const item = el('div');
        item.append(el('dt', label), el('dd', value));
        info.append(item);
      }

      const table = el('table', null, {class: 'sms-dashboard-table', 'aria-label': '문자 유형별 발송 결과'});
      const head = el('thead'), header = el('tr'), body = el('tbody'), total = el('tr');
      header.append(el('th', '문자 유형', {scope: 'col'}));
      total.append(el('th', '전체', {scope: 'row'}));
      for (const [, label] of statuses) header.append(el('th', label, {scope: 'col'}));
      head.append(header);
      const values = new Map(data.counts.map(row => [row.kind + ':' + row.status, Number(row.count)]));
      for (const [kind, label] of kinds) {
        const row = el('tr');
        row.append(el('th', label, {scope: 'row'}));
        for (const [key] of statuses) row.append(el('td', count(values.get(kind + ':' + key))));
        body.append(row);
      }
      for (const [key] of statuses) total.append(el('td', count(kinds.reduce((n, [kind]) => n + (values.get(kind + ':' + key) || 0), 0))));
      body.append(total);
      table.append(head, body);
      const scroll = el('div', null, {class: 'sms-dashboard-scroll', tabindex: '0', role: 'region', 'aria-label': '문자 발송 건수 표'});
      scroll.append(table);
      const notes = el('p', '발송 요청 성공은 단말의 발송 결과이며 수신 확인과는 별개입니다. 한 건은 한 알림을 뜻합니다.', {class: 'notice'});
      content.replaceChildren(info, scroll, notes);
      if (!data.staffConfigured) content.append(el('p', '운영진 수신번호를 등록하면 새 접수 알림을 보낼 수 있습니다.', {class: 'notice'}));
      status.textContent = (data.lastResultAt ? '마지막 결과 ' + time(data.lastResultAt) + ' · ' : '') + '조회 ' + time(new Date());
    } catch (error) {
      status.textContent = error.message;
    } finally {
      refresh.disabled = false;
    }
  }
}
