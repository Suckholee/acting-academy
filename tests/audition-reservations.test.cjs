const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const core=require('../api/_audition-reservations'),{parseMail}=require('../src/reservations/mail-parser.cjs');
const env={ADMIN_SESSION_SECRET:'test-secret-'.repeat(5),GMAIL_TOKEN_ENCRYPTION_KEY:'12'.repeat(32)};
const id=()=>crypto.randomUUID(),future=n=>new Date(Date.now()+86400000+n*3600000).toISOString();
async function fixture(){const db=new PGlite();await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table academy_inquiries(id uuid primary key,name text,phone text,consent boolean default true,purposes jsonb default \'[]\');');await db.exec('grant select,update on academy_inquiries to service_role;');const casting=fs.readFileSync('supabase/migrations/20261111_casting.sql','utf8');await db.exec(casting.slice(0,casting.indexOf('-- The call lock'))+'commit;');for(const file of ['20261115_manual_sms.sql','20261116120000_audition_reservations.sql','20261116120100_audition_gmail.sql','20261116120200_audition_sms.sql','20261117090000_audition_operations.sql','20261117110000_audition_message_confirmation.sql','20261117113000_audition_contact_holds.sql','20261117130000_audition_gmail_holds.sql','20261119090000_audition_roster_evidence.sql'])await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));return db;}
const rpc=async(db,name,values)=>{const args=values.map((_,i)=>'$'+(i+1)).join(',');return (await db.query(`select ${name}(${args}) as result`,values)).rows[0].result;};
const manage=(db,action,data)=>rpc(db,'manage_audition_reservation',[action,JSON.stringify(data)]);
async function project(db,call_id=null){const project_id=id();await manage(db,'create_project',{project_id,call_id,title:'테스트 오디션',location:'서울',instructions:''});await manage(db,'save_project',{project_id,title:'테스트 오디션',location:'서울',instructions:'준비물 안내',is_open:true,revision:0});return project_id;}
async function slot(db,project_id,capacity=1,n=0){const data={project_id,id:id(),starts_at:future(n),ends_at:future(n+.5),capacity,enabled:true,revision:null};return (await manage(db,'save_slot',data)).slot;}
async function guest(db,project_id,n=0){const g={project_id,id:id(),name:'테스트'+n,phone:'010'+String(n).padStart(8,'0'),email:'',source:'manual',token_version:id()};g.token_hash=core.hashToken(core.tokenFor(g,env));return (await manage(db,'add_guest',g)).guest;}
const book=(db,g,s,revision=g.revision)=>rpc(db,'book_audition_slot',[g.id,g.token_hash,s,revision]);
test('external roster evidence merges atomically without changing identity, links or reservations',async()=>{const db=await fixture();try{
 const p=await project(db),s=await slot(db,p),g=await guest(db,p,1);await book(db,g,s.id);
 const incoming={...g,id:id(),project_id:p,token_version:'replacement',token_hash:'f'.repeat(64),sources:['캐스틱'],roster_evidence:[{source:'캐스틱 원본',gender:'여성',privacyConsent:true,consultationConsent:false}]};
 assert.equal((await rpc(db,'import_audition_guest',[incoming])).status,'merged');
 assert.equal((await rpc(db,'import_audition_guest',[incoming])).status,'merged');
 const row=(await db.query('select * from academy_audition_guests where id=$1',[g.id])).rows[0];
 assert.deepEqual(row.roster_evidence,incoming.roster_evidence);assert.equal(row.token_hash,g.token_hash);assert.equal(row.slot_id,s.id);assert.equal(row.revision,1);
 await db.exec('set role anon');await assert.rejects(db.query('select roster_evidence from academy_audition_guests'));await db.exec('reset role');
 }finally{await db.close();}});
