(() => {
  const status=document.querySelector('#admin-event-status'),tbody=document.querySelector('#event-records'),search=document.querySelector('#search'),exportButton=document.querySelector('#export'),login=document.querySelector('#login');
  const refreshButton=document.querySelector('#refresh');
  const edition = document.querySelector('#event-edition');
  const initialEdition = 'kim-jung-tae-20270111';
  const sessionTotals=document.querySelector('#session-totals');
  const sms=document.querySelector('#sms-tools'),copy=document.querySelector('#copy-sms'),xlsx=document.querySelector('#export-sms');
  const totals=document.querySelector('#sms-count'),message=document.querySelector('#sms-feedback'),manual=document.querySelector('#sms-manual');
  const table=document.querySelector('table');
  let sessions=[], selected='', visible=[], contacts=[], revision=0;
  function clearCopy(){
    revision++;
    manual.value='';manual.hidden=true;
    message.textContent='';
  }
  function resetRoster(){
    records=[];sessions=[];capacity=null;visible=[];contacts=[];
    tbody.replaceChildren();sessionTotals.replaceChildren();
    sessionTotals.hidden=sms.hidden=true;
    totals.textContent='';clearCopy();
  }
  function signIn(){
    resetRoster();drafts.clear();login.hidden=false;
    throw Error('관리자 로그인이 필요합니다.');
  }
  function sessionPicker(){
    sessionTotals.replaceChildren();
    sessionTotals.hidden=sms.hidden=!sessions.length;
    table.classList.toggle('per-session',!!sessions.length);
    if(!sessions.length)return;
    function option(id,label,detail){
      const button=document.createElement('button'),caption=document.createElement('strong'),info=document.createElement('span');
      button.type='button';button.dataset.session=id;button.disabled=busy;
      button.setAttribute('aria-pressed',String(selected===id));
      caption.textContent=label;info.textContent=detail;
      button.append(caption,info);
      button.addEventListener('click',()=>{
        if(busy)return;
        selected=id;render();
        sessionTotals.querySelector('[data-session="'+id+'"]')?.focus();
      });
      sessionTotals.append(button);
    }
    option('','전체 회차','접수 '+records.length+'건');
    for(const session of sessions){
      const count=records.filter(r=>r.sessionId===session.id).length;
      const left=Math.max(0,session.capacity-count);
      option(session.id,session.label,session.topic+' · '+count+'/'+session.capacity+'명 · '+(left?'잔여 '+left+'석':'마감'));
    }
  }
  function updateButtons(){
    exportButton.disabled=busy||!visible.length;
    copy.disabled=xlsx.disabled=busy||!contacts.length;
    for(const button of sessionTotals.querySelectorAll('button'))button.disabled=busy;
  }
  function updateContacts(){
    clearCopy();contacts=[];
    if(!sessions.length)return;
    if(typeof KjtRoster==='undefined'){
      totals.textContent='문자용 도구를 불러오지 못했습니다. 새로고침해 주세요.';
      return;
    }
    const list=KjtRoster.recipients(visible,sessions);
    contacts=list.contacts;
    const duplicates=visible.length-list.excluded-contacts.length;
    totals.textContent=(sessions.find(s=>s.id===selected)?.label||'전체 회차')+' · 현재 목록 '+visible.length+'건 · 수신번호 '+contacts.length+'개'
      +(duplicates?' · 중복 '+duplicates+'건 제외':'')+(list.excluded?' · 회차·동의·번호 확인 필요 '+list.excluded+'건 제외':'');
  }
  const requestedEdition = new URLSearchParams(window.location.search).get('eventId');
  const selectedEdition = Array.from(edition.options).find(option => option.value === requestedEdition);
  if (selectedEdition) selectedEdition.selected = true;
  const eventId = () => edition.value || initialEdition;
  const endpoint = () => '/api/admin-event-applications?eventId=' + encodeURIComponent(eventId());
  let records=[],busy=false,capacity=null;
  const hasCapacity = () => Number.isInteger(capacity);
  const sessionLabel = (record, order) => hasCapacity() ? (order <= capacity ? '정원 내' : '대기') : record.session || '미입력';
  const drafts=new Map();
  function setBusy(value){
    busy=value;edition.disabled=refreshButton.disabled=search.disabled=value;
    updateButtons();
    for(const button of tbody.querySelectorAll('button'))button.disabled=value;
  }
  const when=value=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
  function render(){
    tbody.replaceChildren();
    sessionPicker();
    document.querySelector('#event-session-heading').textContent = hasCapacity() ? '정원 기준' : '신청 회차';
    const term=search.value.trim().replace(/[ -]/g,'');
    const filtered=records.filter(r=>!selected || r.sessionId===selected)
      .map((record,index)=>({...record,order:index+1}))
      .filter(r=>r.name.replace(/ /g,'').includes(term)||r.phone.replace(/[ -]/g,'').includes(term));
    visible=filtered;
    updateContacts();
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
      const draftKey=r.id+'|'+r.created_at;
      heading.textContent=r.adminNote?'관리자 메모 있음':'관리자 메모';input.maxLength=2000;input.rows=4;input.value=drafts.has(draftKey)?drafts.get(draftKey):(r.adminNote||'');input.setAttribute('aria-label',r.name+' 관리자 메모');input.placeholder='연락 여부, 참석 확인 등을 기록하세요';input.addEventListener('input',()=>drafts.set(draftKey,input.value));save.type='button';save.textContent='메모 저장';save.disabled=busy;feedback.setAttribute('role','status');
      save.addEventListener('click',async()=>{
        if(busy)return;setBusy(true);feedback.textContent='저장 중…';
        try{
          const response=await fetch(endpoint(),{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,createdAt:r.created_at,note:input.value,previousNote:r.adminNote||''})}),data=await response.json();
          if(response.status===401)signIn();
          if(!response.ok)throw Error(data.error||'메모를 저장하지 못했습니다.');
          const record=records.find(item=>item.id===r.id);if(record)record.adminNote=data.adminNote;r.adminNote=data.adminNote;drafts.delete(draftKey);input.value=data.adminNote;heading.textContent=data.adminNote?'관리자 메모 있음':'관리자 메모';feedback.textContent='저장했습니다.';
        }catch(error){(login.hidden?feedback:status).textContent=error.message;}finally{setBusy(false);}
      });
      notes.append(heading,input,save,feedback);actions.append(notes,remove);tr.append(actions);tbody.append(tr);
    }
    if(!filtered.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=10;td.textContent=records.length?'검색 결과가 없습니다.':'아직 접수된 신청이 없습니다.';tr.append(td);tbody.append(tr);}
    status.textContent = `총 ${records.length}${sessions.length?'건':'명'} 접수`
      + (hasCapacity() ? ` · 정원 내 ${Math.min(records.length, capacity)}명 · 대기 ${Math.max(0, records.length - capacity)}명` : '')
      + (sessions.length ? ' · 현재 목록 '+filtered.length+'건' : (term?' · 검색 '+filtered.length+'명':''));
    updateButtons();
  }
  async function deleteRecord(record){
    if(busy||!window.confirm(`${record.name} (${record.phone}) 님의 ${record.session||'특강'} 신청을 삭제하시겠습니까?\n삭제한 신청 정보와 사전조사 답변은 복구할 수 없습니다.`))return;
    setBusy(true);status.textContent='신청자를 삭제하고 있습니다…';
    try{
      const r=await fetch(endpoint(),{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:record.id,createdAt:record.created_at})}),data=await r.json();
      if(r.status===401)signIn();
      if(!r.ok)throw Error(data.error||'신청자를 삭제하지 못했습니다.');
      records=records.filter(item=>item.id!==record.id);render();status.textContent='신청자를 삭제했습니다. '+status.textContent;
    }catch(error){status.textContent=error.message;}
    finally{setBusy(false);}
  }
  async function load(){
    if(busy)return;
    setBusy(true);
    resetRoster();
    document.querySelector('#public-event-link').href = '/events/' + eventId();
    status.textContent='명단을 불러오고 있습니다…';
    try{const r=await fetch(endpoint(),{credentials:'same-origin',cache:'no-store'}),data=await r.json();if(r.status===401)signIn();if(!r.ok)throw Error(data.error||'명단을 불러오지 못했습니다.');records=data.records;capacity=data.capacity;sessions=data.sessions||[];
      if (!sessions.some(s=>s.id===selected))selected='';
      login.hidden=true;render();}
    catch(error){resetRoster();status.textContent=error.message;}
    finally{setBusy(false);}
  }
  edition.addEventListener('change',()=>{selected='';search.value='';drafts.clear();load();});
  search.addEventListener('input',()=>{if(!busy&&login.hidden)render();});
  document.querySelector('#refresh').addEventListener('click',load);
  document.querySelector('#login-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;try{const r=await fetch('/api/admin-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:document.querySelector('#password').value})});const data=await r.json();if(!r.ok)throw Error(data.error||'로그인하지 못했습니다.');document.querySelector('#password').value='';await load();}catch(error){status.textContent=error.message;}finally{button.disabled=false;}});
  function download(content,type,name){
    const url=URL.createObjectURL(new Blob([content],{type}));
    const link=document.createElement('a');link.href=url;
    const range=selected||eventId().slice(-8)+(sessions.length?'_전체회차':'');
    link.download='김정태_무료특강_'+range+(search.value.trim()?'_검색결과':'')+'_'+name;
    link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
  copy.addEventListener('click',async()=>{
    if(busy||!contacts.length)return;
    clearCopy();
    const token=revision, numbers=contacts.map(c=>c.phone).join('\n');
    try{
      await navigator.clipboard.writeText(numbers);
      if(token===revision)message.textContent='수신번호 '+contacts.length+'개를 한 줄에 하나씩 복사했습니다.';
    }catch{
      if(token!==revision)return;
      manual.value=numbers;manual.hidden=false;manual.focus();manual.select();
      message.textContent='아래 선택된 번호를 복사해 주세요.';
    }
  });
  xlsx.addEventListener('click',()=>{
    if(busy||!contacts.length)return;
    clearCopy();
    try{
      download(KjtRoster.workbook(contacts),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','문자용.xlsx');
      message.textContent='수신번호 '+contacts.length+'개를 엑셀 파일로 준비했습니다.';
    }catch{message.textContent='엑셀 파일을 만들지 못했습니다. 수신번호 복사를 이용해 주세요.';}
  });
  exportButton.addEventListener('click',()=>{
    if(busy||!visible.length)return;
    const cell=value=>'"'+String(value).replace(/^\s*[=+@\-]/,"'$&").replace(/"/g,'""')+'"';
    const phone=value=>value.replace(/^(01\d)(\d{3,4})(\d{4})$/,'$1-$2-$3');
    const rows=sessions.length
      ? [['접수 순서','이름','연락처','신청 회차','주제','접수일시','개인정보 수집·이용'],
         ...visible.map(r=>[r.order,r.name,phone(r.phone),r.session,sessions.find(s=>s.id===r.sessionId)?.topic||'',when(r.created_at),r.consent?'동의':'확인 필요'])]
      : [['접수 순서','이름','연락처','연령대','성별','관심 분야','연기 경험','특강 사전 질문','접수일시',hasCapacity()?'정원 기준':'신청 회차'],
         ...visible.map(r=>[r.order,r.name,phone(r.phone),r.survey?.ageGroup||'',r.survey?.gender||'',(r.survey?.interests||[]).join(', '),r.survey?.experience||'',r.survey?.question||'',when(r.created_at),sessionLabel(r,r.order)])];
    download('\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8','신청명단.csv');
  });
  load();
})();
