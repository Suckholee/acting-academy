const crypto = require('node:crypto');
const auth = require('./_admin');
const storage = require('./_cms-store');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^([0-9a-f-]{36})\.([0-9a-f]{64})$/;
const {planImport}=require('../src/reservations/roster.cjs');
const {rosterDetails}=require('../src/reservations/roster-details.cjs');
const {reservationStageConfirmations}=require('./_audition-message-context');
const {withReceiptTime}=require('../src/reservations/receipt-time.cjs');
const {validBirthDate,birthDateToday}=require('../src/enrollment/model.cjs');
const guestReceiptFields='*,application:academy_casting_applications(created_at,consent_notice->>source,consent_notice->>receivedAt,birth_date:answers->>birthDate,birth_year:answers->>birthYear,gender:answers->>gender,privacy_consent:answers->consent,consultation_consent:answers->consultationConsent),inquiry:academy_inquiries(created_at,birth_date),mail:academy_audition_mail(received_at,status),message_confirmations:academy_audition_message_confirmations(stage,context_hash,confirmed_at)';
const errors = {
 rate_limited:'요청이 잠시 많아졌습니다. 1분 후 예약 현황을 다시 확인해주세요.',busy:'예약 요청이 몰리고 있습니다. 잠시 후 예약 현황을 확인하고 다시 선택해주세요.',contact_conflict:'같은 연락처에 다른 정보가 있어 확인이 필요합니다.',
 not_found:'대상을 찾을 수 없습니다.', stale:'다른 창에서 내용이 변경되었습니다. 새로고침 후 다시 선택해주세요.',
 below_capacity:'현재 예약 인원보다 정원을 줄일 수 없습니다.', booked_time:'예약자가 있는 시간은 변경할 수 없습니다. 새 시간대를 추가해주세요.',
 duplicate:'같은 프로젝트에 이미 등록된 연락처·이메일·상담자 또는 시간대입니다. 기존 항목을 확인해주세요.',
 invalid_link:'사용할 수 없는 예약 링크입니다. 담당자에게 새 링크를 요청해주세요.', expired:'예약 링크의 이용 기간이 종료되었습니다. 담당자에게 문의해주세요.',
 invalid_slot:'이 프로젝트의 시간대를 선택해주세요.', closed:'현재 예약 또는 변경이 마감되었습니다.',
 past:'오디션 시작 이후에는 직접 변경할 수 없습니다. 담당자에게 문의해주세요.', full:'방금 정원이 마감되었습니다. 다른 시간을 선택해주세요.', invalid:'입력 내용을 확인해주세요.'
};
function fail(status,message){return Object.assign(Error(message),{status});}
function checked(result){if(result?.error)throw fail(result.error==='rate_limited'?429:result.error==='busy'?503:['invalid_link','expired','not_found'].includes(result.error)?404:409,errors[result.error]||errors.invalid);return result;}
function tokenFor(guest,env=process.env){
 if(!env.ADMIN_SESSION_SECRET || env.ADMIN_SESSION_SECRET.length<32)throw fail(503,'예약 링크 설정을 확인해주세요.');
 return guest.id+'.'+crypto.createHmac('sha256',env.ADMIN_SESSION_SECRET).update('audition-reservation:'+guest.id+':'+guest.token_version).digest('hex');
}
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');
function publicAdminGuest(guest,env,slot,location){
 const {token_hash,token_version,invite_confirmed_hash,message_confirmations,...rest}=guest;
 const invitationConfirmed=Boolean(token_hash)&&invite_confirmed_hash===token_hash;
 return {
  ...rest,
  stage_confirmations:reservationStageConfirmations(guest,slot,location),
  invitation_status:guest.intake_held?'review':invitationConfirmed?'confirmed':'pending',
  link:guest.revoked?null:'/audition-reservation#'+tokenFor(guest,env)
 };
}
function rosterGuest(guest,currentYear){
 const {imported_birth_value:imported,...record}=guest;
 const {application,inquiry}=record;
 const dates=new Set([application?.birth_date,inquiry?.birth_date].filter(value=>value&&validBirthDate(value)));
 const year=String(application?.birth_year??'');
 const isYear=value=>/^\d{4}$/.test(value)&&value>='1900'&&value<=currentYear;
 const sourceYear=isYear(year)?year:null;
 const importedDate=imported?.length===10&&validBirthDate(imported)&&(!sourceYear||imported.startsWith(sourceYear))?imported:null;
 const birthDate=dates.size===1?[...dates][0]:dates.size===0?importedDate:null;
 const birthYear=!birthDate&&dates.size===0?(sourceYear||(isYear(imported)?imported:null)):null;
 return {application_source:application?(application.source||'website'):null,...withReceiptTime(record),...rosterDetails(record),birth_date:birthDate,birth_year:birthYear};
}
function repository(store=storage){
 async function all(route){let rows=[];for(let offset=0;offset<20000;offset+=500){const part=await store.request(route+'&limit=500&offset='+offset);rows.push(...part);if(part.length<500)return rows;}throw fail(503,'명단이 너무 큽니다. 담당자에게 문의해주세요.');}
 async function ownIdentity(result,id,hash){
  if(result?.error||!result?.guest)return result;
  const [person]=await store.request('/rest/v1/academy_audition_guests?id=eq.'+encodeURIComponent(id)+'&token_hash=eq.'+encodeURIComponent(hash)+'&revoked=eq.false&select=name,phone&limit=1');
  if(!person)return {error:'invalid_link'};
  return {...result,guest:{...result.guest,name:person.name,phone:person.phone}};
 }
 return {
  async projects(){const projects=await all('/rest/v1/academy_audition_projects?select=*&order=created_at.desc,id'),guests=await all('/rest/v1/academy_audition_guests?select=project_id,revoked,phone,token_hash,invite_confirmed_hash,slot_id&order=id');return projects.map(p=>({...p,applicant_count:guests.filter(g=>g.project_id===p.id).length,pending_count:guests.filter(g=>g.project_id===p.id&&!g.revoked&&!g.slot_id&&!(p.intake_hold_phones||[]).includes(g.phone)&&/^01[016789]\d{7,8}$/.test(g.phone)&&g.invite_confirmed_hash!==g.token_hash).length}));},
  async project(id){
   const [project]=await store.request('/rest/v1/academy_audition_projects?id=eq.'+id+'&select=*');
   if(!project)throw fail(404,errors.not_found);
   return project;
  },
  async reviewStart(id,{byCall=false}={}){
   const limit=150;
   const query=new URLSearchParams({
    [byCall?'call_id':'id']:'eq.'+id,
    select:'*,call:academy_casting_calls(*,applications:academy_casting_applications(*))',
    'call.applications.order':'created_at.desc,id.desc',
    'call.applications.limit':String(limit+1)
   });
   const [entry]=await store.request('/rest/v1/academy_audition_projects?'+query);
   if(!entry&&byCall)return {project:null};
   if(!entry)throw fail(404,errors.not_found);
   const {call:linkedCall,...project}=entry;
   if(!linkedCall)return {project};
   const {applications,...call}=linkedCall;
   const hasMore=applications.length>limit;
   return {project,review:{call,applications:hasMore?applications.slice(0,limit):applications,total:hasMore?null:applications.length,hasMore}};
  },
  async channelReport(id){
   const project=await this.project(id);
   const [web,mail]=await Promise.all([
    project.call_id?all('/rest/v1/academy_casting_applications?call_id=eq.'+project.call_id+'&select=created_at,source:consent_notice->>source&order=created_at,id'):[],
    all('/rest/v1/academy_audition_mail?project_id=eq.'+id+'&select=message_id,received_at,subject,status,thread_id:candidate->>threadId&order=received_at,id')
   ]);
   return require('./_audition-channel-report').channelReport(project,web,mail);
  },
  syncApplications:id=>require('./_audition-intake').syncApplications(id,{store}),
  async detail(id){
   const limit=750;
   const query=new URLSearchParams({
    id:'eq.'+id,
    select:'*,slots:academy_audition_slots(*),guests:academy_audition_guests('+guestReceiptFields+')',
    'slots.order':'starts_at,id',
    'guests.order':'created_at,id',
    'slots.limit':String(limit),
    'guests.limit':String(limit)
   });
   const [entry]=await store.request('/rest/v1/academy_audition_projects?'+query);
   if(!entry)throw fail(404,errors.not_found);
   const {slots,guests,...project}=entry;
   // A full embedded batch may be truncated. Use the paginated reader for larger projects.
   const [allSlots,allGuests]=await Promise.all([
    slots.length<limit?slots:all('/rest/v1/academy_audition_slots?project_id=eq.'+id+'&select=*&order=starts_at,id'),
    guests.length<limit?guests:all('/rest/v1/academy_audition_guests?project_id=eq.'+id+'&select='+guestReceiptFields+'&order=created_at,id')
   ]);
   const currentYear=birthDateToday().slice(0,4);
   return {project,slots:allSlots,guests:allGuests.map(guest=>rosterGuest(guest,currentYear))};
  },
  schedule:(id,slots)=>store.request('/rest/v1/rpc/create_audition_schedule',{method:'POST',body:JSON.stringify({p_project:id,p_slots:slots})}),
  importGuest:data=>store.request('/rest/v1/rpc/import_audition_guest',{method:'POST',body:JSON.stringify({p_data:data})}),
  manage:(action,data)=>store.request('/rest/v1/rpc/manage_audition_reservation',{method:'POST',body:JSON.stringify({p_action:action,p_data:data})}),
  view:async(id,hash)=>ownIdentity(await store.request('/rest/v1/rpc/audition_reservation_view',{method:'POST',body:JSON.stringify({p_id:id,p_hash:hash})}),id,hash),
  book:async(id,hash,slot,revision)=>ownIdentity(await store.request('/rest/v1/rpc/book_audition_slot',{method:'POST',body:JSON.stringify({p_id:id,p_hash:hash,p_slot:slot,p_revision:revision})}),id,hash)
 };
}
function body(req){try{const b=auth.body(req);if(!b||Array.isArray(b)||JSON.stringify(b).length>1500000)throw Error();return b;}catch{throw fail(400,errors.invalid);}}
function uuid(value){if(!UUID.test(value||''))throw fail(400,errors.invalid);return value;}
function revision(value){if(!Number.isSafeInteger(value)||value<0)throw fail(400,errors.invalid);return value;}
function text(value,max,required=false){if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))throw fail(400,errors.invalid);return value.trim();}
function normalize(action,b){
 const data={project_id:action==='create_project'?crypto.randomUUID():uuid(b.project_id)};
 if(['create_project','save_project'].includes(action)){
  Object.assign(data,{title:text(b.title,120,true),location:text(b.location||'',300),instructions:text(b.instructions||'',4000)});
  if(action==='create_project')data.call_id=b.call_id?uuid(b.call_id):null;
  else {data.revision=revision(b.revision);if(typeof b.is_open!=='boolean')throw fail(400,errors.invalid);data.is_open=b.is_open;
   for(const key of ['opens_at','closes_at']){if(b[key]&&!Number.isFinite(Date.parse(b[key])))throw fail(400,'예약 시작·종료 시각을 확인해주세요.');data[key]=b[key]?new Date(b[key]).toISOString():null;}
   if(data.opens_at&&data.closes_at&&data.closes_at<=data.opens_at)throw fail(400,'예약 종료는 시작 이후여야 합니다.');
  }
 } else if(action==='save_slot'){
  const start=Date.parse(b.starts_at),end=Date.parse(b.ends_at);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>86400000||!Number.isInteger(b.capacity)||b.capacity<1||b.capacity>1000||typeof b.enabled!=='boolean')throw fail(400,'날짜·시작/종료 시간과 정원(1~1,000명)을 확인해주세요.');
  if(!b.id&&start<=Date.now())throw fail(400,'새 시간대는 현재 이후로 설정해주세요.');
  Object.assign(data,{id:b.id?uuid(b.id):crypto.randomUUID(),starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),capacity:b.capacity,enabled:b.enabled,revision:b.id?revision(b.revision):null});
 } else if(action==='add_guest'){
  data.id=crypto.randomUUID();data.application_id=b.application_id?uuid(b.application_id):null;data.inquiry_id=b.inquiry_id?uuid(b.inquiry_id):null;
  if(!data.inquiry_id&&!data.application_id){
   data.name=text(b.name,80,true);data.phone=text(b.phone||'',30).replace(/[^0-9+]/g,'');data.email=text(b.email||'',254).toLowerCase();data.source=b.source==='email'?'email':'manual';
   if((data.phone&&!/^\+?\d{8,15}$/.test(data.phone))||(data.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))||!/^01[016789]\d{7,8}$/.test(data.phone))throw fail(400,'문자를 받을 수 있는 휴대전화 번호를 정확히 입력해주세요.');
  }
 } else if(['rotate_link','revoke_link','cancel_booking'].includes(action)){data.id=uuid(b.id);data.revision=revision(b.revision);}
 else throw fail(400,errors.invalid);
 return data;
}
function headers(res){res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');}
function createAdminHandler({repo=repository(),env=process.env,requireAdmin=(...args)=>auth.requireAdmin(...args)}={}){return async(req,res)=>{
 headers(res);
 try{
  if(!await requireAdmin(req,res))return;
  if(!auth.sameOrigin(req))throw fail(403,'허용되지 않은 요청입니다.');
  if(req.method==='GET'){
   const params=new URL(req.url,'http://localhost').searchParams,id=params.get('projectId');
   if(params.get('view')==='review'){
    return res.json(id?await repo.reviewStart(uuid(id)):await repo.reviewStart(uuid(params.get('callId')),{byCall:true}));
   }
   if(!id)return res.json({projects:await repo.projects(),demo:repo.demo===true});
   if(params.get('view')==='channels')return res.json(await repo.channelReport(uuid(id)));
   if(params.get('view')==='project')return res.json({project:await repo.project(uuid(id))});
   const data=await repo.detail(uuid(id));
   const heldPhones=new Set(data.project.intake_hold_phones||[]);
   const slotsById=new Map(data.slots.map(slot=>[slot.id,slot]));
   return res.json({...data,guests:data.guests.map(guest=>
    publicAdminGuest({...guest,intake_held:heldPhones.has(guest.phone)},env,slotsById.get(guest.slot_id),data.project.location)
   )});
  }
  if(req.method!=='POST')throw fail(405,'지원하지 않는 요청입니다.');
  const b=body(req);
  if(b.action==='sync_applications'){const id=uuid(b.project_id);return res.json(await repo.syncApplications(id));}
  if(b.action==='create_schedule'){const project_id=uuid(b.project_id),{buildSchedule}=require('../src/reservations/schedule.cjs');let slots;try{slots=buildSchedule(b.settings).map(s=>normalize('save_slot',{...s,project_id}));}catch(e){throw fail(400,e.message);}return res.json(checked(await repo.schedule(project_id,slots)));}
  if(['preview_import','import_guests'].includes(b.action)){
   const project_id=uuid(b.project_id);
   if(!Array.isArray(b.rows)||b.rows.length>1000||!b.rows.length)throw fail(400,'1~1,000행의 명단을 입력해주세요.');
   for(const row of b.rows){if(!row||typeof row!=='object'||Array.isArray(row))throw fail(400,errors.invalid);if(row.application_id)uuid(row.application_id);if(row.roster_evidence!==undefined&&(!Array.isArray(row.roster_evidence)||row.roster_evidence.length>30||JSON.stringify(row.roster_evidence).length>30000))throw fail(400,'성별·동의 원본 기록은 30개 이내로 입력해주세요.');if(row.sources!==undefined&&(!Array.isArray(row.sources)||row.sources.length>30||row.sources.some(s=>typeof s!=='string'||s.length>600)))throw fail(400,'접수 출처를 확인해주세요.');}
   const detail=await repo.detail(project_id),plan=planImport(b.rows,detail.guests);
   if(b.action==='preview_import')return res.json(plan);
   if(b.rows.length>50)throw fail(400,'명단은 한 번에 50명씩 저장해주세요.');
   const results=[];
   for(const row of plan.ready){
    const g={...row,project_id,id:crypto.randomUUID(),token_version:crypto.randomBytes(24).toString('hex'),source:row.sources.some(s=>/메일|mail.google/.test(s))?'email':'manual'};g.token_hash=hashToken(tokenFor(g,env));
    results.push({...await repo.importGuest(g),name:g.name,phone:g.phone});
   }
   return res.json({results,review:plan.review});
  }
  const data=normalize(b.action,b);
  if(['add_guest','rotate_link'].includes(b.action)){data.token_version=crypto.randomBytes(24).toString('hex');data.token_hash=hashToken(tokenFor(data,env));}
  const result=checked(await repo.manage(b.action,data));
  if(result.guest)result.guest=publicAdminGuest(result.guest,env);
  return res.json(result);
 }catch(e){return res.status(e.status||503).json({error:e.status?e.message:'예약 저장소에 연결하지 못했습니다. 잠시 후 새로고침해 처리 여부를 확인해주세요.'});}
};}
function createGuestHandler({repo=repository(),log=event=>console.info(JSON.stringify(event))}={}){return async(req,res)=>{
 headers(res);const started=Date.now();let action='invalid',code=200;
 try{
  if(req.method!=='POST')throw fail(405,'지원하지 않는 요청입니다.');
  if(!auth.sameOrigin(req))throw fail(403,'허용되지 않은 요청입니다.');
  const b=body(req),match=typeof b.token==='string'&&TOKEN.exec(b.token);
  if(!match||!UUID.test(match[1]))throw fail(404,errors.invalid_link);
  const id=match[1],hash=hashToken(b.token);
  action=b.action==='view'?'view':b.action==='book'?'book':'invalid';
  if(b.action==='view')return res.json(checked(await repo.view(id,hash)));
  if(b.action!=='book')throw fail(400,errors.invalid);
  const slot=b.slot_id===null?null:uuid(b.slot_id);
  return res.json(checked(await repo.book(id,hash,slot,revision(b.revision))));
 }catch(e){code=e.status||503;if(code===429||code===503)res.setHeader('Retry-After',code===429?'60':'3');return res.status(code).json({error:e.status?e.message:'예약을 확인하지 못했습니다. 새로고침해 예약 여부를 먼저 확인해주세요.'});}finally{log({event:'audition_reservation',action,status:code,duration_ms:Date.now()-started});}
};}
module.exports={repository,createAdminHandler,createGuestHandler,tokenFor,hashToken,normalize};