test('real SQL reservations enforce capacity, one booking, project isolation, changes and closure',async()=>{const db=await fixture();try{
 const p=await project(db),p2=await project(db),one=await slot(db,p),two=await slot(db,p,2,2),foreign=await slot(db,p2),a=await guest(db,p,1),b=await guest(db,p,2);
 assert.equal((await book(db,a,foreign.id)).error,'invalid_slot');
 const race=await Promise.all([book(db,a,one.id),book(db,b,one.id)]);assert.equal(race.filter(r=>!r.error).length,1);assert.equal(race.find(r=>r.error).error,'full');
 const winner=race[0].error?b:a,loser=winner.id===a.id?b:a;
 assert.equal((await book(db,winner,one.id)).guest.slot_id,one.id); // retry is idempotent
 assert.equal((await book(db,winner,two.id,0)).error,'stale');
 assert.equal((await book(db,winner,two.id,1)).guest.slot_id,two.id);
 assert.equal((await book(db,loser,one.id)).guest.slot_id,one.id);
 assert.equal((await book(db,winner,one.id,2)).error,'full');
 assert.equal((await rpc(db,'audition_reservation_view',[winner.id,winner.token_hash])).guest.slot_id,two.id);
 assert.equal((await manage(db,'save_slot',{...two,project_id:p,revision:0,capacity:1})).slot.capacity,1);
 assert.equal((await manage(db,'save_slot',{...two,project_id:p,revision:1,capacity:1,starts_at:future(4)})).error,'booked_time');
 assert.equal((await manage(db,'save_project',{project_id:p,title:'테스트',location:'',instructions:'',is_open:false,revision:1})).project.is_open,false);
 assert.equal((await book(db,winner,null,2)).error,'closed');
 assert.equal((await manage(db,'cancel_booking',{project_id:p,id:winner.id,revision:2})).guest.slot_id,null);
 const view=await rpc(db,'audition_reservation_view',[loser.id,loser.token_hash]);assert.equal(view.guest.name,'테***');assert(!JSON.stringify(view).includes(loser.phone));assert(!view.guests);
 await manage(db,'revoke_link',{project_id:p,id:loser.id,revision:1});assert.equal((await book(db,loser,null,2)).error,'invalid_link');
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query('select * from academy_audition_guests'));await assert.rejects(rpc(db,'audition_reservation_view',[a.id,a.token_hash]));await db.exec('reset role');}
 }finally{await db.close();}});
test('duplicate contacts, below-capacity edits, revoked and expired links cannot bypass rules',async()=>{const db=await fixture();try{
 const p=await project(db),s=await slot(db,p,2),a=await guest(db,p,1),b=await guest(db,p,2);assert.equal((await manage(db,'add_guest',{...a,id:id()})).error,'duplicate');
 await book(db,a,s.id);await book(db,b,s.id);assert.equal((await manage(db,'save_slot',{...s,capacity:1})).error,'below_capacity');
 const next={...a,id:a.id,token_version:id(),revision:1};next.token_hash=core.hashToken(core.tokenFor(next,env));await manage(db,'rotate_link',next);
 assert.equal((await rpc(db,'audition_reservation_view',[a.id,a.token_hash])).error,'invalid_link');assert.equal((await rpc(db,'audition_reservation_view',[a.id,next.token_hash])).guest.slot_id,s.id);
 await db.query("update academy_audition_slots set starts_at=now()-interval '40 days',ends_at=now()-interval '39 days' where id=$1",[s.id]);assert.equal((await rpc(db,'audition_reservation_view',[a.id,next.token_hash])).error,'expired');
 }finally{await db.close();}});
