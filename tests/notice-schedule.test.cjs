const {test}=require('node:test'),assert=require('node:assert/strict');
const {validSchedule,noticeState,fromKorea,toKorea,nextNoticeChange}=require('../src/published-editor/notice-schedule.cjs');
const {encode,decode,publicPages,catalog}=require('../src/published-editor/collection-model.cjs');
const registry=require('../content/editor-registry.json'),{valid}=require('../api/site-content');
const start='2026-11-01T01:00:00.000Z',end='2026-11-01T02:00:00.000Z';
function record(){const module=Object.values(registry.modules).find(m=>m.collectionKind==='notices');return {id:'item-reserved',template:module.id,visible:true,category:'',detail:'',values:{'h2-1':'예약된 공지','p-1':'2026-11-01','p-2':'미공개 본문'},notice:{start,end,placement:'popup',image:'/poster.jpg',link:'/apply'}};}
test('Korea input, invalid dates, reversed intervals and unsafe links are checked',()=>{
 assert.equal(fromKorea('2026-11-01T10:00'),start);assert.equal(toKorea(start),'2026-11-01T10:00');assert.equal(fromKorea('2026-02-30T12:00'),null);
 const r=record();assert.ok(validSchedule(r.notice));for(const n of [{...r.notice,end:start},{...r.notice,start:'2026-02-30T00:00:00.000Z'},{...r.notice,link:'javascript:alert(1)'},{...r.notice,link:'//evil.test'},{...r.notice,image:'data:image/png,abc'}])assert.equal(validSchedule(n),false);
 assert.ok(valid({'/collections/notices-1':encode('notices-1',[r])}));
});
test('publication boundaries hide body and old overrides before start and at end',()=>{
 const r=record(),module=registry.modules[r.template],pages={'/collections/notices-1':encode('notices-1',[r]),'/notices':[{key:module.fields[0].key,type:'text',value:'미공개 본문'}]};
 for(const [now,exposed,state]of [[Date.parse(start)-1,false,'예약'],[Date.parse(start),true,'게시 중'],[Date.parse(end)-1,true,'게시 중'],[Date.parse(end),false,'종료']]){assert.equal(noticeState(r,now),state);const out=publicPages(pages,registry.modules,now);assert.equal(decode(out['/collections/notices-1'],registry.modules,catalog.find(c=>c.kind==='notices')).length,exposed?1:0);if(!exposed)assert.ok(!JSON.stringify(out).includes('미공개 본문'));}
 assert.equal(nextNoticeChange(pages,Date.parse(start)-1),start);assert.equal(nextNoticeChange(pages,Date.parse(start)),end);assert.equal(nextNoticeChange(pages,Date.parse(end)),null);
 r.visible=false;assert.equal(noticeState(r,Date.parse(start)),'비공개');assert.equal(pages['/notices'].length,1);
});

test('public CMS requests keep scheduled bodies private even with an administrator cookie',async()=>{
 const auth=require('../api/_admin'),store=require('../api/_cms-store'),handler=require('../api/site-content');
 const before=[auth.authenticated,store.ready,store.request];const r=record();r.notice={...r.notice,start:'2099-01-01T00:00:00.000Z',end:''};
 try{auth.authenticated=async()=>true;store.ready=()=>true;store.request=async()=>[{value:{'/collections/notices-1':encode('notices-1',[r])},revision:1}];
 const response=()=>({setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;return this;}});
 const admin=response();await handler({method:'GET',url:'/api/site-content',headers:{}},admin);assert.ok(JSON.stringify(admin.data).includes('미공개 본문'));
 const publicData=response();await handler({method:'GET',url:'/api/site-content?public=1',headers:{}},publicData);assert.ok(!JSON.stringify(publicData.data).includes('미공개 본문'));assert.equal(publicData.data.nextNoticeChange,r.notice.start);
 }finally{[auth.authenticated,store.ready,store.request]=before;}
});
