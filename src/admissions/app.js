const {birthDateToday}=require('../enrollment/model.cjs');
const {STAGES}=require('./model.cjs');
const calendar=require('./calendar.cjs');
const courseOptions=require('../../content/courses.json');
const root=document.querySelector('#admissions-root');
const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text)n.textContent=text;for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};
async function request(url,options={}){const r=await fetch(url,{credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...options.headers}});const data=await r.json();if(!r.ok)throw Error(data.error||'요청을 완료하지 못했습니다.');return data;}
const day=calendar.key;
const time=value=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
let records=[],view='list',calendarMode='week',filter='전체',completionFilter='active',search='',date=day(new Date()),ready=false,page=1,pageSize=25,sortKey='created_at',sortDirection=-1;
const columnFilters={name:'',phone:'',birth_date:'',course:'',counselor:'',created_at:'',status:''};
const header=el('header');const brand=el('strong','KJT · 관리자');const modes=el('nav',null,{'aria-label':'관리 모드'});modes.append(el('a','UI변경',{href:'/?admin=1'}),el('a','상담관리',{href:'/admin/admissions','aria-current':'page'}),el('a','무료특강 명단',{href:'/admin/event-applications'}));header.append(brand,modes,el('a','오디션 예약',{href:'/admin/audition-reservations'}),el('a','상담실',{href:'/admin/consultation'}),el('a','회원 관리',{href:'/admin/members'}));root.append(header);
let deleting=false,loadVersion=0;
const feedback=el('p','',{class:'admissions-feedback',role:'status','aria-live':'polite'});root.append(feedback);
const body=el('section',null,{class:'workspace'});root.append(body);
async function load(){if(deleting)return;const version=++loadVersion;try{const data=await request('/api/admin-inquiries');if(version!==loadVersion)return;records=data.records;ready=data.scheduleReady;feedback.textContent='';render();}catch(error){if(version===loadVersion)body.replaceChildren(el('p',error.message));}}
async function deleteRecord(record,dialog){
 if(deleting||!window.confirm(`${record.name} (${record.phone}) 님의 상담신청을 삭제하시겠습니까?\n신청 정보·상담 메모·예약 일정이 함께 삭제되며 복구할 수 없습니다.`))return;
 deleting=true;loadVersion++;
 const controls=[...root.querySelectorAll('button,input,select'),...(dialog?dialog.querySelectorAll('button,input,select,textarea'):[])].map(control=>[control,control.disabled]);
 for(const [control]of controls)control.disabled=true;
 const status=dialog?.querySelector('.delete-status')||feedback;status.textContent='상담신청을 삭제하고 있습니다…';
 try{
  await request('/api/admin-inquiries',{method:'DELETE',body:JSON.stringify({id:record.id})});
  records=records.filter(item=>item.id!==record.id);dialog?.close();render();feedback.textContent='상담신청을 삭제했습니다.';
 }catch(error){status.textContent=error.message;}finally{deleting=false;for(const [control,disabled]of controls)control.disabled=disabled;}
}
function deleteButton(record,dialog){const button=el('button',dialog?'상담신청 삭제':'삭제',{type:'button',class:'delete-record','aria-label':record.name+' 상담신청 삭제'});button.onclick=()=>deleteRecord(record,dialog);return button;}
function resetPage(){page=1;render();}
function liveFilter(field,update){field.oninput=()=>{const value=field.value,label=field.getAttribute('aria-label'),position=field.selectionStart,scrollLeft=document.querySelector('.table-scroll')?.scrollLeft||0;update(value);page=1;render();const scroller=document.querySelector('.table-scroll');if(scroller)scroller.scrollLeft=scrollLeft;const replacement=[...document.querySelectorAll('[aria-label]')].find(n=>n.getAttribute('aria-label')===label);replacement?.focus({preventScroll:true});if(position!==null&&replacement?.setSelectionRange)replacement.setSelectionRange(position,position);};}
function callLink(record,text=record.phone){return el('a',text,{href:'tel:'+String(record.phone||'').replace(/[^0-9+]/g,''),class:'call-link','aria-label':record.name+'에게 전화 걸기'});}
function columnValue(record,key){if(key==='course')return (record.courses||[]).join(', ');if(key==='counselor')return record.counselor||'임도윤 실장';if(key==='created_at')return day(new Date(record.created_at));return String(record[key]||'');}
function matchesCompletion(record){return completionFilter==='all'||Boolean(record.consultation_completed)===(completionFilter==='completed');}
function completionCheckbox(record){
 const label=el('label',null,{class:'consultation-completion'});
 const box=el('input',null,{type:'checkbox','aria-label':record.name+' 상담 완료'});
 box.checked=Boolean(record.consultation_completed);
 box.onchange=async()=>{
  const completed=box.checked;
  box.disabled=true;
  try{
   const data=await request('/api/admin-inquiries',{method:'PATCH',body:JSON.stringify({action:'completion',id:record.id,completed})});
   Object.assign(record,data.record);render();
   feedback.textContent=completed?'상담 완료로 표시했습니다.':'진행 중 목록으로 되돌렸습니다.';
  }catch(error){box.checked=Boolean(record.consultation_completed);feedback.textContent=error.message;}
  finally{box.disabled=false;}
 };
 label.append(box,document.createTextNode('상담 완료'));
 return label;
}
function filteredRecords(){return records.filter(r=>matchesCompletion(r)&&(filter==='전체'||r.status===filter)&&[r.name,r.phone,...r.courses].join(' ').includes(search)&&Object.entries(columnFilters).every(([key,value])=>columnValue(r,key).toLowerCase().includes(value.toLowerCase()))).sort((a,b)=>(sortKey==='created_at'?a.created_at:columnValue(a,sortKey)).localeCompare(sortKey==='created_at'?b.created_at:columnValue(b,sortKey),'ko')*sortDirection||a.id.localeCompare(b.id));}
function render(){body.replaceChildren();const title=el('div',null,{class:'page-title'});const heading=el('div');heading.append(el('h1','상담 신청'));title.append(heading);body.append(title);
 if(!ready)body.append(el('p','상담 단계·예약 시간표를 사용하려면 데이터베이스 연결 업데이트가 필요합니다. 신청 명단은 확인할 수 있습니다.',{class:'warning',role:'status'}));
 const completionTabs=el('div',null,{class:'view-switch consultation-completion-tabs','aria-label':'상담 완료 여부'});
 for(const [key,name] of [['active','진행 중'],['completed','상담 완료'],['all','전체 상담']]){
  const count=records.filter(record=>key==='all'||Boolean(record.consultation_completed)===(key==='completed')).length;
  const tab=el('button',name+' '+count+'명',{type:'button','aria-pressed':String(completionFilter===key)});
  tab.onclick=()=>{completionFilter=key;filter='전체';columnFilters.status='';resetPage();};
  completionTabs.append(tab);
 }
 body.append(completionTabs);
 const scoped=records.filter(matchesCompletion);
 const stats=el('div',null,{class:'stats','aria-label':'진행 상태별 조회'});for(const stage of ['전체',...STAGES]){const button=el('button',null,{type:'button','aria-pressed':String(filter===stage)});button.append(el('span',stage==='전체'?'전체 단계':stage),el('b',String(stage==='전체'?scoped.length:scoped.filter(r=>r.status===stage).length)));button.onclick=()=>{filter=stage;resetPage();};stats.append(button);}body.append(stats);
 const tools=el('div',null,{class:'tools'}),switcher=el('div',null,{class:'view-switch','aria-label':'명단 보기 방식'});for(const [id,label]of [['list','리스트형'],['calendar','타임테이블형']]){const button=el('button',label,{type:'button','aria-pressed':String(view===id)});button.onclick=()=>{view=id;render();};switcher.append(button);}tools.append(switcher);
 const input=el('input',null,{type:'search',placeholder:'이름·연락처·과정 통합 검색','aria-label':'상담자 검색'});input.value=search;liveFilter(input,value=>{search=value;});
 const clear=el('button','필터 초기화',{type:'button',class:'secondary'});clear.onclick=()=>{filter='전체';search='';for(const key of Object.keys(columnFilters))columnFilters[key]='';resetPage();};const refresh=el('button','↻ 새로고침',{type:'button',class:'refresh'});refresh.onclick=load;tools.append(input,clear,refresh);body.append(tools);
 const filtered=filteredRecords();if(view==='calendar')renderCalendar(filtered);else renderRegister(filtered);
}
function renderRegister(filtered){
 const shell=el('div',null,{class:'register'}),bar=el('div',null,{class:'register-bar'});bar.append(el('strong','상담 신청 통합 관리대장'),el('span',`총 ${records.length}명 중 ${filtered.length}명 조회`));shell.append(bar);
 const viewport=el('div',null,{class:'table-scroll',tabindex:'0','aria-label':'상담 명단 표'}),table=el('table',null,{class:'data-grid'}),thead=el('thead'),filterRow=el('tr',null,{class:'column-filters'}),headingRow=el('tr');
 const columns=[['number','No.'],['id','상담번호'],['name','이름'],['phone','연락처'],['course','희망 과정'],['purpose','수강 목적'],['counselor','담당자'],['created_at','신청일'],['appointment','상담 예정일'],['status','진행 상태'],['birth_date','생년월일'],['action','상담 관리']];
 for(const [key,title]of columns){const td=el('td');if(Object.hasOwn(columnFilters,key)){let field;if(key==='status'){field=el('select',null,{'aria-label':'진행 상태 필터'});field.append(el('option','전체 상태',{value:''}));for(const stage of STAGES)field.append(el('option',stage,{value:stage}));}else field=el('input',null,{type:key==='created_at'||key==='birth_date'?'date':'search',placeholder:title+' 검색','aria-label':title+' 필터'});field.value=columnFilters[key];if(field.tagName==='INPUT'&&field.type==='search')liveFilter(field,value=>{columnFilters[key]=value;});else field.onchange=()=>{columnFilters[key]=field.value;resetPage();};td.append(field);}else if(key==='number')td.append(el('span','필터'));filterRow.append(td);
 const th=el('th',null,{scope:'col'});if(['name','phone','course','counselor','created_at','status','birth_date'].includes(key)){th.setAttribute('aria-sort',sortKey===key?(sortDirection===1?'ascending':'descending'):'none');const button=el('button',title+(sortKey===key?(sortDirection===1?' ↑':' ↓'):' ↕'),{type:'button'});button.onclick=()=>{sortDirection=sortKey===key?-sortDirection:1;sortKey=key;resetPage();};th.append(button);}else th.textContent=title;headingRow.append(th);}
 thead.append(filterRow,headingRow);table.append(thead);const tbody=el('tbody');const pages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.min(page,pages);
 filtered.slice((page-1)*pageSize,page*pageSize).forEach((record,index)=>{const tr=el('tr');const nameButton=el('button',record.name,{type:'button',class:'name-link'});nameButton.onclick=()=>edit(record);const nameCell=el('div',null,{class:'name-cell'});const mobileCall=callLink(record,'☎ 전화 걸기');mobileCall.classList.add('mobile-call');nameCell.append(nameButton,mobileCall);const stage=el('span',record.status,{class:'status-badge stage-'+STAGES.indexOf(record.status)});const open=el('button','상담 관리 →',{type:'button',class:'open-record','aria-label':record.name+' 상담 관리'});open.onclick=()=>edit(record);const actions=el('div',null,{class:'record-actions'});actions.append(completionCheckbox(record),open,deleteButton(record));
 const values=[String((page-1)*pageSize+index+1),record.id.slice(0,8).toUpperCase(),nameCell,callLink(record),(record.courses||[]).join(', '),(record.purposes||[]).join(', '),record.counselor||'임도윤 실장',day(new Date(record.created_at)),record.startsAt?day(new Date(record.startsAt))+' '+time(record.startsAt)+'~'+time(record.endsAt):'일정 미정',stage,record.birth_date||'—',actions];for(const value of values){const td=el('td');if(typeof value==='string')td.textContent=value;else td.append(value);tr.append(td);}tbody.append(tr);});
 if(!filtered.length){const tr=el('tr'),td=el('td','조건에 맞는 상담자가 없습니다.',{colspan:String(columns.length),class:'empty'});tr.append(td);tbody.append(tr);}table.append(tbody);viewport.append(table);shell.append(viewport);
 const footer=el('div',null,{class:'grid-footer'}),size=el('select',null,{'aria-label':'페이지당 표시 인원'});for(const n of [25,50,100])size.append(el('option',n+'명씩 보기',{value:String(n)}));size.value=String(pageSize);size.onchange=()=>{pageSize=Number(size.value);resetPage();};const prev=el('button','이전',{type:'button'}),next=el('button','다음',{type:'button'});prev.disabled=page===1;next.disabled=page===pages;prev.onclick=()=>{page--;render();};next.onclick=()=>{page++;render();};footer.append(size,el('span',`${page} / ${pages} 페이지`),prev,next);shell.append(footer);body.append(shell);
}