test('Gmail parser only auto-registers unambiguous contact evidence',()=>{
 const mail=text=>({internalDate:'1800000000000',payload:{headers:[{name:'Subject',value:'프로젝트A 오디션 신청'},{name:'From',value:'actor@example.test'}],mimeType:'text/plain',body:{data:Buffer.from(text).toString('base64url')}}});
 const parsed=parseMail(mail('이름: 홍길동\n휴대전화: 010-1234-5678\n이메일: actor@example.test'));assert.equal(parsed.reason,'');assert.deepEqual(parsed.candidate,{name:'홍길동',phone:'01012345678',email:'actor@example.test'});
 assert.match(parseMail(mail('홍길동입니다. 프로필 첨부합니다.')).reason,/이름.*휴대전화/);
 assert.match(parseMail(mail('이름: 홍길동\n010-1234-5678\n담당자: 010-2222-3333')).reason,/여러 개/);
 const forwarded=mail('이름: 홍길동\n01012345678');forwarded.payload.headers[0].value='Fwd: 프로젝트A';assert.match(parseMail(forwarded).reason,/전달/);
});
test('Gmail transaction deduplicates emails and people, creates existing audition roster entries and holds ambiguous mail',async()=>{const db=await fixture();try{
 const call=id();await db.query('insert into academy_casting_calls(id,document) values($1,$2)',[call,{status:'published'}]);const p=await project(db,call);await db.query("update academy_audition_projects set mail_enabled=true,mail_subject='프로젝트A' where id=$1",[p]);
 function mail(message,phone='01012345678'){const guest_id=id(),token_version=id();return {project_id:p,mail_id:id(),mailbox:'kactstar@gmail.com',message_id:message,subject:'프로젝트A',sender:'actor@example.test',received_at:new Date().toISOString(),excerpt:'이름: 홍길동',candidate:{name:'홍길동',phone,email:'actor@example.test'},reason:'',guest_id,token_version,token_hash:core.hashToken(core.tokenFor({id:guest_id,token_version},env))};}
 const first=mail('one');assert.equal((await rpc(db,'import_audition_mail',[first,false])).status,'imported');assert.equal((await rpc(db,'import_audition_mail',[first,false])).status,'already_seen');assert.equal((await rpc(db,'import_audition_mail',[mail('two'),false])).status,'imported');
 assert.equal((await db.query('select count(*)::int as n from academy_audition_guests')).rows[0].n,1);const apps=(await db.query('select * from academy_casting_applications')).rows;assert.equal(apps.length,1);assert.equal(apps[0].answers.entrySource,'gmail');assert.equal(apps[0].answers.consultationConsent,false);
 const unclear={...mail('three'),reason:'휴대전화 확인 필요',candidate:{name:'미확인',phone:'',email:'new@example.test'}};assert.equal((await rpc(db,'import_audition_mail',[unclear,false])).status,'review');assert.equal((await db.query('select count(*)::int as n from academy_audition_guests')).rows[0].n,1);
 const approved={...unclear,candidate:{name:'새신청자',phone:'01011112222',email:'new@example.test'}};assert.equal((await rpc(db,'import_audition_mail',[approved,true])).status,'imported');
 const conflicting={...mail('four','01012345678'),candidate:{name:'다른이름',phone:'01012345678',email:'other@example.test'}};assert.equal((await rpc(db,'import_audition_mail',[conflicting,false])).status,'review');
 }finally{await db.close();}});
test('reservation SMS uses established idempotent queue and skips invalidated links before sending',async()=>{const db=await fixture();try{const p=await project(db),g=await guest(db,p,1),campaign=id(),job={recipientId:g.id,name:g.name,phone:g.phone,message:'[테스트] 개인 예약 링크 안내 메시지',reservationHash:g.token_hash};
 await db.exec('set role service_role');const enqueue=()=>rpc(db,'enqueue_academy_sms',[campaign,'digest','reservation','reservation-invite','예약 링크',[job]]);
 assert.equal((await enqueue()).total,1);assert.equal((await enqueue()).repeated,true);
 await manage(db,'revoke_link',{project_id:p,id:g.id,revision:0});assert.deepEqual(await rpc(db,'claim_academy_sms',[id()]),[]);assert.equal((await db.query('select status from academy_sms_jobs')).rows[0].status,'skipped');
 }finally{await db.close();}});
