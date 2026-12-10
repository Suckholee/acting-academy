import {el,request} from './shared.js';

const change=(now,previous)=>previous===undefined?'—':now>previous?'+'+(now-previous):String(now-previous);

function cumulativeRows(rows){
 let gmailTotal=0,websiteTotal=0;
 return rows.map(row=>{
  gmailTotal+=row.gmail;
  websiteTotal+=row.website;
  return {...row,gmailTotal,websiteTotal};
 });
}

function dailyTable(rows){
 const scroll=el('div',null,{class:'reservation-table-scroll'}),table=el('table'),head=el('thead'),header=el('tr');
 for(const title of ['날짜','Gmail 접수','전일 대비','Gmail 누적','홈페이지 접수','전일 대비','홈페이지 누적','캐스틱 확인 누적'])header.append(el('th',title,{scope:'col'}));
 head.append(header);table.append(head);const body=el('tbody');
 for(let i=rows.length-1;i>=0;i--){
  const r=rows[i],prev=rows[i-1],tr=el('tr');
  for(const cell of [r.date,r.gmail,change(r.gmail,prev?.gmail),r.gmailTotal,r.website,change(r.website,prev?.website),r.websiteTotal,r.castik??'—'])tr.append(el('td',cell));
  body.append(tr);
 }
 table.append(body);scroll.append(table);return scroll;
}

export function rosterTrend(id,expanded=false){
 const title=expanded?'경로별 일일 접수':'일별 접수 추이';
 const panel=el('section',null,{class:expanded?'reservation-card':'roster-trend','aria-label':title});
 const totals=el('p','누적 접수 확인 중…',{class:'channel-totals'}),latest=el('p'),history=el('div'),note=el('p',null,{class:'muted'});
 panel.append(totals,latest);
 if(expanded){panel.append(el('h2',title),history,note);}
 else{const details=el('details');details.append(el('summary',title),history,note);panel.append(details);}
 let lastRead=0,running=false,previous='';
 async function refresh(){
  if(running||Date.now()-lastRead<25000)return;
  running=true;
  try{
   const report=await request('/api/admin-audition-reservations?projectId='+id+'&view=channels');
   const rows=cumulativeRows(report.rows),current=rows[rows.length-1],prior=rows[rows.length-2],castik=[...rows].reverse().find(r=>r.castik!=null);
   const signature=JSON.stringify(rows);
   if(signature!==previous){
    totals.textContent='누적 접수  ·  Gmail '+current.gmailTotal+'건  ·  홈페이지 '+current.websiteTotal+'건  ·  캐스틱 '+(castik?castik.castik+'건 ('+castik.date+' 확인)':'미확인');
    latest.textContent=current.date+' 접수  ·  Gmail '+current.gmail+'건 (전일 대비 '+change(current.gmail,prior?.gmail)+')  ·  홈페이지 '+current.website+'건 (전일 대비 '+change(current.website,prior?.website)+')';
    history.replaceChildren(dailyTable(rows));
    previous=signature;
   }
   const sync=report.mailSync?new Date(report.mailSync).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'확인 전';
   note.textContent='열린 화면은 30초마다 갱신합니다. Gmail은 수집된 지원 대화와 필메 지원 알림을 포함합니다. 자동 수집 '+(report.mailEnabled?'사용':'꺼짐')+' · 마지막 수집 범위 '+sync+' (한국 시간). 홈페이지는 제출일 기준이며 캐스틱은 원본 확인일의 누적입니다.';
   lastRead=Date.now();
  }catch{latest.textContent='접수 현황을 갱신하지 못했습니다. 다음 조회 때 다시 확인합니다.';previous='';}
  finally{running=false;}
 }
 return {id,panel,refresh};
}
