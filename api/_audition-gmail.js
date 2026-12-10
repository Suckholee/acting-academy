const crypto=require('node:crypto'),auth=require('./_admin'),db=require('./_cms-store');
const {tokenFor,hashToken}=require('./_audition-reservations');
const {parseMail}=require('../src/reservations/mail-parser.cjs');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const subjectKey=value=>String(value||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
const excludedLabels=['SENT','DRAFT','SPAM','TRASH'];
const hasExcludedLabel=message=>(message.labelIds||[]).some(label=>excludedLabels.includes(label));
const SCOPE='https://www.googleapis.com/auth/gmail.readonly';
const fail=(status,message)=>Object.assign(Error(message),{status});
function crypt(value,env,decrypt=false){
 if(!env.GMAIL_TOKEN_ENCRYPTION_KEY||! /^[a-f0-9]{64}$/i.test(env.GMAIL_TOKEN_ENCRYPTION_KEY))throw fail(503,'Gmail 연결 보관 설정이 필요합니다.');
 const key=Buffer.from(env.GMAIL_TOKEN_ENCRYPTION_KEY,'hex');
 if(decrypt){const [iv,tag,data]=value.split('.').map(v=>Buffer.from(v,'base64url'));const cipher=crypto.createDecipheriv('aes-256-gcm',key,iv);cipher.setAuthTag(tag);return Buffer.concat([cipher.update(data),cipher.final()]).toString();}
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv),data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(v=>v.toString('base64url')).join('.');
}
function config(env){const origin=new URL(env.ACADEMY_SITE_URL||'https://www.kactstar.com');if(origin.protocol!=='https:'||origin.pathname!=='/')throw fail(503,'학원 사이트 주소 설정을 확인해주세요.');if(!env.GMAIL_CLIENT_ID||!env.GMAIL_CLIENT_SECRET||!env.GMAIL_TOKEN_ENCRYPTION_KEY)throw fail(503,'Gmail 연결을 위한 서버 설정이 필요합니다.');return {origin:origin.origin,redirect:origin.origin+'/api/admin-audition-gmail?action=callback',email:'kactstar@gmail.com'};}
async function jsonFetch(fetcher,url,options={}){const r=await fetcher(url,{...options,signal:AbortSignal.timeout(15000)});if(!r.ok)throw fail(503,'Gmail에 연결하지 못했습니다. 연결 상태와 읽기 권한을 확인해주세요.');return r.json();}
function provider(env=process.env,fetcher=fetch){return {
 exchange:code=>jsonFetch(fetcher,'https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code,client_id:env.GMAIL_CLIENT_ID,client_secret:env.GMAIL_CLIENT_SECRET,redirect_uri:config(env).redirect,grant_type:'authorization_code'})}),
 refresh:token=>jsonFetch(fetcher,'https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({refresh_token:token,client_id:env.GMAIL_CLIENT_ID,client_secret:env.GMAIL_CLIENT_SECRET,grant_type:'refresh_token'})}),
 get:(token,path)=>jsonFetch(fetcher,'https://gmail.googleapis.com/gmail/v1/users/me/'+path,{headers:{Authorization:'Bearer '+token}})
};}
function repository(store=db){return {
 connection:async()=>(await store.request('/rest/v1/academy_gmail_connection?id=eq.academy&select=*'))[0],
 saveConnection:row=>store.request('/rest/v1/academy_gmail_connection?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({id:'academy',...row})}),
 disconnect:()=>store.request('/rest/v1/academy_gmail_connection?id=eq.academy',{method:'DELETE'}),
 projects:()=>store.request('/rest/v1/academy_audition_projects?mail_enabled=eq.true&select=id,title,mail_subject,mail_last_sync&order=mail_last_sync.asc.nullsfirst,id&limit=500'),
 async knownMessageIds(mailbox,messageIds){
  if(!messageIds.length)return [];
  const query=new URLSearchParams({mailbox:'eq.'+mailbox,message_id:'in.('+messageIds.map(id=>JSON.stringify(id)).join(',')+')',select:'message_id'});
  const rows=await store.request('/rest/v1/academy_audition_mail?'+query);
  return rows.map(row=>row.message_id);
 },
 detail:async id=>(await store.request('/rest/v1/academy_audition_projects?id=eq.'+id+'&select=*'))[0],
 queue:id=>store.request('/rest/v1/academy_audition_mail?project_id=eq.'+id+'&select=id,subject,sender,received_at,excerpt,candidate,reason,status,guest_id,message_id&order=created_at.desc&limit=200'),
 settings:(b)=>store.request('/rest/v1/rpc/save_audition_mail_settings',{method:'POST',body:JSON.stringify({p_id:b.project_id,p_subject:b.subject.trim(),p_since:new Date(b.since).toISOString(),p_enabled:b.enabled,p_revision:b.revision})}),
 move:(id,project,target)=>store.request('/rest/v1/academy_audition_mail?id=eq.'+id+'&project_id=eq.'+project+'&status=eq.review',{method:'PATCH',body:JSON.stringify({project_id:target,reason:'프로젝트 이동 · 신청자 정보를 확인해주세요.'})}),
 update:(id,data)=>store.request('/rest/v1/academy_audition_projects?id=eq.'+id,{method:'PATCH',body:JSON.stringify(data)}),
 claim:(id,lease)=>store.request('/rest/v1/rpc/claim_audition_mail_sync',{method:'POST',body:JSON.stringify({p_project:id,p_lease:lease})}),
 release:(id,lease,data)=>store.request('/rest/v1/academy_audition_projects?id=eq.'+id+'&mail_lease=eq.'+lease,{method:'PATCH',body:JSON.stringify({...data,mail_lease:null,mail_leased_at:null})}),
 async ingest(data,approve=false){
  if(approve){
   const [mail]=await store.request('/rest/v1/academy_audition_mail?id=eq.'+data.mail_id+'&project_id=eq.'+data.project_id+'&select=threadId:candidate->>threadId');
   if(mail?.threadId)data={...data,candidate:{...data.candidate,threadId:mail.threadId}};
  }
  return store.request('/rest/v1/rpc/import_audition_mail',{method:'POST',body:JSON.stringify({p_data:data,p_approve:approve})});
 },
 ignore:(id,project)=>store.request('/rest/v1/academy_audition_mail?id=eq.'+id+'&project_id=eq.'+project+'&status=eq.review',{method:'PATCH',body:JSON.stringify({status:'ignored'})})
};}
function invitation(env){const guest={id:crypto.randomUUID(),token_version:crypto.randomBytes(24).toString('hex')};return {guest_id:guest.id,token_version:guest.token_version,token_hash:hashToken(tokenFor(guest,env))};}
async function syncProject(id,{repo=repository(),google=provider(),env=process.env,deadline=Date.now()+220000}={}){
 const connection=await repo.connection();if(!connection||connection.email!=='kactstar@gmail.com')throw fail(409,'학원 Gmail을 먼저 연결해주세요.');
 const lease=crypto.randomUUID(),project=await repo.claim(id,lease);if(!project?.id)return {busy:true};
 try{
  const token=await google.refresh(crypt(connection.encrypted_token,env,true));const profile=await google.get(token.access_token,'profile');if(profile.emailAddress?.toLowerCase()!==connection.email)throw fail(409,'연결된 Gmail 계정이 학원 계정과 다릅니다.');
  const rules=await repo.projects();
  const since=Math.max(Date.parse(project.mail_since),Date.parse(project.mail_checkpoint||project.mail_since)-15*60000);
  const until=Date.parse(project.mail_until);
  // Gmail's subject search can miss Korean project names joined to neighboring words.
  const q='in:anywhere -in:spam -in:trash -in:sent -in:drafts after:'+Math.floor(since/1000)+' before:'+Math.ceil(until/1000);
  const params=new URLSearchParams({q,maxResults:'40',...(project.mail_page?{pageToken:project.mail_page}:{})});
  const batch=await google.get(token.access_token,'messages?'+params);
  const projectKey=subjectKey(project.mail_subject);
  const messageIds=(batch.messages||[]).map(item=>item.id);
  const alreadySeen=new Set(await repo.knownMessageIds(connection.email,messageIds));
  const metadataParams='?'+new URLSearchParams({format:'metadata',metadataHeaders:'Subject'});
  let imported=0,review=0;
  for(let offset=0;offset<messageIds.length;offset+=8){
   if(Date.now()>deadline)throw fail(503,'메일을 나누어 처리하고 있습니다. 잠시 후 다시 가져와주세요.');
   const candidates=messageIds.slice(offset,offset+8).filter(messageId=>!alreadySeen.has(messageId));
   const matches=await Promise.all(candidates.map(async messageId=>{
    const path='messages/'+encodeURIComponent(messageId);
    const metadata=await google.get(token.access_token,path+metadataParams);
    if(hasExcludedLabel(metadata))return null;
    const subject=metadata.payload?.headers?.find(header=>header.name.toLowerCase()==='subject')?.value;
    if(!projectKey||!subjectKey(subject).includes(projectKey))return null;
    const message=await google.get(token.access_token,path+'?format=full');
    if(hasExcludedLabel(message))return null;
    return {messageId,parsed:parseMail(message)};
   }));
   for(const match of matches){
    if(!match)continue;
    const {messageId,parsed}=match;
    const normalized=subjectKey(parsed.subject);
    if(!normalized.includes(projectKey))continue;
    const matchingRules=rules.filter(rule=>{const key=subjectKey(rule.mail_subject);return key&&normalized.includes(key);});
    if(matchingRules.length!==1)parsed.reason='여러 프로젝트명과 일치합니다. 프로젝트를 확인해주세요.';
    const result=await repo.ingest({...parsed,...invitation(env),mail_id:crypto.randomUUID(),project_id:id,mailbox:connection.email,message_id:messageId});
    if(result.error)throw fail(409,'메일 등록 설정이 변경되었습니다. 다시 확인해주세요.');
    if(result.status==='imported')imported++;
    if(result.status==='review')review++;
   }
  }
  await repo.release(id,lease,{mail_page:batch.nextPageToken||null,mail_until:batch.nextPageToken?project.mail_until:null,...(!batch.nextPageToken?{mail_checkpoint:project.mail_until}:{}),mail_last_sync:new Date().toISOString(),mail_error:null});
  return {imported,review,more:!!batch.nextPageToken};
 }catch(e){await repo.release(id,lease,{mail_last_sync:new Date().toISOString(),mail_error:'연결 또는 동기화 실패 · 다시 연결하거나 다시 확인해주세요.'});throw e;}
}
function createHandler({repo=repository(),google=provider(),env=process.env,requireAdmin=(...args)=>auth.requireAdmin(...args)}={}){return async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');
 try{
  // The OAuth callback is authorized by a short-lived signed HttpOnly state cookie.
  // Strict admin cookies are absent on cross-site callbacks; never redirect to a supplied URL.
  const params=new URL(req.url,'https://www.kactstar.com').searchParams;
  if(req.method==='GET'&&params.get('action')==='callback'){
   const state=params.get('state')||'',cookie=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('kjt_gmail_state='))?.slice(16)||'';
   const [expires,nonce,signature]=state.split('.'),sign=v=>crypto.createHmac('sha256',env.ADMIN_SESSION_SECRET||'').update('gmail-oauth:'+v).digest('hex');
   if(!env.ADMIN_SESSION_SECRET||!cookie||!auth.equal(cookie,state)||!/^\d{13}$/.test(expires)||Number(expires)<Date.now()||Number(expires)>Date.now()+600000||!auth.equal(signature||'',sign(expires+'.'+nonce)))throw fail(403,'Gmail 연결 요청이 만료되었습니다. 관리자에서 다시 연결해주세요.');
   res.setHeader('Set-Cookie','kjt_gmail_state=; Path=/api/admin-audition-gmail; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
   if(params.has('error')||!params.get('code'))throw fail(400,'Gmail 읽기 권한 연결이 취소되었습니다.');
   const result=await google.exchange(params.get('code'));if(!result.refresh_token||!result.scope?.split(' ').includes(SCOPE))throw fail(400,'Gmail 읽기 권한과 지속 연결을 허용해주세요.');
   const profile=await google.get(result.access_token,'profile');if(profile.emailAddress?.toLowerCase()!==config(env).email)throw fail(400,'kactstar@gmail.com 계정으로 연결해주세요.');
   await repo.saveConnection({email:profile.emailAddress.toLowerCase(),encrypted_token:crypt(result.refresh_token,env),updated_at:new Date().toISOString()});
   res.status(303);res.setHeader('Location','/admin/audition-reservations?gmail=connected');return res.end();
  }
  if(!await requireAdmin(req,res))return;if(!auth.sameOrigin(req))throw fail(403,'허용되지 않은 요청입니다.');
  if(req.method==='GET'){
   const connection=await repo.connection(),id=params.get('projectId');if(id&&!UUID.test(id))throw fail(400,'프로젝트를 확인해주세요.');
   let configured=true;try{config(env);}catch{configured=false;}
   return res.json({connected:connection?.email==='kactstar@gmail.com',account:connection?.email||'kactstar@gmail.com',configured,...(id?{project:await repo.detail(id),messages:await repo.queue(id)}:{})});
  }
  if(req.method!=='POST')throw fail(405,'지원하지 않는 요청입니다.');
  let b;try{b=auth.body(req);}catch{throw fail(400,'입력 내용을 확인해주세요.');}if(!b||JSON.stringify(b).length>8000)throw fail(400,'입력 내용을 확인해주세요.');
  if(b.action==='connect'){
   const c=config(env),value=(Date.now()+600000)+'.'+crypto.randomBytes(24).toString('hex'),state=value+'.'+crypto.createHmac('sha256',env.ADMIN_SESSION_SECRET).update('gmail-oauth:'+value).digest('hex');
   res.setHeader('Set-Cookie','kjt_gmail_state='+state+'; Path=/api/admin-audition-gmail; HttpOnly; Secure; SameSite=Lax; Max-Age=600');
   return res.json({url:'https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:env.GMAIL_CLIENT_ID,redirect_uri:c.redirect,response_type:'code',scope:SCOPE,access_type:'offline',prompt:'consent',login_hint:c.email,state})});
  }
  if(b.action==='disconnect'){await repo.disconnect();return res.json({disconnected:true});}
  if(!UUID.test(b.project_id||''))throw fail(400,'프로젝트를 확인해주세요.');
  if(b.action==='settings'){
   if(typeof b.subject!=='string'||b.subject.trim().length<2||b.subject.length>120||/["\\\r\n]/.test(b.subject)||typeof b.enabled!=='boolean'||!Number.isFinite(Date.parse(b.since)))throw fail(400,'메일 제목의 프로젝트명과 가져올 시작일을 확인해주세요.');
   if(!Number.isInteger(b.revision)||b.revision<0)throw fail(400,'설정 정보를 새로 불러와주세요.');
   const result=await repo.settings(b);if(result.error)throw fail(409,'다른 창에서 설정이 변경되었거나 메일을 가져오는 중입니다. 새로고침 후 다시 설정해주세요.');return res.json(result);
  }
  if(b.action==='sync')return res.json(await syncProject(b.project_id,{repo,google,env}));
  if(!UUID.test(b.mail_id||''))throw fail(400,'메일을 확인해주세요.');
  if(b.action==='move'){if(!UUID.test(b.target_project||'')||!await repo.detail(b.target_project))throw fail(400,'이동할 프로젝트를 확인해주세요.');await repo.move(b.mail_id,b.project_id,b.target_project);return res.json({moved:true});}
  if(b.action==='ignore'){await repo.ignore(b.mail_id,b.project_id);return res.json({ignored:true});}
  if(b.action==='approve'){
   const {normalize}=require('./_audition-reservations');const clean=normalize('add_guest',{...b.candidate,project_id:b.project_id});
   const result=await repo.ingest({project_id:b.project_id,mail_id:b.mail_id,candidate:{name:clean.name,phone:clean.phone,email:clean.email},...invitation(env)},true);if(result.error)throw fail(409,'메일 등록을 완료하지 못했습니다.');return res.json(result);
  }
  throw fail(400,'요청을 확인해주세요.');
 }catch(e){return res.status(e.status||503).json({error:e.status?e.message:'Gmail 연결을 확인하지 못했습니다. 잠시 후 다시 시도해주세요.'});}
};}
module.exports={subjectKey,crypt,config,provider,repository,syncProject,createHandler};