const response=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(data){this.data=data;return this;},end(){return this;}});
async function run(handler,body,method='POST',headers={},url='/api/test'){const res=response();await handler({body,method,url,headers:{host:'localhost',...headers}},res);return res;}
test('API denies missing credentials, invalid phones, cross-origin writes and protects raw token material',async()=>{
 let called=0;const repo={book:async()=>{called++;return {guest:{}};},view:async()=>({error:'invalid_link'}),manage:async(a,g)=>({guest:g})};
 assert.equal((await run(core.createAdminHandler({repo,requireAdmin:async(req,res)=>{res.status(401).json({});return false;}}),{})).code,401);
 const admin=core.createAdminHandler({repo,env,requireAdmin:async()=>true}),project_id=id();
 assert.equal((await run(admin,{action:'add_guest',project_id,name:'홍길동',phone:'',email:'a@test.com'})).code,400);
 assert.equal((await run(admin,{action:'add_guest',project_id,name:'홍길동',phone:'01012345678'},{},{})).code,405);
 const g=await run(admin,{action:'add_guest',project_id,name:'홍길동',phone:'01012345678'});assert.equal(g.code,200);assert(g.data.guest.link.startsWith('/audition-reservation#'));assert(!g.data.guest.token_hash);assert(!g.data.guest.token_version);
 assert.equal((await run(admin,{},'POST',{origin:'https://evil.test'})).code,403);
 const guestHandler=core.createGuestHandler({repo});assert.equal((await run(guestHandler,{action:'book',token:'bad'})).code,404);assert.equal(called,0);assert.equal((await run(guestHandler,{},'GET')).code,405);
});
test('Gmail refresh credentials are encrypted with authentication and cannot be decoded with a different key',()=>{const {crypt}=require('../api/_audition-gmail');const ciphertext=crypt('private-refresh-token',env);assert(!ciphertext.includes('private'));assert.equal(crypt(ciphertext,env,true),'private-refresh-token');assert.throws(()=>crypt(ciphertext,{GMAIL_TOKEN_ENCRYPTION_KEY:'34'.repeat(32)},true));});

