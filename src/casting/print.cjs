const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function loadPrintRows(fetchPage, {isActive = () => true, onProgress = () => {}} = {}) {
 const rows = [], ids = new Set();
 let total;
 while (isActive()) {
  const page = await fetchPage(rows.length);
  if (!isActive()) return null;
  if (!Number.isInteger(page.total) || page.total < 0 || !Array.isArray(page.applications)) throw Error('명단을 불러오지 못했습니다. 다시 시도해주세요.');
  if (total !== undefined && page.total !== total) throw Error('준비 중 신청자 명단이 변경되었습니다. 닫고 다시 인쇄해주세요.');
  total = page.total;
  for (const row of page.applications) {
   if (!row.id || ids.has(row.id)) throw Error('준비 중 신청자 명단이 변경되었습니다. 닫고 다시 인쇄해주세요.');
   ids.add(row.id);
   const a = row.answers || {};
   rows.push({name:a.name || '', roles:Array.isArray(a.roles) ? a.roles : [], birthYear:a.birthYear || '', phone:a.phone || '', consultationConsent:a.consultationConsent===true});
  }
  if (rows.length > total || (!page.applications.length && rows.length < total)) throw Error('전체 명단을 불러오지 못했습니다. 닫고 다시 시도해주세요.');
  onProgress(rows.length, total);
  if (rows.length === total) return rows;
 }
 return null;
}

function printDocument(title, rows, filters = {}) {
 const conditions = [filters.role && '배역: '+filters.role, filters.status && '상태: '+filters.status, filters.q && '검색: '+filters.q, filters.consultation && '상담 동의: '+(filters.consultation === 'agreed' ? '동의' : '미동의')].filter(Boolean).join(' · ') || '전체 지원자';
 const date = new Date().toLocaleString('ko-KR', {timeZone:'Asia/Seoul'});
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>오디션 신청자 명단</title><style>
 @page{size:A4 portrait;margin:14mm}
 *{box-sizing:border-box}body{margin:0;padding:24px;font:13px/1.55 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#111;background:white}
 h1{font-size:22px;margin:0 0 6px}h2{font-size:15px;font-weight:600;margin:0 0 12px;overflow-wrap:anywhere}.meta{font-size:11px;color:#444;margin:4px 0;overflow-wrap:anywhere}
 table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:18px}th,td{border:1px solid #aaa;padding:10px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{font-size:12px;background:#f2f3f5;font-weight:700}td:nth-child(1),th:nth-child(1),td:nth-child(3),th:nth-child(3),td:nth-child(n+6),th:nth-child(n+6){text-align:center}.role{display:block}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}
 @media print{body{padding:0;font-size:10pt}h1{font-size:17pt}h2{font-size:12pt}th,td{padding:8px 6px}thead{display:table-header-group}}
 </style></head><body><h1>오디션 신청자 명단</h1><h2>${escape(title)}</h2><p class="meta">${escape(conditions)} · 총 ${rows.length}명</p><p class="meta">출력 준비: ${escape(date)} (한국 시간)</p><table><colgroup><col style="width:7%"><col style="width:13%"><col style="width:11%"><col style="width:18%"><col style="width:30%"><col style="width:11%"><col style="width:10%"></colgroup><thead><tr><th scope="col">순번</th><th scope="col">이름</th><th scope="col">출생연도</th><th scope="col">연락처</th><th scope="col">지원 배역</th><th scope="col">상담 동의</th><th scope="col">현장 확인</th></tr></thead><tbody>${rows.map((a,index)=>`<tr><td>${index+1}</td><td>${escape(a.name)}</td><td>${escape(a.birthYear)}</td><td>${escape(a.phone)}</td><td>${a.roles.map(r=>`<span class="role">${escape(r)}</span>`).join('')}</td><td>${a.consultationConsent?'동의':'미동의'}</td><td></td></tr>`).join('')}</tbody></table></body></html>`;
}
module.exports = {loadPrintRows, printDocument};
