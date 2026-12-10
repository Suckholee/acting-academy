import {el,button,request} from '../operations/ui.js';
import {dialog} from './reference-ui.js';
const {loadPrintRows,printDocument}=require('./print.cjs');

export async function printApplicants(call,filters) {
 const snapshot={...filters};
 let active=true;
 const modal=dialog('신청자 명단 인쇄',{onClose:()=>{active=false;}});
 modal.dialog.classList.add('applicant-print-dialog');
 const status=el('p','조회 조건에 맞는 전체 명단을 준비하고 있습니다…',{role:'status'});
 modal.body.append(status);
 try {
  const rows=await loadPrintRows(offset=>request('/api/admin-casting?'+new URLSearchParams({callId:call.id,...snapshot,offset})),{
   isActive:()=>active,
   onProgress:(loaded,total)=>{status.textContent=`인쇄할 명단을 준비하고 있습니다… ${loaded} / ${total}명`;}
  });
  if(!active||!rows)return;
  if(!rows.length){status.textContent='조회 조건에 맞는 신청자가 없습니다.';return;}
  status.textContent=`총 ${rows.length}명 · 상담 동의 여부와 현장 확인란이 포함됩니다.`;
  const actions=el('div',null,{class:'actions'}),frame=el('iframe',null,{title:'신청자 명단 인쇄 미리보기',sandbox:'allow-same-origin allow-modals'});
  frame.style.cssText='display:block;width:100%;height:60vh;border:1px solid #d5d9df;margin-top:16px;background:white';
  const print=button(actions,'인쇄하기',()=>{
   try{frame.contentWindow.focus();frame.contentWindow.print();}
   catch{status.textContent='인쇄 창을 열지 못했습니다. 브라우저의 인쇄 권한을 확인한 뒤 다시 눌러주세요.';}
  });
  print.className='primary';print.disabled=true;
  button(actions,'닫기',modal.close);
  frame.addEventListener('load',()=>{if(active)print.disabled=false;},{once:true});
  frame.srcdoc=printDocument(call.document.title,rows,snapshot);
  modal.body.append(actions,frame);
 }catch(error){if(active)status.textContent=error.message;}
}