test('Gmail sync uses the approved mailbox and project subject, resumes pages and keeps ambiguous mail for review',async()=>{
 const {syncProject,crypt}=require('../api/_audition-gmail');const p=id(),seen=[],released=[],paths=[];let page=null;
 const project={id:p,mail_subject:'프로젝트A',mail_since:'2026-11-01T00:00:00Z',mail_until:'2026-11-16T00:00:00Z',mail_checkpoint:null};
 const repo={connection:async()=>({email:'kactstar@gmail.com',encrypted_token:crypt('fake-refresh',env)}),claim:async()=>({...project,mail_page:page}),projects:async()=>[{id:p,mail_subject:'프로젝트A'}],knownMessageIds:async()=>[],ingest:async data=>{seen.push(data);return {status:data.reason?'review':'imported'};},release:async(id,lease,data)=>{released.push(data);page=data.mail_page;}};
 const message=(subject,text)=>({internalDate:'1794000000000',payload:{headers:[{name:'Subject',value:subject},{name:'From',value:'actor@example.test'}],mimeType:'text/plain',body:{data:Buffer.from(text).toString('base64url')}}});
 const google={refresh:async value=>{assert.equal(value,'fake-refresh');return {access_token:'fake-access'};},get:async(token,path)=>{paths.push(path);if(path==='profile')return {emailAddress:'kactstar@gmail.com'};if(path.startsWith('messages?'))return page?{messages:[{id:'second'}]}:{messages:[{id:'first'},{id:'unrelated'}],nextPageToken:'page-two'};if(path.includes('unrelated'))return message('다른 프로젝트','이름: 다른이름\n01012345678');return message('김정태배우아카데미프로젝트A오디션신청',page?'프로필 첨부합니다.':'이름: 홍길동\n01012345678');}};
 const first=await syncProject(p,{repo,google,env});assert.equal(first.imported,1);assert.equal(first.more,true);assert.equal(seen.length,1);assert.equal(released[0].mail_checkpoint,undefined);assert(paths.some(p=>p.includes('after%3A')));assert(paths.some(p=>p.includes('format=metadata')));assert(!paths.some(p=>p.includes('unrelated?format=full')));
 const second=await syncProject(p,{repo,google,env});assert.equal(second.review,1);assert.equal(second.more,false);assert.equal(released[1].mail_checkpoint,project.mail_until);assert(paths.some(p=>p.includes('pageToken=page-two')));assert.equal(seen[0].mailbox,'kactstar@gmail.com');assert.equal(seen[0].project_id,p);
 await assert.rejects(syncProject(p,{repo:{...repo,connection:async()=>({email:'personal@example.test'})},google,env}),/학원 Gmail/);
});
test('Gmail admin rejects forged callbacks, missing admin sessions and invalid settings',async()=>{const {createHandler}=require('../api/_audition-gmail');let changed=false;const repo={saveConnection:async()=>{changed=true;}};const anonymous=createHandler({repo,env,requireAdmin:async(req,res)=>{res.status(401).json({});return false;}});assert.equal((await run(anonymous,{},'GET')).code,401);assert.equal((await run(anonymous,null,'GET',{},'/api/admin-audition-gmail?action=callback&state=forged&code=fake')).code,403);assert.equal(changed,false);
 const admin=createHandler({repo,env,requireAdmin:async()=>true});assert.equal((await run(admin,{action:'settings',project_id:id(),subject:'x',enabled:true,since:'bad'})).code,400);assert.equal((await run(admin,{action:'connect'})).code,503);
});
test('mail settings revision and active sync lease prevent concurrent rule changes',async()=>{const db=await fixture();try{const p=await project(db),set=(revision,subject='프로젝트A')=>rpc(db,'save_audition_mail_settings',[p,subject,new Date().toISOString(),true,revision]);assert.equal((await set(0)).error,'stale');assert.equal((await set(1)).saved,true);const lease=id();assert.equal((await rpc(db,'claim_audition_mail_sync',[p,lease])).mail_lease,lease);assert.equal((await set(2,'다른프로젝트')).error,'busy');assert.equal(await rpc(db,'claim_audition_mail_sync',[p,id()]),null);}finally{await db.close();}});
test('email applicants with missing birth years appear as unknown in audition statistics',()=>{const {report}=require('../src/casting/workflow.cjs');const r=report({},[{status:'접수',answers:{birthYear:'',roles:[],dates:[]},created_at:new Date().toISOString()}]);assert.deepEqual(r.ages,{'미입력':1});});
test('roster merges normalized contacts, preserves origins and holds every conflicting row',()=>{
 const {planImport,parseTable,phone}=require('../src/reservations/roster.cjs');
 assert.equal(phone('+82 10-1234-5678'),'01012345678');assert.equal(phone('1012345678'),'01012345678');assert.equal(phone('01012345678 / 01011112222'),'');
 const input=parseTable('이름,전화번호,이메일,출처\n홍길동,010-1234-5678,,캐스틱\n홍길동,+82 10-1234-5678,,드라이브\n김지원,01011112222,,메일\n이수연,01011112222,,홈페이지\n무번호,,,메일');
 const plan=planImport(input);assert.equal(plan.ready.length,1);assert.equal(plan.ready[0].sources.length,2);assert.equal(plan.duplicates,1);assert.equal(plan.review.length,3);
 assert.equal(planImport(input,[{name:'다른이름',phone:'01012345678'}]).ready.length,0);
 assert.equal(planImport([{name:'A',phone:'01011112222',email:'agent@example.test'},{name:'B',phone:'01022223333',email:'agent@example.test'}]).review.length,2);
});
test('import SQL preserves existing personal links and bookings and refuses contact collisions',async()=>{const db=await fixture();try{
 const p=await project(db),s=await slot(db,p),g=await guest(db,p,5);await book(db,g,s.id);
 const data={...g,id:id(),sources:['캐스틱 원본'],token_version:id(),token_hash:'a'.repeat(64)};
 assert.equal((await rpc(db,'import_audition_guest',[data])).status,'merged');
 assert.equal((await rpc(db,'import_audition_guest',[{...data,sources:['드라이브 원본']}])).status,'merged');
 const saved=(await db.query('select * from academy_audition_guests where id=$1',[g.id])).rows[0];assert.equal(saved.token_hash,g.token_hash);assert.equal(saved.slot_id,s.id);assert.equal(saved.sources.length,2);
 assert.equal((await rpc(db,'import_audition_guest',[{...data,name:'다른 지원자'}])).error,'contact_conflict');
 assert.equal((await rpc(db,'import_audition_guest',[{...data,phone:'01099998888',name:'신규'}])).status,'created');
 }finally{await db.close();}});
