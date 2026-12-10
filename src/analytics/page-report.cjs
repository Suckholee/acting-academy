const {publicPagePath}=require('./page-model.cjs');
function renderPageReport(result,report,{el,duration}){
 result.append(el('h3','페이지별 방문 · 체류 시간'));
 result.append(el('p','아카데미 소개·교육과정·강사·작품·오디션·블로그를 실제 페이지 주소별로 분리했습니다. 제목을 누르면 해당 페이지가 열립니다. 같은 페이지의 언어별 주소와 .html 주소는 별도 행으로 표시합니다.','kjt-sources-note'));
 if(!report||report.status==='unavailable'||!Array.isArray(report.pages)){result.append(el('p','페이지별 통계를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.','kjt-sources-note'));return;}
 if(report.status==='partial')result.append(el('p','일부 페이지 통계를 불러오지 못했습니다. 확인된 항목만 표시하며 조회 실패를 0으로 바꾸지 않습니다.','kjt-sources-note'));
 if(!report.pages.length){result.append(el('p','선택한 기간에 기록된 공개 페이지 방문이 없습니다.'));return;}
 const tools=el('div',null,'kjt-page-tools'),search=el('input'),sort=el('select'),status=el('p',null,'kjt-sources-note');search.type='search';search.placeholder='페이지 이름 또는 주소 검색';search.setAttribute('aria-label','페이지별 통계 검색');sort.setAttribute('aria-label','페이지별 통계 정렬');
 for(const [value,label]of [['seconds','누적 체류순'],['averageSeconds','평균 체류순'],['pageVisitors','방문자순'],['label','페이지 이름순']]){const option=el('option',label);option.value=value;option.selected=value==='seconds';sort.append(option);}search.value='';tools.append(search,sort);status.setAttribute('role','status');
 const wrap=el('div',null,'kjt-page-table-wrap'),table=el('table',null,'kjt-page-table'),head=el('thead'),tr=el('tr'),body=el('tbody');table.setAttribute('aria-label','개별 페이지 방문과 체류 시간');
 for(const title of ['페이지','방문자','조회 수','체류 측정','평균 체류','누적 체류']){const th=el('th',title);th.scope='col';tr.append(th);}head.append(tr);table.append(head,body);wrap.append(table);result.append(tools,status,wrap);
 const valid=report.pages.filter(page=>publicPagePath(page.path)&&typeof page.label==='string'&&['pageVisitors','pageviews','visitors','seconds','averageSeconds'].every(key=>page[key]===null||Number.isSafeInteger(page[key])&&page[key]>=0));
 if(valid.length!==report.pages.length)throw Error('페이지별 통계 응답을 확인할 수 없습니다.');
 const count=(value,suffix)=>value===null?'조회 불가':value.toLocaleString('ko-KR')+suffix;
 function render(){
  const term=search.value.trim().toLowerCase(),rows=valid.filter(page=>(page.label+' '+page.path).toLowerCase().includes(term));
  rows.sort((a,b)=>sort.value==='label'?a.label.localeCompare(b.label,'ko'):(b[sort.value]??-1)-(a[sort.value]??-1)||a.path.localeCompare(b.path));body.replaceChildren();
  status.textContent='전체 '+valid.length+'개 페이지 중 '+rows.length+'개 표시';
  for(const page of rows){const row=el('tr'),name=el('td'),link=el('a',page.label+' ↗');link.href=page.path;link.target='_blank';link.rel='noopener noreferrer';name.append(link,el('small',page.path));row.append(name,el('td',count(page.pageVisitors,'명')),el('td',count(page.pageviews,'회')),el('td',count(page.visitors,'명')),el('td',duration(page.averageSeconds)),el('td',page.seconds===null?'조회 불가':duration(page.seconds)));body.append(row);}
  if(!rows.length){const row=el('tr'),cell=el('td','검색 결과가 없습니다.');cell.colSpan=6;row.append(cell);body.append(row);}
 }
 search.oninput=render;sort.onchange=render;render();
 result.append(el('p','페이지별 방문자와 체류 측정 인원은 다른 페이지와 겹칠 수 있습니다. 행별 인원을 더해 사이트 전체 방문자로 사용하지 않습니다. 평균은 해당 페이지의 누적 기록 시간 ÷ 체류 측정 인원이며, 미수집 시간은 추정하지 않습니다.','kjt-sources-note'));
}
module.exports={renderPageReport};
