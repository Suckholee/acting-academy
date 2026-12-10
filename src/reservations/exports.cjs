const {consentLabel,genderLabel,sourceLabel}=require('./roster-details.cjs');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const timeFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
const day=value=>dateFormat.format(new Date(value)),time=value=>timeFormat.format(new Date(value));
const period=s=>time(s.starts_at)+'–'+time(s.ends_at);
function csvCell(value){let s=String(value??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;if(/^0\d+$/.test(s))s="\t"+s;return '"'+s.replaceAll('"','""')+'"';}
function csv(rows){return '\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');}
function masterRows({guests,slots},{sort='name'}={}){
 const times=new Map(slots.map(s=>[s.id,s]));
 return [...guests].sort((a,b)=>{
  if(sort==='schedule'){
   const first=times.get(a.slot_id),second=times.get(b.slot_id);
   if(Boolean(first)!==Boolean(second))return first?-1:1;
   if(first&&second){const difference=Date.parse(first.starts_at)-Date.parse(second.starts_at);if(difference)return difference;}
  }
  return a.name.localeCompare(b.name,'ko')||a.phone.localeCompare(b.phone)||String(a.id).localeCompare(String(b.id));
 });
}
function masterCsv(data,options){
 const {slots}=data;
 const times=new Map(slots.map(s=>[s.id,s]));
 return csv([['순번','이름','전화번호','개인정보 수집·이용 동의','상담 동의','성별','생년월일·출생연도','이메일','접수 경로','예약 날짜','예약 시간','확인 상태','원본 출처','출석 확인','도착 시각','현장 메모'],...masterRows(data,options).map((g,i)=>{
  const slot=times.get(g.slot_id);
  return [i+1,g.name,g.phone,consentLabel(g.privacy_consent),consentLabel(g.consultation_consent),genderLabel(g.gender),g.birth_date||g.birth_year||'',g.email,sourceLabel(g),slot?day(slot.starts_at):'',slot?period(slot):'미예약',g.intake_held?'확인 보류':g.revoked?'링크 중지':'',g.sources?.join(' / ')||'','','',''];
 })]);
}
function masterDocument(data,options={}){
 const times=new Map(data.slots.map(s=>[s.id,s])),rows=masterRows(data,options);
 const body=rows.map((g,index)=>{
  const slot=times.get(g.slot_id),state=g.intake_held?'확인 보류':g.revoked?'링크 중지':'';
  return `<tr><td>${index+1}</td><td class="name">${escape(g.name)}</td><td>${escape(genderLabel(g.gender))}</td><td>${escape(g.phone)}</td><td>${escape(consentLabel(g.privacy_consent))}</td><td>${escape(consentLabel(g.consultation_consent))}</td><td>${escape(sourceLabel(g))}</td><td>${slot?escape(day(slot.starts_at)+' '+period(slot)):'미예약'}</td><td class="check">□</td><td></td><td>${escape(state)}</td></tr>`;
 }).join('');
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>오디션 통합 출석 확인 명단</title><style>@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font:12px/1.5 Arial,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;padding:20px;color:#111;background:white}h1{font-size:22px;margin:0 0 6px}h2{font-size:16px;margin:0 0 8px}p{font-size:11px;margin:0 0 10px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #888;text-align:center;padding:8px 4px;height:36px;overflow-wrap:anywhere}thead th{background:#eee;font-size:11px}.name{font-weight:600}.check{font-size:19px}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}@media print{body{padding:0;font-size:9pt}th,td{height:9mm;padding:5px 3px}h1{font-size:16pt}}</style></head><body><h1>오디션 통합 출석 확인 명단</h1><h2>${escape(data.project.title)}</h2><p>전체 ${rows.length}명 · ${options.sort==='schedule'?'예약 시간순 · 미예약자는 뒤에 표시':'이름순'} · 출력 준비 ${escape(new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))}</p><p>동의 항목은 제출 원본의 기록입니다. 현장에 도착한 분만 출석 확인에 표시하고 도착 시각을 적어주세요. 미예약·미동의·미확인 지원자도 전체 명단에 포함됩니다.</p><table><colgroup>${[4,9,5,12,9,7,11,15,6,8,14].map(width=>`<col style="width:${width}%">`).join('')}</colgroup><thead><tr>${['#','이름','성별','전화번호','개인정보 동의 기록','상담 동의 기록','접수 경로','예약 날짜·시간','출석 확인','도착 시각','현장 메모'].map(title=>`<th scope="col">${title}</th>`).join('')}</tr></thead><tbody>${body||'<tr><td colspan="11">등록된 신청자가 없습니다.</td></tr>'}</tbody></table></body></html>`;
}
function attendanceGroups({guests,slots},{date='',includeEmpty=false}={}){
 const bySlot=new Map();
 for(const g of guests){if(!g.slot_id)continue;const group=bySlot.get(g.slot_id)||[];group.push(g);bySlot.set(g.slot_id,group);}
 return [...slots].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)).filter(s=>(!date||day(s.starts_at)===date)&&(bySlot.has(s.id)||(includeEmpty&&s.enabled))).map(s=>({slot:s,date:day(s.starts_at),people:(bySlot.get(s.id)||[]).sort((a,b)=>(a.booked_at||a.created_at||'').localeCompare(b.booked_at||b.created_at||'')||a.name.localeCompare(b.name,'ko')),blank:includeEmpty}));
}
function attendanceCsv(data,options){
 const rows=[['날짜','시간대','순번','이름','성별','생년월일·출생연도','전화번호','출석','심사 1','심사 2','심사 3','심사 4','심사 5','메모']];
 for(const group of attendanceGroups(data,options)){
  const count=group.blank?Math.max(group.people.length,group.slot.capacity):group.people.length;
  for(let i=0;i<count;i++){const g=group.people[i];rows.push([group.date,period(group.slot),i+1,g?.name||'',g?genderLabel(g.gender):'',g?.birth_date||g?.birth_year||'',g?.phone||'','','','','','','',g?.intake_held?'확인 보류':'']);}
 }
 return csv(rows);
}
function attendanceDocument(data,options={}){
 const groups=attendanceGroups(data,options),dates=[...new Set(groups.map(g=>g.date))];
 const sections=dates.map(date=>{
  const todays=groups.filter(g=>g.date===date);
  let number=0;
  const rows=todays.map(group=>{
   const count=group.blank?Math.max(group.people.length,group.slot.capacity):group.people.length;
   return '<tbody>'+Array.from({length:count},(_,i)=>{
    const g=group.people[i];number++;
    return '<tr>'+(i===0?`<th class="slot" scope="rowgroup" rowspan="${count}">${escape(period(group.slot))}<small>${group.people.length} / ${group.slot.capacity}명</small></th>`:'')+`<td>${number}</td><td class="name">${escape(g?.name)}</td><td>${g?escape(genderLabel(g.gender)):''}</td><td>${escape(g?.birth_date||g?.birth_year)}</td><td>${escape(g?.phone)}</td><td></td>${'<td></td>'.repeat(5)}<td>${g?.intake_held?'확인 보류':''}</td></tr>`;
   }).join('')+'</tbody>';
  }).join('');
  return `<section><h1>오디션 현장 명단</h1><h2>${escape(data.project.title)} · ${escape(date)}</h2><p>예약 ${todays.reduce((n,g)=>n+g.people.length,0)}명 · ${escape(data.project.location||'')} · 출력 준비 ${escape(new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))}</p><table><colgroup><col style="width:12%"><col style="width:4%"><col style="width:9%"><col style="width:6%"><col style="width:11%"><col style="width:14%"><col style="width:5%">${'<col style="width:5%">'.repeat(5)}<col style="width:14%"></colgroup><thead><tr>${['시간대','#','이름','성별','생년월일','전화번호','출석','1','2','3','4','5','메모'].map(s=>`<th scope="col">${s}</th>`).join('')}</tr></thead>${rows}</table></section>`;
 }).join('');
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>오디션 현장 명단</title><style>@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font:12px/1.4 Arial,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;padding:20px;color:#111;background:white}h1{font-size:22px;margin:0 0 6px}h2{font-size:16px;margin:0 0 8px}p{font-size:11px;margin:0 0 14px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #888;text-align:center;padding:8px 4px;height:32px;overflow-wrap:anywhere}thead th{background:#eee;font-size:11px}.slot{background:#fff2a8;font-size:12px}.slot small{display:block;font-size:10px;font-weight:400;margin-top:5px}.name{font-weight:600}tbody,tr{break-inside:avoid;page-break-inside:avoid}thead{display:table-header-group}section{break-before:page}section:first-child{break-before:auto}@media print{body{padding:0;font-size:10pt}th,td{height:8mm;padding:5px 3px}h1{font-size:16pt}}</style></head><body>${sections||'<h1>예약된 신청자가 없습니다.</h1><p>빈 시간대 포함을 선택하면 현장 기입용 양식을 출력할 수 있습니다.</p>'}</body></html>`;
}
function fieldSheet(data,options) {
 const judging=options.format==='judging';
 const title=judging?'시간대별 오디션 평가지':'오디션 대기자 체크 명단';
 const scores=[1,2,3,4,5];
 const labels=judging?['순번','이름','년생','성별','학원상담 신청자']:['순번','이름','생년월일','전화번호','도착 확인','상담동의'];
 const header=labels.map(name=>`<th scope="col">${name}</th>`).join('')+
  (judging?'<th scope="colgroup" colspan="5">점수평가</th><th scope="col">기타 심사기록</th>':'');
 const widths=judging?[5,11,7,7,13,4,4,4,4,4,37]:[7,17,18,23,14,21];
 const groups=attendanceGroups(data,options);
 const sections=groups.map(({slot,date,people,blank})=>{
  const count=blank?Math.max(people.length,slot.capacity):people.length;
  const rows=Array.from({length:count},(_,index)=>{
   const g=people[index];
   const birth=g?.birth_date||(g?.birth_year?g.birth_year+'년':'');
   const year=g?.birth_date?.slice(0,4)||g?.birth_year||'';
   const fields=judging
    ?[index+1,g?.name,year,g?genderLabel(g.gender):'','',...scores,'']
    :[index+1,g?.name,birth,g?.phone,'□',''];
   return '<tr>'+fields.map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>';
  }).join('');
  return `<section><h1>${title}</h1><p>${escape(data.project.title)} · ${date} · <b>${period(slot)}</b> · 예약 ${people.length}명</p>${judging?'<p>심사위원 ____________________</p>':''}<table><colgroup>${widths.map(width=>`<col style="width:${width}%">`).join('')}</colgroup><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table></section>`;
 }).join('');
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${title}</title><style>
 @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:14px/1.45 Arial,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#161616;background:white;margin:16px}h1{font-size:20px;margin:0 0 5px}p{margin:0 0 10px}section{margin:0 0 24px;break-inside:avoid}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #777;text-align:center;padding:4px;overflow-wrap:anywhere}td{height:${judging?'22mm':'9mm'}}thead{display:table-header-group}tr{break-inside:avoid}@media print{body{margin:0}section{margin:0 0 8mm}${judging?'section+section{break-before:page}':''}}
 </style></head><body>${sections||'<h1>'+title+'</h1><p>선택한 날짜에 예약자가 없습니다. 빈 시간대를 포함하면 현장 기입용 양식을 출력할 수 있습니다.</p>'}</body></html>`;
}
module.exports={masterCsv,masterDocument,attendanceCsv,attendanceGroups,attendanceDocument,fieldSheet};
