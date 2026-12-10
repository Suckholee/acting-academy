const {sourceName,NAVER_CHANNELS}=require('./source-model.cjs');

function createVisitorSources({fetcher=fetch, initialPeriod='today', onPeriodChange=()=>{}}={}) {
  function el(tag,text,className) { const node=document.createElement(tag);if(text)node.textContent=text;if(className)node.className=className;return node; }
  const element=el('section',null,'kjt-sources-panel');element.setAttribute('aria-label','방문자 유입 경로');element.hidden=true;
  const tools=el('div',null,'kjt-sources-tools'),period=el('select');period.setAttribute('aria-label','유입 경로 조회 기간');
  const selected=['today','7d','30d'].includes(initialPeriod)?initialPeriod:'today';
  for(const[value,title]of[['today','오늘'],['7d','최근 7일'],['30d','최근 30일']]) { const option=el('option',title);option.value=value;option.selected=value===selected;period.append(option); }
  const refresh=el('button','새로고침');refresh.type='button';refresh.setAttribute('aria-label','유입 경로 새로고침');
  const state=el('p','불러오는 중…','kjt-sources-state');state.setAttribute('role','status');
  const result=el('div',null,'kjt-sources-result');tools.append(period,refresh);
  element.append(tools,state,result,
    el('p','직접 방문·확인 불가는 주소 직접 입력, 즐겨찾기, 일부 앱·메신저 등에서 출처 정보가 전달되지 않은 방문을 포함합니다.','kjt-sources-note'),
    el('p','위 표의 ChatGPT·Gemini는 전달된 출처 주소 기준입니다. 답변에 등장한 횟수·검색 횟수가 아니며, 출처가 전달되지 않은 방문은 확인할 수 없습니다.','kjt-sources-note'),
    el('p','네이버는 검색·블로그·카페별로 나눠 표시합니다. 네이버 전체는 중복 제거한 값이므로 세부 방문자 수를 더한 값과 다를 수 있습니다. 여러 경로를 이용한 방문자는 각각에 포함됩니다.','kjt-sources-note'));
  let active=false,version=0,timer=null,lastLabel=null;
  function schedule(){clearTimeout(timer);if(active)timer=setTimeout(()=>{if(document.hidden)schedule();else load();},3600000);}
  async function load(){
    if(!active)return;const current=++version,selected=period.value;clearTimeout(timer);refresh.disabled=true;
    state.textContent='유입 경로를 불러오는 중…';
    try{
      const response=await fetcher('/api/admin-visitor-sources?period='+selected,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
      const data=await response.json();if(current!==version||!active)return;
      if(!response.ok)throw Error(data.error||'유입 경로를 불러오지 못했습니다.');
      if(!Array.isArray(data.sources)||data.period!==selected)throw Error('유입 경로 응답을 확인할 수 없습니다.');
      const time=new Date(data.updatedAt).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
      result.replaceChildren();state.textContent=(data.stale?'갱신 지연 · 이전 집계 · ':'')+(data.demo?'미리보기 예시 · ':'')+data.from+' ~ '+data.through+' · 한국 시간 · '+time+' 기준';
      lastLabel=state.textContent;if(!data.sources.length){result.append(el('p','선택한 기간에 집계된 방문이 없습니다.'));return;}
      const table=el('table'),head=el('thead'),headRow=el('tr'),body=el('tbody');
      for(const title of['유입 경로','방문자','조회 수']){const th=el('th',title);th.scope='col';headRow.append(th);}head.append(headRow);
      for(const source of data.sources){
        if(typeof source.hostname!=='string'||![source.visitors,source.pageviews].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('유입 경로 응답을 확인할 수 없습니다.');
        const row=el('tr'),name=el('td'),title=sourceName(source.hostname);name.append(el('strong',title));
        if(source.grouped)name.append(el('small','관련 주소 통합'));else if(source.hostname&&title!==source.hostname&&title!=='기타 경로')name.append(el('small',source.hostname));
        row.append(name,el('td',source.visitors.toLocaleString('ko-KR')+'명'),el('td',source.pageviews.toLocaleString('ko-KR')+'회'));body.append(row);
      }
      table.append(head,body);result.append(table);
      const breakdown=el('section',null,'kjt-naver-breakdown');breakdown.setAttribute('aria-label','네이버 세부 유입');breakdown.append(el('h3','네이버 검색 · 블로그 · 카페'));
      const detail=el('table');detail.setAttribute('aria-label','네이버 서비스별 방문자와 조회 수');const dh=el('thead'),hr=el('tr'),db=el('tbody');
      for(const title of ['유입 경로','방문자','조회 수']){const th=el('th',title);th.scope='col';hr.append(th);}dh.append(hr);
      for(const channel of NAVER_CHANNELS){const item=data.naverChannels?.find(row=>row.key===channel.key),row=el('tr');row.append(el('td',channel.name));for(const [key,unit]of [['visitors','명'],['pageviews','회']])row.append(el('td',Number.isSafeInteger(item?.[key])&&item[key]>=0?item[key].toLocaleString('ko-KR')+unit:'조회 불가'));db.append(row);}
      detail.append(dh,db);breakdown.append(detail,el('p','검색·블로그·카페는 전달된 출처 주소로 구분합니다. 네이버 메인·단축 링크처럼 서비스를 특정할 수 없는 주소는 기타·확인 불가로 표시합니다. 검색어와 개별 게시글은 확인할 수 없습니다.','kjt-sources-note'));result.append(breakdown);
      result.append(el('h3','AI 링크 표시로 확인된 추가 유입'));
      const aiTable=el('table');aiTable.setAttribute('aria-label','AI 링크 표시 유입');const ah=el('thead'),ar=el('tr'),ab=el('tbody');for(const text of ['AI 서비스','방문자','진입 횟수']){const th=el('th',text);th.scope='col';ar.append(th);}ah.append(ar);
      for(const [key,label]of [['chatgpt','ChatGPT'],['gemini','Gemini']]){const item=data.aiTagEntries?.find(row=>row.key===key),row=el('tr');row.append(el('td',label));for(const [field,unit]of [['visitors','명'],['count','회']])row.append(el('td',Number.isSafeInteger(item?.[field])&&item[field]>=0?item[field].toLocaleString('ko-KR')+unit:'조회 불가'));ab.append(row);}aiTable.append(ah,ab);result.append(aiTable,el('p','AI 출처 주소가 없지만 링크에 AI 서비스 표시가 있는 진입을 별도로 기록합니다. 2026.11.17 도입 이후부터 집계하며, 같은 링크를 다시 열거나 새로고침하면 횟수가 늘 수 있습니다. 위 출처 표와 방문자가 겹칠 수 있어 인원을 합산하지 않습니다. 링크 표시도 출처 주소도 없으면 식별할 수 없습니다.','kjt-sources-note'));
    }catch(error){if(current===version&&active)state.textContent=error.message+(lastLabel?' · 마지막 정상 집계: '+lastLabel:'');}
    finally{if(current===version){refresh.disabled=false;schedule();}}
  }
  period.onchange=()=>{result.replaceChildren();lastLabel=null;onPeriodChange(period.value);load();};refresh.onclick=load;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&active)load();});
  return {element,setActive(value){if(active===value)return;active=value;version++;element.hidden=!value;clearTimeout(timer);if(value)load();else{result.replaceChildren();lastLabel=null;state.textContent='불러오는 중…';}}};
}
module.exports={createVisitorSources};
