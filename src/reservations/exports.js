import {el,button,field,request,dialog,status,day} from './shared.js';
import {masterCsv,masterDocument,attendanceCsv,attendanceDocument,fieldSheet} from './exports.cjs';
function download(text,filename){const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=el('a',null,{href:url,download:filename});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export async function exportMaster(projectId){const d=dialog('통합 명단 · 현장 출석 확인'),note=status(d,'최신 전체 명단을 불러오고 있습니다.');button(d,'닫기',()=>d.close());try{
 const data=await request('/api/admin-audition-reservations?projectId='+projectId);if(!d.isConnected)return;
 note.textContent=`전체 ${data.guests.length}명 · 캐스틱·홈페이지·Gmail 지원자의 현장 도착을 체크하는 명단입니다. 미예약자와 동의 미확인자도 포함됩니다. 외부 명단의 신규 신청은 먼저 가져오기를 완료해주세요.`;
 const label=el('label','정렬'),sort=el('select',null,{'aria-label':'통합 명단 정렬'});sort.append(el('option','예약 시간순',{value:'schedule'}),el('option','이름순',{value:'name'}));label.append(sort);d.append(label);
 const actions=el('div',null,{class:'reservation-actions'}),frame=el('iframe',null,{title:'통합 출석 확인 명단 인쇄 미리보기',sandbox:'allow-same-origin allow-modals'});frame.style.cssText='display:block;width:100%;height:58vh;border:1px solid #ddd;margin-top:16px;background:white';
 const options=()=>({sort:sort.value});
 const print=button(actions,'인쇄 · PDF 저장',()=>{try{frame.contentWindow.focus();frame.contentWindow.print();}catch{note.textContent='인쇄 창을 열지 못했습니다. 브라우저 인쇄 권한을 확인해주세요.';}},{class:'primary'});print.disabled=true;
 button(actions,'엑셀용 CSV 다운로드',()=>download(masterCsv(data,options()),'오디션-통합출석확인.csv'));
 frame.addEventListener('load',()=>{print.disabled=false;});const render=()=>{print.disabled=true;frame.srcdoc=masterDocument(data,options());};sort.onchange=render;d.append(actions,frame);d.style.width='min(1200px,calc(100% - 24px))';render();
 }catch(e){note.textContent=e.message;}}
export async function exportAttendance(projectId,format='combined'){
 const title={combined:'시간대별 현장 명단',waiting:'오디션 대기자 체크 명단',judging:'시간대별 오디션 평가지'}[format];
 const d=dialog(title),note=status(d,'최신 예약 명단을 불러오고 있습니다.');button(d,'닫기',()=>d.close());try{
 const data=await request('/api/admin-audition-reservations?projectId='+projectId);if(!d.isConnected)return;
 const total=data.guests.filter(g=>g.slot_id).length;
 note.textContent=`예약 ${total}명 · 날짜·시간순으로, 같은 시간대 안에서는 예약 순서로 표시합니다.`;
 const label=el('label','출력 날짜'),date=el('select',null,{'aria-label':'출력 날짜'});date.append(el('option','전체 날짜',{value:''}));for(const value of [...new Set(data.slots.map(s=>day(s.starts_at)))].sort())date.append(el('option',value,{value}));label.append(date);d.append(label);
 const empty=field(d,'빈 시간대·빈자리도 포함 (현장 기입용)','checkbox');empty.checked=total===0;
 const actions=el('div',null,{class:'reservation-actions'}),frame=el('iframe',null,{title:title+' 인쇄 미리보기',sandbox:'allow-same-origin allow-modals'});frame.style.cssText='display:block;width:100%;height:58vh;border:1px solid #ddd;margin-top:16px;background:white';
 const options=()=>({date:date.value,includeEmpty:empty.checked,format});
 const print=button(actions,'인쇄 · PDF 저장',()=>{try{frame.contentWindow.focus();frame.contentWindow.print();}catch{note.textContent='인쇄 창을 열지 못했습니다. 브라우저 인쇄 권한을 확인해주세요.';}},{class:'primary'});print.disabled=true;
 if(format==='combined')button(actions,'현장 명단 CSV',()=>download(attendanceCsv(data,options()),'오디션-현장명단'+(date.value?'-'+date.value:'')+'.csv'));
 frame.addEventListener('load',()=>{print.disabled=false;});const render=()=>{print.disabled=true;frame.srcdoc=format==='combined'?attendanceDocument(data,options()):fieldSheet(data,options());};date.onchange=empty.onchange=render;d.append(actions,frame);d.style.width='min(1200px,calc(100% - 24px))';render();
 }catch(e){note.textContent=e.message;}}
