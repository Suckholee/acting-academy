const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {syncApplications}=require('../api/_audition-intake');
const project=randomUUID(),call=randomUUID(),app=randomUUID(),env={ADMIN_SESSION_SECRET:'test-secret'.repeat(5)};
test('new application enters only its project, preserves duplicate links and holds ambiguous contacts without sending',async()=>{
 let apps=[{id:app,answers:{name:'가상 신청자',phone:'010-0000-0001'}}],guests=[],writes=[];
 const store={async request(route,options){if(route.includes('/academy_audition_projects?'))return [{id:project,call_id:call}];if(route.includes('/academy_casting_applications?')){assert(route.includes('call_id=eq.'+call));return apps;}if(route.includes('/academy_audition_guests?'))return guests;if(route.endsWith('/import_audition_guest')){const g=JSON.parse(options.body).p_data;writes.push(g);guests.push(g);return {status:'created',id:g.id};}throw Error(route);}};
 let result=await syncApplications(project,{store,env});assert.equal(result.created,1);assert.equal(writes.length,1);assert.equal(writes[0].application_id,app);assert.equal(writes[0].project_id,project);assert.equal(writes[0].phone,'01000000001');assert.match(writes[0].token_hash,/^[a-f0-9]{64}$/);
 const token=writes[0].token_hash;await syncApplications(project,{store,env});assert.equal(writes.length,1);assert.equal(guests[0].token_hash,token);
 apps.push({id:randomUUID(),answers:{name:'다른 이름',phone:'01000000001'}});result=await syncApplications(project,{store,env});assert.equal(result.created,0);assert.equal(result.review.length,2);assert.equal(writes.length,1);
});
test('saved application still succeeds if invitation sync fails, allowing later reconciliation',async()=>{
 const {repository}=require('../api/_casting');const messages=[],old=console.warn;console.warn=m=>messages.push(m);
 try{const repo=repository({async request(route){if(route.endsWith('submit_casting_application'))return {id:app};throw Error('temporarily offline');}});assert.deepEqual(await repo.submit({id:call,revision:0},{name:'가상'},{}),{id:app});assert.equal(messages.length,1);assert(!messages[0].includes('가상'));}finally{console.warn=old;}
});
test('external roster review holds survive website reconciliation without revoking existing links',async()=>{
 let writes=0;const store={async request(route){if(route.includes('/academy_audition_projects?'))return [{id:project,call_id:call,intake_hold_phones:['01000000001']}];if(route.includes('/academy_casting_applications?'))return [{id:app,answers:{name:'가상 신청자',phone:'01000000001'}}];if(route.includes('/academy_audition_guests?'))return [];writes++;throw Error('must not mutate held records');}};
 const result=await syncApplications(project,{store,env});assert.equal(result.created,0);assert.equal(result.review.length,1);assert.match(result.review[0].issue,/보류/);assert.equal(writes,0);
});
test('manual Google sent acknowledgement is authenticated, hash-bound, and never writes an SMS job',async()=>{
 const {createHandler}=require('../api/admin-messages');let writes=0;const handler=createHandler({requireAdmin:async()=>true,store:{async request(route,options){if(!options){if(route.includes('/academy_audition_projects?'))return [{id:project,intake_hold_phones:[]}];if(route.includes('/academy_audition_guests?'))return [{id:app,project_id:project,name:'가상 지원자',phone:'01000000001',token_hash:'a'.repeat(64),token_version:'test',slot_id:null}];throw Error(route);}assert(route.includes('/academy_audition_guests?'));assert(route.includes('token_hash=eq.'+'a'.repeat(64)));assert(route.includes('revoked=eq.false'));assert.equal(options.method,'PATCH');writes++;return [{id:app}];}},env});
 const run=async body=>{const res={code:200,setHeader(){},status(n){this.code=n;return this;},json(data){this.data=data;return this;}};await handler({method:'POST',url:'/api/admin-messages',body},res);return res;};
 const body={action:'confirm_web_sent',source:'reservation',id:app,hash:'a'.repeat(64)};
 assert.equal((await run(body)).code,400);assert.equal(writes,0);assert.equal((await run({...body,confirmed:true})).code,200);assert.equal(writes,1);
});
test('administrator sees pending applicants before a slow reconciliation and polling never overlaps it',async()=>{
 const {parseHTML}=require('linkedom'),{buildSync}=require('esbuild'),vm=require('node:vm');
 const {document}=parseHTML('<html><body><main id="reservation-admin"></main></body></html>');
 const data={project:{id:project,title:'가상 오디션',is_open:false},guests:[{id:app,name:'가상 지원자',phone:'01000000001',source:'casting',invitation_status:'pending'}],slots:[]};let tick,syncCalls=0,resolveSync;
 const context={document,URL,URLSearchParams,Intl,Date,AbortController,console,location:{search:'?projectId='+project,href:'https://example.test/admin/audition-reservations?projectId='+project},history:{replaceState(){}},setTimeout,clearTimeout,setInterval:fn=>{tick=fn;},fetch:async(url,options)=>{if(options.method==='POST'){syncCalls++;return new Promise(resolve=>{resolveSync=()=>resolve({ok:true,json:async()=>({created:0,review:[]})});});}return {ok:true,json:async()=>url.includes('?projectId')?structuredClone(data):{projects:[data.project]}};}};
 vm.createContext(context);vm.runInContext(buildSync({entryPoints:['src/reservations/admin.js'],bundle:true,write:false,format:'iife'}).outputFiles[0].text,context);
 await new Promise(resolve=>setImmediate(resolve));assert.match(document.body.textContent,/발송 대기 1명/);assert.equal(syncCalls,1);await tick();assert.equal(syncCalls,1);resolveSync();await new Promise(resolve=>setImmediate(resolve));
 const scroller=document.querySelector('.guest-database .reservation-table-scroll');
 const firstRow=scroller.querySelector('tbody tr').dataset.guestId;
 data.guests.unshift({...data.guests[0],id:randomUUID(),name:'추가 지원자'});
 await tick();
 assert.equal(document.querySelector('.guest-database .reservation-table-scroll'),scroller);
 assert.equal(scroller.querySelectorAll('tbody tr').length,2);
 assert.equal(scroller.querySelectorAll('tbody tr')[1].dataset.guestId,firstRow);
 resolveSync();await new Promise(resolve=>setImmediate(resolve));
});
