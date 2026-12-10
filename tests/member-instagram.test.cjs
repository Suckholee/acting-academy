const {test}=require('node:test');
const assert=require('node:assert/strict');
const {emptyPortfolio,portfolioData,portfolioVideo,MAX_VIDEOS}=require('../src/members/portfolio-model.cjs');
const {createHandler,demoRepository}=require('../api/member-portfolio');
const reel='https://www.instagram.com/reel/ActingDemo_1/';
const documentWith=videos=>({...emptyPortfolio('연기 학생'),videos});

test('Instagram links are canonical, bounded and cannot contain credentials or foreign hosts',()=>{
  assert.equal(portfolioVideo('https://instagram.com/reel/ActingDemo_1?igsh=secret#fragment').src,reel);
  for(const url of ['http://instagram.com/reel/abc/','https://instagram.com.evil.test/reel/abc/','https://instagram.com@evil.test/reel/abc/','https://user:pass@instagram.com/reel/abc/','https://instagram.com:444/reel/abc/','https://instagram.com/kactstar/','https://instagram.com/stories/name/123/','javascript:alert(1)','https://instagram.com/reel/abc/extra'])assert.equal(portfolioVideo(url),null,url);
  assert.equal(portfolioVideo('https://www.youtube.com/watch?v=aqz-KE-bpKQ').kind,'youtube');
  assert.equal(portfolioVideo('https://example.test/video.mp4').kind,'file');
  const saved=portfolioData(documentWith([{title:' 독백 ',url:reel+'?igsh=tracking'}]));
  assert.deepEqual(saved.videos,[{title:'독백',url:reel}]);
  assert.equal(portfolioData(documentWith([{title:'하나',url:reel},{title:'중복',url:'https://instagram.com/p/ActingDemo_1/'}])),null);
  assert.equal(portfolioData(documentWith(Array.from({length:MAX_VIDEOS+1},(_,i)=>({title:'연기',url:'https://instagram.com/reel/Video'+i+'/'})))),null);
});

test('Instagram links persist per member, reject stale updates, and can be removed without file storage',async()=>{
  const repo=demoRepository();
  const make=id=>createHandler({repo,identify:async()=>({user_id:id,name:'학생',status:'active',consented_at:'2026-11-15',verified:true})});
  const one=make('00000000-0000-4000-8000-000000000001'),two=make('00000000-0000-4000-8000-000000000002');
  async function call(handler,method='GET',body){const res={code:200,setHeader(){},status(n){this.code=n;return this;},json(data){this.data=data;}};await handler({method,url:'/api/member-portfolio',headers:{host:'localhost'},body},res);return res;}
  const document=documentWith([{title:'학생 독백',url:reel}]);
  assert.equal((await call(one,'PUT',{document,revision:0})).code,200);
  assert.deepEqual((await call(one)).data.document.videos,document.videos);
  assert.deepEqual((await call(one)).data.attachments,[]);
  assert.deepEqual((await call(two)).data.document.videos,[]);
  assert.equal((await call(one,'PUT',{document,revision:0})).code,409);
  assert.equal((await call(one,'PUT',{document:documentWith([]),revision:1})).code,200);
  assert.deepEqual((await call(one)).data.document.videos,[]);
});

test('member screen adds and removes links, survives reload, and never loads Instagram media',async()=>{
  const {parseHTML}=require('linkedom'),{buildSync}=require('esbuild'),vm=require('node:vm');
  const {document,window}=parseHTML('<html><body><main></main></body></html>');
  const built=buildSync({entryPoints:['src/members/portfolio.cjs'],bundle:true,write:false,format:'cjs'}).outputFiles[0].text;
  const module={exports:{}};
  let saved={document:emptyPortfolio('학생'),revision:0,attachments:[]};
  const calls=[];
  let fail=false;
  vm.runInNewContext(built,{module,document,URL,fetch:async(url,options)=>{
    calls.push([url,options]);
    if(options.method==='PUT'){
      if(fail)return {ok:false,json:async()=>({error:'다른 창에서 저장했습니다.'})};
      const body=JSON.parse(options.body);
      saved={...saved,document:portfolioData(body.document),revision:body.revision+1};
    }
    return {ok:true,json:async()=>saved};
  }});
  const root=document.querySelector('main');
  await module.exports.mountPortfolio(root,async()=>'member-token')();
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const add=async(title,url)=>{const form=root.querySelector('form');const fields=form.querySelectorAll('input');fields[0].value=title;fields[1].value=url;form.dispatchEvent(new window.Event('submit',{cancelable:true}));await tick();};
  await add('잘못된 주소','https://instagram.com/student/');
  assert.equal(saved.document.videos.length,0);
  fail=true;
  await add('실패시 보존',reel);
  assert.equal(root.querySelector('form input').value,'실패시 보존');
  assert.equal(root.querySelector('button[type=submit]').disabled,false);
  fail=false;
  await add('<img src=x onerror=alert(1)>',reel+'?igsh=tracking');
  assert.equal(saved.document.videos.length,1);
  assert.equal(root.querySelector('iframe,video,img'),null);
  assert.equal(root.querySelector('a[href="'+reel+'"]').getAttribute('rel'),'noopener noreferrer');
  await add('중복',reel);
  assert.equal(saved.document.videos.length,1);
  root.replaceChildren();
  await module.exports.mountPortfolio(root,async()=>'member-token')();
  assert(root.textContent.includes('<img src=x onerror=alert(1)>'));
  root.querySelector('button[aria-label$="링크 삭제"]').click();
  await tick();
  assert.equal(saved.document.videos.length,0);
  assert(calls.every(([url])=>url==='/api/member-portfolio'));
  assert(calls.every(([,options])=>options.headers.Authorization==='Bearer member-token'));
});
