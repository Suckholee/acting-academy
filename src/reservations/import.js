import {el,button,field,request,dialog,status} from './shared.js';
import roster from './roster.cjs';
const API='/api/admin-audition-reservations';
export function importRoster(projectId,reload){
 const d=dialog('외부 지원자 명단 통합'),note=status(d);
 d.append(el('p','캐스틱·구글 드라이브 명단을 붙여넣거나 준비된 명단 파일을 선택하세요. 이름과 휴대전화가 같은 지원자는 합치고, 다른 이름 또는 잘못된 번호는 저장 전에 표시합니다.'));
 d.append(el('p','성별과 두 동의 항목은 원본에서 확인된 값만 가져옵니다. 빈칸은 미확인으로 남으며, 서로 다른 값은 확인 필요로 표시합니다.'));
 const input=field(d,'이름 · 전화번호 · 성별 · 개인정보 동의 · 상담 동의 · 이메일 · 출처','textarea','',{rows:8});
 const file=field(d,'명단 파일 (.csv, .tsv, .json)','file','',{accept:'.csv,.tsv,.json'}),preview=el('div');d.append(preview);
 let rows=[],plan=null,saving=false;
 const save=button(d,'확인된 명단 저장',async()=>{
  if(!plan||saving)return;saving=true;save.disabled=true;check.disabled=true;input.disabled=file.disabled=true;let created=0,merged=0,failed=0;
  try{for(let start=0;start<plan.ready.length;start+=50){const r=await request(API,{action:'import_guests',project_id:projectId,rows:plan.ready.slice(start,start+50)});created+=r.results.filter(x=>x.status==='created').length;merged+=r.results.filter(x=>x.status==='merged').length;failed+=r.review.length+r.results.filter(x=>x.error).length;note.textContent=`${Math.min(start+50,plan.ready.length)} / ${plan.ready.length}명 처리 중`;}
   note.textContent=`신규 ${created}명 · 기존 명단과 통합 ${merged}명 · 추가 확인 ${failed}건. 문자는 아직 발송되지 않았습니다.`;plan=null;await reload();
  }catch(e){note.textContent=e.message+' 다시 미리보기를 하면 이미 저장된 명단은 중복 등록되지 않습니다.';}finally{saving=false;check.disabled=false;input.disabled=file.disabled=false;}
 });save.disabled=true;
 const check=button(d,'중복 확인 · 미리보기',async()=>{check.disabled=true;save.disabled=true;try{
  let text=input.value;if(file.files[0]){if(file.files[0].size>1500000)throw Error('명단 파일은 1.5MB 이내로 선택해주세요.');text=await file.files[0].text();}
  rows=text.trim().startsWith('[')?JSON.parse(text):roster.parseTable(text);
  plan=await request(API,{action:'preview_import',project_id:projectId,rows});
  preview.replaceChildren(el('p',`전체 ${plan.inputCount}행 → 확인된 ${plan.ready.length}명 · 중복 ${plan.duplicates}행 · 확인 필요 ${plan.review.length}행`));
  if(plan.alreadyRegistered)preview.append(el('p',`확인된 명단 중 ${plan.alreadyRegistered}명은 기존 신청자입니다. 기존 예약과 개인 링크를 유지합니다.`));
  for(const row of plan.review.slice(0,100))preview.append(el('p',`${row.row}행 · ${row.name||'이름 없음'} · ${row.phone||'번호 확인 필요'} · ${row.issue}`));
  if(plan.review.length)preview.append(el('p','확인 필요 항목은 이번 저장에서 제외됩니다. 원본을 확인해 이름·휴대전화를 정정한 뒤 다시 가져오세요.'));
  save.disabled=!plan.ready.length;note.textContent='미리보기 완료 · 저장 버튼으로 명단과 개인 링크를 준비합니다.';
 }catch(e){plan=null;note.textContent=e.message;}finally{check.disabled=false;}});
 input.oninput=file.onchange=()=>{plan=null;save.disabled=true;preview.replaceChildren();};
 button(d,'닫기',()=>{if(!saving)d.close();});
}
