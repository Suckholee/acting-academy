import {el,request} from '../operations/ui.js';
const root=document.querySelector('#article-stats-root');
const initial=new URLSearchParams(location.search);
let period=['today','7d','30d'].includes(initial.get('period'))?initial.get('period'):'7d',selected=initial.get('articleId')||'',generation=0,timer;
const number=value=>Number.isFinite(value)?value.toLocaleString('ko-KR'):'—';
const count=(value,unit)=>Number.isFinite(value)?number(value)+unit:'—';
const seconds=value=>value===null||value===undefined?'—':value>=60?Math.floor(value/60)+'분 '+value%60+'초':value+'초';
const percent=value=>Number.isFinite(value)?(value*100).toFixed(1)+'%':'—';
const date=value=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const external=(label,href)=>el('a',label,{href,target:'_blank',rel:'noopener noreferrer'});
const intro=el('header',null,{class:'article-stats-heading'});
intro.append(el('h1','게시글 성과'));
const controls=el('div',null,{class:'article-stats-controls'}),label=el('label','조회 기간'),select=el('select',null,{'aria-label':'게시글 통계 조회 기간'});
for(const [value,text]of [['today','오늘'],['7d','최근 7일'],['30d','최근 30일']])select.append(el('option',text,{value}));select.value=period;label.append(select);
const refresh=el('button','새로고침',{type:'button'}),status=el('p','통계를 불러오고 있습니다.',{role:'status',class:'article-stats-status'});
controls.append(label,refresh,external('공개 글 목록 ↗','/journal'));
const content=el('div');root.replaceChildren(intro,controls,status,content);
function url(){const q=new URLSearchParams({period});if(selected)q.set('articleId',selected);history.replaceState(null,'','/admin/article-stats?'+q);}
select.onchange=()=>{period=select.value;selected='';url();content.replaceChildren();load();};refresh.onclick=()=>load();
function metric(label,value,note){const box=el('article',null,{class:'article-metric',title:note,'aria-label':label+' '+value+' · '+note});box.append(el('h3',label),el('strong',value));return box;}
function panel(title,description){const box=el('section',null,{class:'article-stats-panel'});box.append(el('h2',title));if(description)box.append(el('p',description,{class:'article-muted'}));return box;}
function table(headings){const wrap=el('div',null,{class:'article-table-wrap',tabindex:'0','aria-label':'가로로 스크롤할 수 있는 통계 표'}),t=el('table'),head=el('thead'),row=el('tr'),body=el('tbody');for(const h of headings)row.append(el('th',h,{scope:'col'}));head.append(row);t.append(head,body);wrap.append(t);return{wrap,body};}
function cell(row,text){row.append(el('td',text));}
function show(data){
 content.replaceChildren();controls.querySelector('.article-filter')?.remove();
 const notice=el('details',null,{class:'article-stats-notice'});notice.append(el('summary','집계 기준'));
 notice.append(el('strong','방문·읽기 측정 시작일: '+new Date(data.enabledAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})),el('p','이전 방문 기록은 수집되지 않았습니다. 도입일은 배포 이후의 기록만 포함하며 선택 기간 중 측정 시작 이후의 기록만 표시합니다. 조회수에는 재방문·새로고침이 포함됩니다. 광고 차단 등으로 일부 기록이 누락될 수 있습니다.'));
 if(data.trafficStatus!=='available'||data.readingStatus!=='available')content.append(el('p','일부 방문·읽기 통계를 불러오지 못했습니다. 확인할 수 없는 항목은 —로 표시합니다.',{role:'status'}));
 content.append(notice);
 const search=el('details',null,{class:'article-search-details'});search.open=data.search.status==='connected';search.append(el('summary',data.search.status==='connected'?'Google 검색 실적':'검색 통계 · 연결 상태 확인'));
 const searchLinks=el('div',null,{class:'article-links'});searchLinks.append(external('Google 검색 실적 ↗','https://search.google.com/search-console/performance/search-analytics?resource_id='+encodeURIComponent('https://www.kactstar.com/')),external('네이버 검색 관리 ↗','https://searchadvisor.naver.com/console/board'));search.append(searchLinks);
 if(data.search.status!=='connected')search.append(el('p',data.search.message||'검색 통계를 확인할 수 없습니다.',{class:'article-connection'}));
 else{
  search.append(el('p',`Google 기준 기간 ${data.search.from} ~ ${data.search.through} · 미국 태평양 시간 · 최근 날짜는 집계 중일 수 있습니다.`,{class:'article-muted'}));
  const withSearch=data.articles.filter(a=>a.search),impressions=withSearch.reduce((n,a)=>n+a.search.impressions,0),clicks=withSearch.reduce((n,a)=>n+a.search.clicks,0);
  const metrics=el('div',null,{class:'article-metrics'});metrics.append(metric('검색 노출',withSearch.length?number(impressions)+'회':'—','검색 결과에 글이 표시된 횟수'),metric('검색 클릭',withSearch.length?number(clicks)+'회':'—','Google 검색에서 글을 클릭한 횟수'),metric('검색 클릭률',withSearch.length?percent(impressions?clicks/impressions:0):'—','클릭 ÷ 노출'));search.append(metrics);
  if(!withSearch.length)search.append(el('p','선택한 기간에 반환된 게시글 검색 기록이 없습니다. 검색 미등록이나 미노출로 단정할 수 없습니다.'));
 }
 search.append(el('p','네이버 유입은 아래 방문 경로에 포함됩니다. 네이버 검색 노출수는 Google 수치에 포함하지 않으며 네이버 검색 관리에서 확인합니다.',{class:'article-muted'}));content.append(search);
 if(selected&&data.articles[0])showArticle(data,data.articles[0]);else showList(data);
 const help=panel('지표를 읽는 방법');
 help.append(el('p','방문자는 익명 식별 기준이며 실제 사람 수와 다를 수 있습니다. 글별 방문자를 합쳐 전체 고유 방문자로 표시하지 않습니다. 이름·연락처·회원 계정과 연결하지 않습니다.'),el('p','읽기 측정은 본문이 보이는 동안만 진행합니다. 숨겨진 탭·본문 밖 화면·60초 이상 활동 없는 시간은 제외합니다. 본문 도달은 스크롤 위치이며 완독을 보증하지 않습니다. 평균 시간은 측정된 열람 1회당 활성 시간입니다.'),el('p','30초·60초 읽기, 본문 도달, 상담 클릭은 열람 1회에 한 번 기록합니다. 상담 클릭은 신청 완료가 아닙니다. 통계는 최대 1시간 간격으로 갱신되며 제공처의 집계 지연이 추가될 수 있습니다.'));notice.append(help);
}
function showList(data){
 const box=panel('글별 방문과 읽기',data.from+' ~ '+data.through+' · 한국 시간');
 const filterLabel=el('label','글 제목 검색',{class:'article-filter'}),filter=el('input',null,{type:'search',placeholder:'확인할 글 제목', 'aria-label':'글 제목 검색'});filterLabel.append(filter);controls.insertBefore(filterLabel,refresh);
 const {wrap,body}=table(['게시글','검색 노출','검색 클릭','방문자','조회수','평균 읽기 시간','30초 이상','본문 끝 도달','상담 클릭']);
 function rows(){body.replaceChildren();for(const a of data.articles.filter(a=>a.title.toLowerCase().includes(filter.value.toLowerCase()))){const tr=el('tr'),title=el('td'),b=el('button',a.title,{type:'button',class:'article-title-button'});b.onclick=()=>{selected=a.id;url();content.replaceChildren();load();};title.append(b,el('small','게시 '+new Date(a.publishedAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})));tr.append(title);cell(tr,number(a.search?.impressions));cell(tr,number(a.search?.clicks));cell(tr,number(a.traffic?.visitors));cell(tr,number(a.traffic?.pageviews));cell(tr,seconds(a.reading?.averageSeconds));cell(tr,number(a.reading?.read30));cell(tr,number(a.reading?.depth100));cell(tr,number(a.reading?.consults));body.append(tr);}if(!body.children.length){const tr=el('tr');tr.append(el('td','조건에 맞는 공개 게시글이 없습니다.',{colspan:9}));body.append(tr);}}
 filter.oninput=rows;rows();box.append(wrap,el('p','—는 미연결·조회 불가·검색 기록 없음 또는 평균을 계산할 열람 없음입니다. 0은 해당 수집 기간에 기록된 횟수가 없다는 뜻입니다.',{class:'article-muted'}));content.append(box);
}
function showArticle(data,a){
 const box=panel(a.title),back=el('button','← 전체 게시글',{type:'button'});back.onclick=()=>{selected='';url();content.replaceChildren();load();};const links=el('div',null,{class:'article-links'});links.append(back,external('게시글 열기 ↗',a.path));box.append(links);
 const r=a.reading,metrics=el('div',null,{class:'article-metrics'});metrics.append(metric('방문자',count(a.traffic?.visitors,'명'),'선택 기간의 익명 방문자'),metric('조회수',count(a.traffic?.pageviews,'회'),'반복 조회 포함'),metric('평균 읽기 시간',seconds(r?.averageSeconds),'측정된 열람 1회당'),metric('30초 이상 읽기',count(r?.read30,'회'),'활성 시간 기준'),metric('60초 이상 읽기',count(r?.read60,'회'),'활성 시간 기준'),metric('상담 버튼 클릭',count(r?.consults,'회'),'신청 완료와 구분'));box.append(metrics);
 box.append(el('p','방문 기간 '+data.from+' ~ '+data.through+' · 한국 시간 · 읽기 측정 열람 '+number(r?.opens)+'회',{class:'article-muted'}));
 const depth=el('div',null,{class:'article-depth'});for(const level of [25,50,75,100]){const count=r?.['depth'+level],ratio=r?.opens?count/r.opens:null,row=el('div',null,{class:'article-depth-row'});row.append(el('span',level===100?'본문 끝':level+'% 지점'),el('meter',null,{min:0,max:1,value:Math.min(1,ratio||0),'aria-label':level+'% 본문 도달률'}),el('strong',percent(ratio)),el('small',number(count)+'회'));depth.append(row);}box.append(el('h3','03 · 본문을 어디까지 봤나요?'),depth,el('p','읽기 측정 열람 대비 해당 지점까지 화면이 도달한 비율입니다. 빠르게 스크롤한 경우도 포함됩니다.',{class:'article-muted'}));content.append(box);
 const split=el('div',null,{class:'article-stats-split'}),sources=panel('방문 경로','어디에서 이 글로 들어왔는지 확인합니다.');
 if(data.sources===null)sources.append(el('p','유입 경로를 불러오지 못했습니다.'));else if(!data.sources.length)sources.append(el('p','아직 기록된 유입 경로가 없습니다.'));else{const {wrap,body}=table(['유입 경로','방문자','조회수']);for(const s of data.sources){const row=el('tr');cell(row,s.hostname||'직접 방문 · 확인 불가');cell(row,number(s.visitors));cell(row,number(s.pageviews));body.append(row);}sources.append(wrap);}sources.append(el('p','직접 방문에는 출처 정보를 전달하지 않는 앱·메신저도 포함됩니다.',{class:'article-muted'}));
 const keywords=panel('Google 검색어','이 글이 검색 결과에 나타난 검색어입니다.');
 if(data.keywords?.status!=='connected')keywords.append(el('p',data.keywords?.message||'검색어를 확인할 수 없습니다.'));else if(!data.keywords.rows.length)keywords.append(el('p','제공된 검색어 기록이 없습니다. 일부 검색어는 개인정보 보호 등의 이유로 제공되지 않습니다.'));else{const {wrap,body}=table(['검색어','노출','클릭','평균 순위']);for(const q of data.keywords.rows){const row=el('tr');cell(row,q.query);cell(row,number(q.impressions));cell(row,number(q.clicks));cell(row,q.position.toFixed(1));body.append(row);}keywords.append(wrap,el('p','클릭순 상위 20개 · 검색어별 합계는 전체 검색 수치와 다를 수 있습니다.',{class:'article-muted'}));}split.append(sources,keywords);content.append(split);
}
async function load(){
 clearTimeout(timer);const version=++generation;refresh.disabled=true;status.textContent='통계를 불러오고 있습니다.';
 const q=new URLSearchParams({period});if(selected)q.set('articleId',selected);
 try{const data=await request('/api/admin-article-stats?'+q);if(version!==generation)return;show(data);status.textContent=(data.stale?'갱신 지연 · 이전 통계 · ':'')+date(data.updatedAt)+' 기준 · 최대 1시간마다 갱신';}
 catch(error){if(version!==generation)return;status.textContent=error.message;}
 finally{if(version===generation){refresh.disabled=false;timer=setTimeout(()=>{if(!document.hidden)load();},3600000);}}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
load();