test('shared request limits reject repeated requests and invalid tokens never allocate limit records',async()=>{const db=await fixture();try{
 const p=await project(db),s=await slot(db,p,10),g=await guest(db,p,1);
 for(let n=0;n<30;n++)assert(!(await rpc(db,'audition_reservation_view',[g.id,g.token_hash])).error);
 assert.equal((await rpc(db,'audition_reservation_view',[g.id,g.token_hash])).error,'rate_limited');
 // A view rate limit cannot make a successful booking look like a failed save.
 assert.equal((await book(db,g,s.id)).guest.slot_id,s.id);
 for(let n=0;n<9;n++)assert.equal((await book(db,g,s.id)).guest.slot_id,s.id);
 assert.equal((await book(db,g,s.id)).error,'rate_limited');
 await rpc(db,'audition_reservation_view',[id(),'a'.repeat(64)]);assert.equal((await db.query('select count(*)::int n from academy_audition_request_limits')).rows[0].n,2);
 await db.exec("update academy_audition_request_limits set window_start=now()-interval '2 minutes'");assert.equal((await book(db,g,s.id)).guest.slot_id,s.id);
 for(const role of ['anon','authenticated','service_role']){await db.exec('set role '+role);await assert.rejects(rpc(db,'book_audition_slot_internal',[g.id,g.token_hash,s.id,0]));await db.exec('reset role');}
 }finally{await db.close();}});
test('a common opening time and closing time are checked in the database',async()=>{const db=await fixture();try{
 const p=await project(db),s=await slot(db,p),g=await guest(db,p,1);
 await db.query("update academy_audition_projects set opens_at=now()+interval '1 hour' where id=$1",[p]);assert.equal((await book(db,g,s.id)).error,'closed');assert.equal((await rpc(db,'audition_reservation_view',[g.id,g.token_hash])).project.is_open,false);
 await db.query("update academy_audition_projects set opens_at=now()-interval '1 hour',closes_at=now()-interval '1 minute' where id=$1",[p]);assert.equal((await book(db,g,s.id)).error,'closed');
 await db.query('update academy_audition_projects set closes_at=null where id=$1',[p]);assert.equal((await book(db,g,s.id)).guest.slot_id,s.id);
 }finally{await db.close();}});
test('500 queued claim requests preserve ten seats and a 500-recipient invitation queues only once',async()=>{const db=await fixture();try{
 const p=await project(db),s=await slot(db,p,10),guests=[];for(let n=1;n<=500;n++)guests.push(await guest(db,p,n));
 // PGlite serializes these calls; this verifies volume/invariants, not production concurrency or throughput.
 const results=await Promise.all(guests.map(g=>book(db,g,s.id)));assert.equal(results.filter(r=>!r.error).length,10);assert.equal(results.filter(r=>r.error==='full').length,490);
 const count=(await db.query('select count(*)::int n from academy_audition_guests where slot_id=$1',[s.id])).rows[0].n;assert.equal(count,10);
 const campaign=id(),jobs=guests.map(g=>({recipientId:g.id,name:g.name,phone:g.phone,message:'테스트 예약 링크 안내',reservationHash:g.token_hash}));await db.exec('set role service_role');
 const enqueue=()=>rpc(db,'enqueue_academy_sms',[campaign,'test-only','reservation','reservation-invite','가상 예약 초대',jobs]);assert.equal((await enqueue()).total,500);assert.equal((await enqueue()).repeated,true);
 assert.equal((await db.query('select count(*)::int n from academy_sms_jobs')).rows[0].n,500);
 }finally{await db.close();}});
test('busy and rate-limited APIs return retry instructions without exposing personal information in logs',async()=>{
 const logs=[],g={id:id(),token_version:id()},token=core.tokenFor(g,env);
 for(const [error,code] of [['busy',503],['rate_limited',429]]){const handler=core.createGuestHandler({repo:{view:async()=>({error})},log:e=>logs.push(e)});const result=await run(handler,{action:'view',token});assert.equal(result.code,code);assert(result.headers['Retry-After']);}
 assert(logs.every(e=>e.event==='audition_reservation'&&e.duration_ms>=0));assert(!JSON.stringify(logs).includes(token));
});
test('15-minute schedule has five seats per slot, excludes lunch and ends at 19:00',async()=>{const db=await fixture();try{
 const {buildSchedule}=require('../src/reservations/schedule.cjs'),slots=buildSchedule({from:'2026-11-28',to:'2026-12-02'});assert.equal(slots.length,160);assert.equal(slots.reduce((n,s)=>n+s.capacity,0),800);
 assert(slots.every(s=>Date.parse(s.ends_at)-Date.parse(s.starts_at)===15*60000&&s.capacity===5));
 assert.equal(slots[1].starts_at,slots[0].ends_at);
 assert.equal(slots.at(-1).starts_at,'2026-12-02T09:45:00.000Z');
 assert(slots.every(s=>new Date(s.starts_at).getUTCHours()!==3));assert.equal(slots.at(-1).ends_at,'2026-12-02T10:00:00.000Z');
 const p=await project(db),base=Date.now()+86400000,moved=slots.map((s,i)=>({...s,id:id(),starts_at:new Date(base+i*900000).toISOString(),ends_at:new Date(base+(i+1)*900000).toISOString()}));
 assert.equal((await rpc(db,'create_audition_schedule',[p,moved])).created,160);assert.equal((await rpc(db,'create_audition_schedule',[p,moved])).reused,160);
 assert.equal((await rpc(db,'create_audition_schedule',[p,[{...moved[0],capacity:20}]])).error,'duplicate');assert.equal((await db.query('select count(*)::int n from academy_audition_slots')).rows[0].n,160);
 const guests=[];for(let n=1;n<=6;n++)guests.push(await guest(db,p,n));
 const race=await Promise.all(guests.map(g=>book(db,g,moved[0].id)));
 assert.equal(race.filter(r=>!r.error).length,5);assert.equal(race.filter(r=>r.error==='full').length,1);
 const loser=guests[race.findIndex(r=>r.error==='full')];assert.equal((await book(db,loser,moved[1].id)).guest.slot_id,moved[1].id);
 }finally{await db.close();}});

