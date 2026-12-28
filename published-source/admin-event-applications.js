(() => {
  const status=document.querySelector('#admin-event-status'),tbody=document.querySelector('#event-records'),search=document.querySelector('#search'),exportButton=document.querySelector('#export'),login=document.querySelector('#login');
  const refreshButton=document.querySelector('#refresh');
  const edition = document.querySelector('#event-edition');
  const initialEdition = 'kim-jung-tae-20270111';
  const sessionTotals=document.querySelector('#session-totals');
  let sessions=[];
  const requestedEdition = new URLSearchParams(window.location.search).get('eventId');
  const selectedEdition = Array.from(edition.options).find(option => option.value === requestedEdition);
  if (selectedEdition) selectedEdition.selected = true;
  const eventId = () => edition.value || initialEdition;
  const endpoint = () => '/api/admin-event-applications?eventId=' + encodeURIComponent(eventId());
  let records=[],busy=false,capacity=null;
  const hasCapacity = () => Number.isInteger(capacity);
  const sessionLabel = (record, order) => hasCapacity() ? (order <= capacity ? '정원 내' : '대기') : record.session || '미입력';
  const drafts=new Map();
  function setBusy(value){busy=value;edition.disabled=value;refreshButton.disabled=value;exportButton.disabled=value||!records.length;for(const button of tbody.querySelectorAll('button'))button.disabled=value;}
  const when=value=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
  function render(){
    tbody.replaceChildren();
    sessionTotals.hidden=!sessions.length;
    sessionTotals.textContent=sessions.map(s=>s.label+' · '+s.topic+' ('+records.filter(r=>r.session===s.label).length+'/'+s.capacity+'명)').join('　/　');
    document.querySelector('#event-session-heading').textContent = hasCapacity() ? '정원 기준' : '신청 회차';
    const term=search.value.trim().replace(/[ -]/g,'');
    const filtered=records.map((record,index)=>({...record,order:index+1})).filter(r=>r.name.includes(term)||r.phone.includes(term));
    for(const r of filtered){
      const tr=document.createElement('tr'),survey=r.survey||{};
      for(const text of [r.order,r.name,r.phone,survey.ageGroup||'미입력',survey.gender||'미입력',(survey.interests||[]).join(', ')||'미입력']){
        const td=document.createElement('td');
        if(text===r.phone){const a=document.createElement('a');a.href='tel:'+r.phone;a.textContent=r.phone;td.append(a);}else td.textContent=String(text);
        tr.append(td);
      }
      const surveyCell=document.createElement('td'),details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='답변 보기';details.append(summary);
      for(const [label,value] of [['연기 경험',survey.experience||'미입력'],['특강 사전 질문',survey.question||'작성한 질문이 없습니다.']]){const p=document.createElement('p'),strong=document.createElement('strong'),answer=document.createElement('span');strong.textContent=label;answer.textContent=value;p.append(strong,answer);details.append(p);}
      surveyCell.append(details);tr.append(surveyCell);
      for(const text of [when(r.created_at),sessionLabel(r, r.order)]){const td=document.createElement('td');td.textContent=text;tr.append(td);}
      const actions=document.createElement('td'),remove=document.createElement('button');actions.className='record-actions';remove.type='button';remove.className='delete-record';remove.textContent='삭제';remove.setAttribute('aria-label',r.name+' 신청 삭제');remove.disabled=busy;remove.addEventListener('click',()=>deleteRecord(r));const notes=document.createElement('details'),heading=document.createElement('summary'),input=document.createElement('textarea'),save=document.createElement('button'),feedback=document.createElement('span');
      heading.textContent=r.adminNote?'관리자 메모 있음':'관리자 메모';input.maxLength=2000;input.rows=4;input.value=drafts.has(r.id)?drafts.get(r.id):(r.adminNote||'');input.setAttribute('aria-label',r.name+' 관리자 메모');input.placeholder='연락 여부, 참석 확인 등을 기록하세요';input.addEventListener('input',()=>drafts.set(r.id,input.value));save.type='button';save.textContent='메모 저장';save.disabled=busy;feedback.setAttribute('role','status');
      save.addEventListener('click',async()=>{
        if(busy)return;setBusy(true);feedback.textContent='저장 중…';
        try{
          const response=await fetch(endpoint(),{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,createdAt:r.created_at,note:input.value,previousNote:r.adminNote||''})}),data=await response.json();
          if(!response.ok)throw Error(data.error||'메모를 저장하지 못했습니다.');
          const record=records.find(item=>item.id===r.id);if(record)record.adminNote=data.adminNote;r.adminNote=data.adminNote;drafts.delete(r.id);input.value=data.adminNote;heading.textContent=data.adminNote?'관리자 메모 있음':'관리자 메모';feedback.textContent='저장했습니다.';
        }catch(error){feedback.textContent=error.message;}finally{setBusy(false);}
      });
      notes.append(heading,input,save,feedback);actions.append(notes,remove);tr.append(actions);tbody.append(tr);
    }
    if(!filtered.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=10;td.textContent=records.length?'검색 결과가 없습니다.':'아직 접수된 신청이 없습니다.';tr.append(td);tbody.append(tr);}
    status.textContent = `총 ${records.length}${sessions.length?'건':'명'} 접수`
      + (hasCapacity() ? ` · 정원 내 ${Math.min(records.length, capacity)}명 · 대기 ${Math.max(0, records.length - capacity)}명` : '')
      + (term ? ` · 검색 ${filtered.length}명` : '');
    exportButton.disabled=busy||!records.length;
  }
  async function deleteRecord(record){
    if(busy||!window.confirm(`${record.name} (${record.phone}) 님의 특강 신청을 삭제하시겠습니까?\n삭제한 신청 정보와 사전조사 답변은 복구할 수 없습니다.`))return;
    setBusy(true);status.textContent='신청자를 삭제하고 있습니다…';
    try{
      const r=await fetch(endpoint(),{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:record.id,createdAt:record.created_at})}),data=await r.json();
      if(r.status===401){records=[];tbody.replaceChildren();login.hidden=false;throw Error('관리자 로그인이 필요합니다.');}
      if(!r.ok)throw Error(data.error||'신청자를 삭제하지 못했습니다.');
      records=records.filter(item=>item.id!==record.id);render();status.textContent='신청자를 삭제했습니다. '+status.textContent;
    }catch(error){status.textContent=error.message;}
    finally{setBusy(false);}
  }
  async function load(){
    if(busy)return;
    setBusy(true);
    sessionTotals.hidden=true;
    sessions=[];
    document.querySelector('#public-event-link').href = '/events/' + eventId();
    status.textContent='명단을 불러오고 있습니다…';
    try{const r=await fetch(endpoint(),{credentials:'same-origin',cache:'no-store'}),data=await r.json();if(r.status===401){records=[];tbody.replaceChildren();login.hidden=false;throw Error('관리자 로그인이 필요합니다.');}if(!r.ok)throw Error(data.error||'명단을 불러오지 못했습니다.');records=data.records;capacity=data.capacity;sessions=data.sessions||[];login.hidden=true;render();}
    catch(error){records=[];tbody.replaceChildren();status.textContent=error.message;}
    finally{setBusy(false);}
  }
  edition.addEventListener('change', load);
  search.addEventListener('input',render);
  document.querySelector('#refresh').addEventListener('click',load);
  document.querySelector('#login-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;try{const r=await fetch('/api/admin-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:document.querySelector('#password').value})});const data=await r.json();if(!r.ok)throw Error(data.error||'로그인하지 못했습니다.');document.querySelector('#password').value='';await load();}catch(error){status.textContent=error.message;}finally{button.disabled=false;}});
  exportButton.addEventListener('click',()=>{
    const cell=value=>'"'+String(value).replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
    const rows=[['접수 순서','이름','연락처','연령대','성별','관심 분야','연기 경험','특강 사전 질문','접수일시',hasCapacity()?'정원 기준':'신청 회차'],...records.map((r,i)=>[i+1,r.name,r.phone,r.survey?.ageGroup||'',r.survey?.gender||'',(r.survey?.interests||[]).join(', '),r.survey?.experience||'',r.survey?.question||'',when(r.created_at),sessionLabel(r, i + 1)])];
    const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='김정태_무료특강_' + eventId().slice(-8) + '_신청명단.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  load();
})();
