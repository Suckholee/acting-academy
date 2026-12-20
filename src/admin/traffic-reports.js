import {button,el,request} from '../operations/ui.js';
const fmt=(v,unit='')=>v==null?'—':v.toLocaleString('ko-KR')+unit;
const dayAt=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const kst=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
const clock=stamp=>new Date(stamp).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const short=day=>day.slice(5).replace('-','.')+' '+['일','월','화','수','목','금','토'][new Date(day).getUTCDay()];
const avg=r=>r?.visitors?(r.views/r.visitors).toFixed(2)+'회':'—';
const block=cls=>el('div',null,{class:'tr-'+cls});
function delta(a,b){
 if(a==null||b==null)return '비교 자료 없음';
 if(a===b)return '변동 없음';
 return (b?Math.abs((a-b)*100/b).toFixed(1)+'%':a+'')+(a>b?' 증가':' 감소');
}
function paint(root,r){
 const head=block('head'),date=r.days===1?r.day:r.from+' – '+r.day;
 head.append(el('h2',date),el('span',r.live?'오늘 '+clock(r.until)+'까지 집계 중':r.saved?'보관 완료':r.partial?'일부 미집계':'보관 대기'));
 root.append(head);
 if(r.partial||(!r.saved&&!r.live))root.append(el('p',r.partial?'일부 통계를 가져오지 못했습니다. 미집계 항목은 —로 표시합니다. 새로고침하면 다시 조회합니다.':'보관에 실패했습니다. 현재 조회 결과만 표시합니다. 새로고침해 다시 시도하세요.',{role:'alert'}));
 const prev=r.previous;
 const e=r.engagement,sec=e?.measured?Math.round(e.seconds/e.measured):null;
 const data=[
  ['방문자',fmt(r.visitors,'명'),delta(r.visitors,prev?.visitors)],
  ['페이지 조회',fmt(r.views,'회'),delta(r.views,prev?.views)],
  ['방문자당 조회',avg(r),'직전 '+avg(prev)],
  ['평균 활동 시간',sec==null?'—':Math.floor(sec/60)+'분 '+sec%60+'초',fmt(e?.measured,'명')+' 측정']
 ];
 const cards=block('cards');
 for(const [label,value,note] of data){
  const item=block('card');item.append(el('span',label),el('strong',value),el('small',note));cards.append(item);
 }
 root.append(cards);
 const compare=dayAt(r.from,-r.days)+(r.days===3?' ~ '+dayAt(r.from,-1):'')+(r.live?' '+clock(r.until)+'까지':'');
 root.append(el('p','비교 기간  '+compare+'  ·  한국 시간 기준  ·  생성 '+new Date(Date.parse(r.generated)+32400000).toISOString().slice(0,10).replaceAll('-','.')+' '+clock(r.generated),{class:'tr-note'}));
 if(r.daily.length){
  const daily=block('daily');
  for(const d of r.daily){
   const line=block('row');line.append(el('b',short(d.date)),el('span',fmt(d.visitors,'명')),el('span',fmt(d.views,'회')),el('span','1인당 '+avg(d)));daily.append(line);
  }
  root.append(daily,el('p','날짜별 방문자는 중복될 수 있어 기간 전체 방문자 수와 다를 수 있습니다.',{class:'tr-note'}));
 }
 const metrics=block('metrics');
 for(const [label,value] of [['블로그 열람',fmt(e?.articles,'명')],['AI 태그 유입',fmt(e?.ai,'건')],['한국어 상담 페이지',fmt(r.apply,'명')],['온라인 수강 신청',fmt(r.applications,'건')],...(r.bounce!=null?[['이탈률',r.bounce+'%']]:[])]){
  const item=block('metric');item.append(el('span',label),el('b',value));metrics.append(item);
 }
 root.append(metrics);
 const panels=block('panels');
 for(const [title,items,isSource] of [['유입 경로',r.sources,true],['많이 본 페이지',r.pages,false]]){
  const panel=block('panel');panels.append(panel);panel.append(el('h3',title));
  if(!items?.length){panel.append(el('p',items?'기록이 없습니다.':'조회하지 못했습니다.'));continue;}
  const sum=items.reduce((total,i)=>total+i.visitors,0);
  for(const i of items.slice(0,8)){
   const row=block('rank'),name=el('span',i.name);
   if(isSource&&i.host!==i.name)name.append(el('small',i.host));
   const value=isSource?(sum?Math.round(100*i.visitors/sum)+'%':'—'):fmt(i.views,'회');
   const bar=el('i');bar.style.width=100*i.visitors/Math.max(1,items[0].visitors)+'%';
   row.append(name,el('b',fmt(i.visitors,'명')),el('span',value),bar);panel.append(row);
  }
 }
 root.append(panels,el('p','유입 비중은 확인된 출처별 방문자 합계 기준입니다. 경로와 페이지별 방문자가 겹칠 수 있습니다. 평균 활동 시간은 측정 화면에 머문 시간 기준이며, 상담 페이지 방문과 신청 접수는 별도로 집계합니다.',{class:'tr-note'}));
}
export function renderReports(root){
 const params=new URLSearchParams(location.search);
 const box=block('report'),toolbar=block('toolbar'),dates=block('dates'),content=block('content');
 let today=kst(),days=params.get('days')==='3'?3:1,seq=0;
 const date=el('input',null,{type:'date','aria-label':'보고서 마지막 날짜',max:today,min:'2026-10-29'});
 date.value=params.get('date')||dayAt(today,-1);
 if(!date.value||date.value>today)date.value=dayAt(today,-1);
 const select=(value,n=days)=>{date.value=value;days=n;load();};
 const one=button(toolbar,'하루',()=>select(date.value,1));
 const three=button(toolbar,'3일',()=>select(date.value,3));
 toolbar.append(date);date.onchange=()=>{if(date.value&&date.validity.valid)load();};
 button(toolbar,'어제',()=>select(dayAt(today,-1)));
 button(toolbar,'오늘',()=>select(today));
 button(toolbar,'새로고침',()=>load());
 const print=button(toolbar,'인쇄 · PDF 저장',()=>window.print());
 const historyList=el('select',null,{'aria-label':'보관된 보고서 선택'});
 historyList.onchange=()=>{if(historyList.value)select(historyList.value);};
 const heading=block('title');heading.append(el('h1','홈페이지 유입 보고서'),el('a','상세 방문 통계 ↗',{href:'/admin/visitor-sources'}));
 const tools=block('tools');tools.append(toolbar,historyList);
 box.append(heading,el('p','매일 오전 7시 전날까지의 하루 · 3일 보고서를 보관합니다. 날짜를 선택하면 해당 날짜까지의 결과를 볼 수 있습니다.',{class:'tr-intro'}),tools,dates,content);
 root.replaceChildren(box);
 async function load(){
  const id=++seq,day=date.value;
  if(!day)return;
  print.disabled=true;
  one.setAttribute('aria-pressed',days===1);three.setAttribute('aria-pressed',days===3);
  dates.replaceChildren();
  for(let i=0;i<7;i++){
   const end=dayAt(today,-i);
   const b=button(dates,short(end),()=>select(end));
   if(end===day)b.setAttribute('aria-current','date');
  }
  const query=new URLSearchParams({date:day,days});
  history.replaceState(null,'','/admin/traffic-reports?'+query);
  content.replaceChildren(el('p','보고서를 불러오고 있습니다…',{role:'status'}));
  historyList.replaceChildren(el('option','보관함',{value:''}));
  try{
   const result=await request('/api/admin-traffic-reports?'+query);
   if(seq!==id)return;
   today=result.today;date.max=today;
   historyList.replaceChildren(el('option',result.dates===null?'보관함 연결 확인 필요':'보관함 · 최근 '+result.dates.length+'개',{value:''}));
   for(const d of result.dates||[])historyList.append(el('option',d,{value:d}));
   content.replaceChildren();paint(content,result.report);print.disabled=false;
   document.title='김정태 배우아카데미 유입 보고서 '+day+' ('+days+'일)';
  }catch(err){
   if(seq!==id)return;
   content.replaceChildren(el('p',err.message,{role:'alert'}),el('a','관리자 로그인 확인',{href:'/admin?next='+encodeURIComponent(location.pathname+location.search)}));
  }
 }
 load();
}
