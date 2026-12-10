const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {parseHTML}=require('linkedom');
const {buildSync}=require('esbuild');
const vm=require('node:vm');

test('Google web preparation keeps phone and personal message paired, expires copies and never sends',async()=>{
 const {document}=parseHTML('<html><body><main></main></body></html>');
 const context={document,console};vm.createContext(context);
 const code=buildSync({entryPoints:['src/messaging/google-web.js'],bundle:true,write:false,format:'iife',globalName:'web'}).outputFiles[0].text;
 vm.runInContext(code,context);const parent=document.querySelector('main'),copied=[];let clock=1,refreshed=0;
 const jobs=[{name:'가상 A',phone:'01000000001',message:'가상 A 개인 링크 #a'},{name:'가상 B',phone:'01000000002',message:'가상 B 개인 링크 #b'}];
 context.web.googleWebPreparation(parent,{jobs,expires:10},{copy:async value=>copied.push(value),now:()=>clock,refresh:()=>refreshed++});
 const click=async text=>{const button=[...parent.querySelectorAll('button')].find(b=>b.textContent===text);assert(button);await button.onclick();};
 assert.equal(parent.querySelector('a').href,'https://messages.google.com/web/');
 await click('번호 복사');await click('개인 문구 복사');await click('다음 사람');
 await click('번호 복사');await click('개인 문구 복사');
 assert.deepEqual(copied,[jobs[0].phone,jobs[0].message,jobs[1].phone,jobs[1].message]);
 assert.match(parent.textContent,/발송 완료로 기록되지 않/);
 clock=11;await click('개인 문구 복사');assert.equal(copied.length,4);assert.match(parent.querySelector('[role=status]').textContent,/10분/);
 await click('최신 명단·링크 다시 확인');assert.equal(refreshed,1);
});

test('reservation send endpoint rejects gateway delivery even with an enabled device; other sources remain supported',async()=>{
 const {createHandler}=require('../api/admin-messages');const calls=[];
 const handler=createHandler({store:{request:async route=>{calls.push(route);throw Error('no writes permitted');}},env:{ADMIN_SESSION_SECRET:'fake-test-secret',SMS_MANUAL_ENABLED:'true'},requireAdmin:async()=>true});
 const response={code:200,setHeader(){},status(n){this.code=n;return this;},json(value){this.data=value;return this;}};
 await handler({method:'POST',url:'/api/admin-messages',body:{action:'send',source:'reservation',ids:[randomUUID()],templateId:'reservation-invite',text:'가상 예약 안내문입니다.',requestId:randomUUID(),proof:'old-preview-proof'}},response);
 assert.equal(response.code,409);assert.match(response.data.error,/Google 메시지 웹/);assert.deepEqual(calls,[]);
});

test('changed reservation details block copying the previously prepared message',async()=>{
 const {document}=parseHTML('<html><body><main></main></body></html>');const context={document,console};vm.createContext(context);
 vm.runInContext(buildSync({entryPoints:['src/messaging/google-web.js'],bundle:true,write:false,format:'iife',globalName:'web'}).outputFiles[0].text,context);
 const parent=document.querySelector('main'),copied=[];
 context.web.googleWebPreparation(parent,{jobs:[{name:'가상 신청자',phone:'01000000001',message:'이전 예약 안내',messageStage:'confirmed'}],expires:10},{now:()=>1,copy:async text=>copied.push(text),validate:async()=>{throw Error('예약 일정이 바뀌었습니다. 다시 확인해주세요.');}});
 await [...parent.querySelectorAll('button')].find(b=>b.textContent==='개인 문구 복사').onclick();
 assert.equal(copied.length,0);assert.match(parent.querySelector('[role=status]').textContent,/예약 일정이 바뀌/);
});