test('admin project detail uses one joined read and retains pagination at the embedded limit',async()=>{
 const projectId=id(),application={created_at:'2026-11-15T01:02:03Z'};
 const guests=Array.from({length:751},(_,index)=>({id:String(index),application}));
 for(const count of [501,751]){
  const paths=[];
  const repo=core.repository({async request(route){
   const url=new URL(route,'https://example.test');
   paths.push(url);
   if(url.pathname.endsWith('/academy_audition_projects')){
    assert.equal(url.searchParams.get('id'),'eq.'+projectId);
    return [{id:projectId,slots:[{id:'slot'}],guests:guests.slice(0,Math.min(count,750))}];
   }
   const offset=Number(url.searchParams.get('offset'));
   return guests.slice(offset,Math.min(count,offset+500));
  }});
  const result=await repo.detail(projectId);
  assert.equal(paths.length,count===501?1:3);
  assert.equal(result.project.id,projectId);
  assert.deepEqual(result.slots,[{id:'slot'}]);
  assert.equal(result.guests.length,count);
  assert.equal(result.guests.at(-1).id,String(count-1));
  assert.equal(result.guests[0].applied_at,'2026-11-15T01:02:03.000Z');
  assert(!('application' in result.guests[0]));
 }
});

test('admin roster reads verified birth data from linked applications and inquiries',async()=>{
 const projectId=id();
 const guests=[
  {id:id(),application:{birth_year:'1995'}},
  {id:id(),application:{birth_date:'1996-04-07',birth_year:'1996'}},
  {id:id(),inquiry:{birth_date:'1990-02-10'}},
  {id:id(),application:{birth_date:'1995-02-29',birth_year:'1995'}},
  {id:id(),application:{birth_year:'2999'}},
  {id:id(),application:{birth_date:'1990-04-07'},inquiry:{birth_date:'1990-02-10'}},
  {id:id()},
  {id:id(),imported_birth_value:'1995-07-04',application:{birth_year:'1995'}},
  {id:id(),imported_birth_value:'1995-07-04',application:{birth_year:'1996'}},
  {id:id(),imported_birth_value:'1997'}
 ];
 const repo=core.repository({async request(route){
  const fields=new URL(route,'https://example.test').searchParams.get('select');
  assert(fields.includes('birth_date:answers->>birthDate,birth_year:answers->>birthYear'));
  assert(fields.includes('inquiry:academy_inquiries(created_at,birth_date)'));
  return [{id:projectId,slots:[],guests}];
 }});
 const result=await repo.detail(projectId);
 assert.deepEqual(result.guests.map(g=>[g.birth_date,g.birth_year]),[
  [null,'1995'],['1996-04-07',null],['1990-02-10',null],[null,'1995'],
  [null,null],[null,null],[null,null],['1995-07-04',null],[null,'1996'],[null,'1997']
 ]);
 assert(result.guests.every(g=>!('application' in g)&&!('inquiry' in g)&&!('imported_birth_value' in g)));
});
