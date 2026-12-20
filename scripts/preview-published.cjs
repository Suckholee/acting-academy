const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../dist-published');const demo=process.argv.includes('--demo');const seedFile=process.argv.find(arg=>arg.startsWith('--seed='))?.slice(7);const demoContent=demo?require('./demo-content.cjs').createDemo(seedFile?JSON.parse(fs.readFileSync(seedFile,'utf8')):undefined):null;
if(demo){process.env.ADMIN_PASSWORD='preview-only';process.env.ADMIN_SESSION_SECRET=crypto.randomBytes(32).toString('hex');}
const auth=require('../api/_admin');if(demo)Object.assign(auth,auth.createAuth(require('./local-admin-store.cjs').createStore()));const demoMembers=demo?require('./demo-members.cjs').createDemo():null;
const demoVideo=demo?require('./demo-video.cjs').createDemo():null;
const demoImages=demo?require('./demo-images.cjs').createDemo():null;
const scope=demo?require('./demo-scope.cjs'):null;const inquiryRepo=demo?scope.inquiryRepository():undefined;const portfolioRepo=demo?scope.portfolioRepository():undefined;const inquiries=require('../api/_inquiries');const portfolioPage=require('../api/portfolio-page').createHandler({repo:portfolioRepo});
const demoApplications=[];
const applicationStore=demo?{ready:()=>true,request:async(route,options)=>{const record=JSON.parse(options.body);demoApplications.push(record);return [{id:record.id}];}}:undefined;
const editorialRepo=demo?require('../api/_editorial').memoryRepository():undefined;
const journal=require('../api/journal').createHandler({repo:editorialRepo});
const auditionRepo=demo?require('../api/_audition').memoryRepository():undefined;
const castingDemo=demo?require('./demo-casting.cjs').createDemo({showcase:process.argv.includes('--casting-showcase')}):null;
const castingOptions=demo?{demo:true,repo:castingDemo.repo,storage:castingDemo.storage,limit:async()=>{}}:{};
const castingPage=require('../api/casting-page').createHandler(castingOptions);
const handlers={'/api/admin-traffic-reports':require('../api/admin-traffic-reports'),'/api/admin-messages':demo?require('./demo-messaging.cjs').createDemo():require('../api/admin-messages'),'/api/admin-article-stats':require('../api/admin-article-stats'),'/api/admin-casting-sms':require('../api/admin-casting-sms'),'/api/instagram':require('../api/instagram'),'/api/admin-instagram':require('../api/admin-instagram'),'/api/admin-casting-settings':require('../api/admin-casting-settings').createHandler(castingOptions),'/api/casting-edit':require('../api/casting-edit').createHandler(castingOptions),'/api/admin-casting-workflow':require('../api/admin-casting-workflow').createHandler(castingOptions),'/api/admin-casting-summary':require('../api/admin-casting-summary').createHandler(castingOptions),'/api/casting':require('../api/casting').createHandler(castingOptions),'/api/admin-casting':require('../api/admin-casting').createHandler(castingOptions),'/api/ai-audition':require('../api/ai-audition').createHandler({repo:auditionRepo,demo}),'/api/admin-audition':require('../api/admin-audition').createHandler({repo:auditionRepo}),'/api/admin-editorial-image':require('../api/admin-editorial-image').createHandler({demo}),'/api/admin-editorial':require('../api/admin-editorial').createHandler({repo:editorialRepo,demo}),'/api/journal':journal,'/api/course-application':require('../api/course-application').createHandler({store:applicationStore,limit:demo?async()=>0:undefined}),'/api/member-inquiries':inquiries.createHandler({repo:inquiryRepo,identify:demo?async req=>demoMembers.identify(req):undefined,answer:demo?async(req,text)=>inquiries.generate(req,text,true):undefined}),'/api/admin-member-inquiries':inquiries.createHandler({admin:true,repo:inquiryRepo}),'/api/portfolio':require('../api/portfolio').createHandler({repo:portfolioRepo}),'/api/portfolio-page':portfolioPage,'/api/admin-application-sources':require('../api/admin-application-sources'),'/api/admin-engagement':require('../api/admin-engagement'),'/api/admin-visitor-sources':require('../api/admin-visitor-sources'),'/api/admin-visitor-stats':require('../api/admin-visitor-stats'),'/api/member-auth':require('../api/member-auth'),'/api/event-application':require('../api/event-application'),'/api/admin-event-applications':require('../api/admin-event-applications'),'/api/admin-consultation-notes':require('../api/admin-consultation-notes').createHandler({store:demo?require('./demo-consultation-rooms.cjs').createStore():undefined}),'/api/admin-consultation':require('../api/admin-consultation').createHandler({roomStore:demo?require('./demo-consultation-rooms.cjs').createStore():undefined}),'/api/admin-inline-ai':require('../api/admin-inline-ai').createHandler({demo}),'/api/admin-video-upload':demo?demoVideo.config:require('../api/admin-video-upload'),'/api/admin-content-history':demo?demoContent.history:require('../api/admin-content-history'),'/api/admin-inquiries':demo?require('./demo-inquiries.cjs').createDemo():require('../api/admin-inquiries'),'/api/ai-assistant':require('../api/ai-assistant').createHandler({demo}),'/api/member-config':require('../api/member-config'),'/api/member-account':require('../api/member-account'),'/api/admin-members':require('../api/admin-members'),'/api/materials-config':require('../api/materials-config'),'/api/admin-auth':require('../api/admin-auth'),'/api/site-content':require('../api/site-content'),'/api/admin-upload':demo?demoImages.upload:require('../api/admin-upload')};
const reservationsDemo=demo?require('./demo-reservations.cjs').createDemo({showcase:process.argv.includes('--reservation-showcase')}):null;
if(demo&&process.argv.includes('--reservation-showcase'))handlers['/api/admin-messages']=reservationsDemo.messages;
handlers['/api/admin-audition-reservations']=demo?reservationsDemo.admin:require('../api/admin-audition-reservations');
handlers['/api/audition-reservations']=demo?reservationsDemo.guest:require('../api/audition-reservations');
handlers['/api/admin-audition-gmail']=demo?reservationsDemo.gmail:require('../api/admin-audition-gmail');
const memberPortfolio=require('../api/member-portfolio');
handlers['/api/member-portfolio']=demo?memberPortfolio.createHandler({
  repo:memberPortfolio.demoRepository(),
  identify:async req=>demoMembers.identify(req)
}):memberPortfolio;
http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');res.status=n=>{res.statusCode=n;return res;};res.json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));return res;};
 if(demo&&await castingDemo.serve(req,res))return;
 if(url.pathname==='/auditions'||url.pathname.startsWith('/auditions/')||url.pathname==='/auditions-sitemap.xml')return await castingPage(req,res);
 if(url.pathname==='/journal-sitemap.xml'){req.url='/api/journal?sitemap=1';return await journal(req,res);}
 if(url.pathname==='/journal'||url.pathname.startsWith('/journal/'))return await journal(req,res);
 if(/^\/(student-profiles|student-works)\/[0-9a-f-]+$/i.test(url.pathname))return await portfolioPage(req,res);
 if(demo&&url.pathname==='/api/admin-video-file')return await demoVideo.upload(req,res);
 if(demo&&demoImages.serve(req,res,url.pathname))return;
 if(demo&&demoVideo.serve(req,res,url.pathname))return;
 if(handlers[url.pathname]||(demo&&url.pathname==='/api/member-demo')){
  let data=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>3*1024*1024)return res.status(413).json({error:'요청이 너무 큽니다.'});data.push(chunk);}req.body=Buffer.concat(data).toString();
  if(demo&&url.pathname==='/api/admin-visitor-stats'){if(!await auth.requireAdmin(req,res))return;return res.json({demo:true,todayVisitors:12,totalVisitors:37,date:new Date(Date.now()+9*3600000).toISOString().slice(0,10),startedOn:'2026-10-29',timezone:'Asia/Seoul',updatedAt:new Date().toISOString()});}
  if(demo&&url.pathname==='/api/member-config')return res.json({demo:true,ready:true,providers:['google','kakao'],policiesReady:false});
  if(demo&&url.pathname==='/api/member-demo')return demoMembers(req,res);
  if(demo&&url.pathname==='/api/admin-members'){if(!await auth.requireAdmin(req,res))return;if(req.method==='GET'){const q=url.searchParams.get('q')||'',offset=Math.max(0,Number(url.searchParams.get('offset'))||0);return res.json({members:demoMembers.list(q,offset),offset});}if(req.method!=='PATCH')return res.status(405).json({error:'지원하지 않는 요청입니다.'});const body=auth.body(req);if(!['active','inactive','withdrawal_requested'].includes(body.status))return res.status(400).json({error:'상태 오류'});const member=demoMembers.update(body.id,body.status);return member?res.json({member}):res.status(404).json({error:'회원을 찾을 수 없습니다.'});}
  if(demo&&url.pathname==='/api/site-content')return demoContent.content(req,res);
  return await handlers[url.pathname](req,res);
 }
 let name=path.resolve(root,'.'+decodeURIComponent(url.pathname));if(!name.startsWith(root+path.sep)&&name!==root)return res.status(403).end();
 if(name===root)name=path.join(root,'index.html');if(!path.extname(name))name+='.html';
 fs.readFile(name,(err,data)=>{if(err)return res.status(404).end('Not found');res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm'})[path.extname(name)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(data);});
 }catch{return res.status(400).json({error:'요청을 처리하지 못했습니다.'});}
}).listen(Number(process.env.KJT_PREVIEW_PORT)||4174,'127.0.0.1',()=>console.log('http://127.0.0.1:'+(Number(process.env.KJT_PREVIEW_PORT)||4174)+(demo?' — local demo, password: preview-only; memory only':'')));