function eventButton(record){const button=el('button',null,{type:'button',class:'calendar-event stage-'+STAGES.indexOf(record.status),'aria-label':`${record.name} · ${day(record.startsAt)} ${time(record.startsAt)}~${time(record.endsAt)} · ${record.counselor||'임도윤 실장'} · ${record.status}`});button.append(el('strong',record.name),el('span',time(record.startsAt)+'~'+time(record.endsAt)),el('small',(record.counselor||'임도윤 실장')+' · '+record.status));button.onclick=()=>edit(record);return button;}
function renderCalendar(filtered){
 const p=calendar.period(date,calendarMode),appointments=filtered.filter(r=>calendar.intersects(r,p.start,p.end)).sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
 const toolbar=el('div',null,{class:'calendar-toolbar'}),modes=el('div',null,{class:'view-switch','aria-label':'시간표 기간'});
 for(const [mode,title]of [['day','일간'],['week','주간'],['month','월간']]){const button=el('button',title,{type:'button','aria-pressed':String(calendarMode===mode)});button.onclick=()=>{calendarMode=mode;render();};modes.append(button);}
 const navigation=el('div',null,{class:'calendar-navigation'}),prev=el('button','‹',{type:'button','aria-label':'이전 기간'}),next=el('button','›',{type:'button','aria-label':'다음 기간'}),today=el('button','오늘',{type:'button'});
 prev.onclick=()=>{date=calendar.move(date,calendarMode,-1);render();};next.onclick=()=>{date=calendar.move(date,calendarMode,1);render();};today.onclick=()=>{date=day(new Date());render();};navigation.append(prev,today,next);
 const title=calendarMode==='month'?date.slice(0,7).replace('-','년 ')+'월':calendarMode==='week'?p.start+' ~ '+calendar.shift(p.end,-1):date;
 const field=el('input',null,{type:'date','aria-label':'상담 기준 날짜'});field.value=date;field.onchange=()=>{if(field.value){date=field.value;render();}};
 toolbar.append(modes,navigation,el('strong',title,{'aria-live':'polite'}),field);body.append(toolbar,el('p',`한국 시간 · 예약 ${appointments.length}건 · 일정 미정 ${filtered.filter(r=>!r.startsAt).length}명`,{class:'calendar-summary'}));
 if(calendarMode==='month')renderMonth(filtered);else renderTimeline(appointments,calendar.dates(p.start,p.end));
 const unscheduled=filtered.filter(r=>!r.startsAt);if(unscheduled.length){const section=el('section',null,{class:'unscheduled'});section.append(el('h2','상담 예정일 미정 · '+unscheduled.length+'명'));const list=el('div');for(const record of unscheduled){const button=el('button',record.name+' · '+(record.counselor||'임도윤 실장')+' · 일정 잡기',{type:'button'});button.onclick=()=>edit(record);list.append(button);}section.append(list);body.append(section);}
 body.append(el('p','예약을 누르면 담당자·상담 예정일·상담 정보를 수정할 수 있습니다.',{class:'muted'}));
}
function renderMonth(filtered){const grid=el('div',null,{class:'month-calendar','aria-label':'월간 상담 일정'});for(const title of ['월','화','수','목','금','토','일'])grid.append(el('div',title,{class:'month-weekday'}));for(const value of calendar.monthDays(date)){const cell=el('section',null,{class:'month-day'+(value.slice(0,7)!==date.slice(0,7)?' adjacent-month':'')+(value===day(new Date())?' is-today':'')});const open=el('button',String(Number(value.slice(-2))),{type:'button',class:'month-date','aria-label':value+' 일간 일정 보기'});open.onclick=()=>{date=value;calendarMode='day';render();};cell.append(open);for(const record of filtered.filter(r=>calendar.intersects(r,value,calendar.shift(value,1))).sort((a,b)=>a.startsAt.localeCompare(b.startsAt)))cell.append(eventButton(record));grid.append(cell);}const scroll=el('div',null,{class:'calendar-scroll'});scroll.append(grid);body.append(scroll);}
function renderTimeline(appointments,days){
 let first=9*60,last=21*60;for(const value of days)for(const r of appointments.filter(r=>calendar.intersects(r,value,calendar.shift(value,1)))){const start=Math.max(0,(Date.parse(r.startsAt)-calendar.stamp(value))/60000),end=Math.min(1440,(Date.parse(r.endsAt)-calendar.stamp(value))/60000);first=Math.min(first,Math.floor(start/30)*30);last=Math.max(last,Math.ceil(end/30)*30);}
 const height=(last-first)*1.4,scroll=el('div',null,{class:'calendar-scroll'}),grid=el('div',null,{class:'calendar-timeline'+(days.length>1?' weekly':'')});grid.style.setProperty('--days',String(days.length));grid.append(el('div','시간',{class:'timeline-heading'}));for(const value of days){const title=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',weekday:'short'}).format(new Date(calendar.stamp(value)));const button=el('button',title,{type:'button',class:'timeline-heading'+(value===day(new Date())?' is-today':'')});button.onclick=()=>{date=value;calendarMode='day';render();};grid.append(button);}
 const axis=el('div',null,{class:'timeline-axis'});axis.style.height=height+'px';for(let m=first;m<last;m+=30){const label=el('time',String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'));label.style.top=((m-first)*1.4)+'px';axis.append(label);}grid.append(axis);
 for(const value of days){const column=el('div',null,{class:'timeline-day','aria-label':value+' 상담 일정'});column.style.height=height+'px';const dayEvents=appointments.filter(r=>calendar.intersects(r,value,calendar.shift(value,1))),layout=calendar.lanes(dayEvents);for(const {record:r,lane,total} of layout){const start=Math.max(first,(Date.parse(r.startsAt)-calendar.stamp(value))/60000),end=Math.min(last,(Date.parse(r.endsAt)-calendar.stamp(value))/60000);const button=eventButton(r);button.style.left=`calc(${lane/total*100}% + 3px)`;button.style.width=`calc(${100/total}% - 6px)`;button.style.right='auto';button.style.top=((start-first)*1.4)+'px';button.style.height=((end-start)*1.4)+'px';column.append(button);}grid.append(column);}scroll.append(grid);body.append(scroll);
}
function edit(record){const dialog=el('dialog',null,{class:'detail','aria-label':record.name+' 상담 관리'}),form=el('form');dialog.append(form);form.append(el('h2',record.name+' 상담 관리'),callLink(record,'☎ '+record.phone+' · 전화 걸기'),el('p',record.courses.join(', ')),el('p','수강 목적: '+record.purposes.join(', ')));
 const profile=el('fieldset',null,{class:'profile-editor'});profile.append(el('legend','신청자 정보 수정'));const name=el('input',null,{type:'text',maxlength:'40','aria-label':'신청자 이름'});name.value=record.name;const phone=el('input',null,{type:'tel','aria-label':'신청자 연락처'});phone.value=record.phone;const birthDate=el('input',null,{type:'date',min:'1900-01-01',max:birthDateToday(),'aria-label':'신청자 생년월일'});birthDate.value=record.birth_date||'';const course=el('select',null,{'aria-label':'희망 과정 수정'});for(const title of [...new Set([...(record.courses||[]),...courseOptions.map(c=>c.title)])])course.append(el('option',title,{value:title}));course.value=record.courses[0]||courseOptions[0].title;const purpose=el('input',null,{type:'text',maxlength:'300','aria-label':'수강 목적 수정'});purpose.value=record.purposes.join(', ');const profileStatus=el('p','',{role:'status'}),saveProfile=el('button','신청자 정보 저장',{type:'button'});saveProfile.onclick=async()=>{saveProfile.disabled=true;remove.disabled=true;try{const data=await request('/api/admin-inquiries',{method:'PATCH',body:JSON.stringify({action:'profile',id:record.id,name:name.value.trim(),phone:phone.value,birthDate:birthDate.value,courses:course.value===record.courses[0]?record.courses:[course.value],purposes:purpose.value.split(',').map(v=>v.trim()).filter(Boolean)})});Object.assign(record,data.record);profileStatus.textContent='신청자 정보를 저장했습니다.';form.querySelector('h2').textContent=record.name+' 상담 관리';dialog.setAttribute('aria-label',record.name+' 상담 관리');const call=form.querySelector('.call-link');call.href='tel:'+record.phone;call.textContent='☎ '+record.phone+' · 전화 걸기';call.setAttribute('aria-label',record.name+'에게 전화 걸기');render();}catch(error){profileStatus.textContent=error.message;}finally{saveProfile.disabled=false;remove.disabled=false;}};profile.append(label('이름',name),label('연락처',phone),label('생년월일',birthDate),label('희망 과정',course),label('수강 목적 (여러 개는 쉼표로 구분)',purpose),saveProfile,profileStatus);form.append(profile);
 const counselor=el('input',null,{type:'text',maxlength:'60',required:'','aria-label':'상담 담당자'});counselor.value=record.counselor||'임도윤 실장';form.append(label('담당자',counselor));
 const stage=el('select',null,{'aria-label':'진행 단계'});for(const s of STAGES)stage.append(el('option',s,{value:s}));stage.value=record.status;form.append(label('진행 단계',stage));
 const scheduled=el('input',null,{type:'checkbox'});scheduled.checked=Boolean(record.startsAt);form.append(label('상담 예정일 지정 (비대면·대면)',scheduled));
 const dateInput=el('input',null,{type:'date','aria-label':'상담 예정일'});dateInput.value=record.startsAt?day(new Date(record.startsAt)):date;
 const timeInput=el('input',null,{type:'time','aria-label':'시작 시간',step:'900'});timeInput.value=record.startsAt?time(record.startsAt):'10:00';
 const duration=el('select',null,{'aria-label':'소요 시간'});for(const m of [30,60,90,120,180,240])duration.append(el('option',m+'분',{value:String(m)}));duration.value=record.startsAt?String((Date.parse(record.endsAt)-Date.parse(record.startsAt))/60000):'60';
 form.append(label('상담 예정일',dateInput),label('시작 시간 (한국 시간)',timeInput),label('소요 시간',duration));
 const syncSchedule=()=>{for(const input of [dateInput,timeInput,duration])input.disabled=!scheduled.checked;dateInput.required=scheduled.checked;timeInput.required=scheduled.checked;};scheduled.onchange=syncSchedule;syncSchedule();
 stage.onchange=()=>{if(stage.value==='대면 상담 진행')scheduled.checked=true;syncSchedule();};
 const memo=el('textarea',null,{rows:'5',maxlength:'4000','aria-label':'상담 메모'});memo.value=record.memo||'';form.append(label('상담 메모',memo));
 const status=el('p','',{role:'status'}),save=el('button','상담 정보 저장',{type:'submit',class:'primary'}),close=el('button','닫기',{type:'button'});close.onclick=()=>dialog.close();const remove=deleteButton(record,dialog),deleteStatus=el('p','',{class:'delete-status',role:'status'});form.append(status,save,close,remove,deleteStatus);save.disabled=!ready;
 form.onsubmit=async e=>{e.preventDefault();if(deleting)return;save.disabled=true;remove.disabled=true;try{const startsAt=scheduled.checked?new Date(dateInput.value+'T'+timeInput.value+':00+09:00').toISOString():null;const endsAt=startsAt?new Date(Date.parse(startsAt)+Number(duration.value)*60000).toISOString():null;const data=await request('/api/admin-inquiries',{method:'PATCH',body:JSON.stringify({id:record.id,status:stage.value,revision:record.revision,memo:memo.value,counselor:counselor.value.trim(),startsAt,endsAt})});Object.assign(record,data.record);dialog.close();render();}catch(error){status.textContent=error.message;save.disabled=false;}finally{remove.disabled=false;}};
 dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();}
function label(text,input){const n=el('label',text);n.append(input);return n;}
async function initialize(){try{const auth=await request('/api/admin-auth');if(auth.authenticated)return load();}catch{}
 const form=el('form',null,{class:'login'}),password=el('input',null,{type:'password',autocomplete:'current-password',required:'','aria-label':'관리자 비밀번호'}),status=el('p','',{role:'status'}),submit=el('button','로그인',{type:'submit'});form.append(el('h1','상담관리 로그인'),label('관리자 비밀번호',password),submit,status);body.replaceChildren(form);form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await request('/api/admin-auth',{method:'POST',body:JSON.stringify({password:password.value})});await load();}catch(error){status.textContent=error.message;}finally{submit.disabled=false;}};}
initialize();
