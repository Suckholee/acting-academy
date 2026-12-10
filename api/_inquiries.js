const auth=require('./_admin'),members=require('./_member'),storage=require('./_cms-store');
const {UUID}=members;
function repository(request=storage.request){return {
 async list(user,offset){return request('/rest/v1/academy_member_inquiries?select=*&order=updated_at.desc,id.desc&limit=50&offset='+offset+(user?'&user_id=eq.'+user:''));},
 async detail(id,user){const rows=await request('/rest/v1/academy_member_inquiries?id=eq.'+id+(user?'&user_id=eq.'+user:'')+'&select=*');if(!rows[0])return null;const messages=await request('/rest/v1/academy_inquiry_messages?thread_id=eq.'+id+'&select=*&order=created_at.asc,id.asc&limit=500');return {thread:rows[0],messages};},
 create(id,user,body){return request('/rest/v1/rpc/create_member_inquiry',{method:'POST',body:JSON.stringify({p_id:id,p_user:user,p_body:body})});},
 append(thread,user,id,role,body,revision){return request('/rest/v1/rpc/append_member_inquiry',{method:'POST',body:JSON.stringify({p_thread:thread,p_user:user,p_request:id,p_role:role,p_body:body,p_revision:revision})});},
 remove(id){return request('/rest/v1/academy_member_inquiries?id=eq.'+id,{method:'DELETE'});},
 status(id,status,revision){return request('/rest/v1/rpc/set_member_inquiry_status',{method:'POST',body:JSON.stringify({p_id:id,p_status:status,p_revision:revision})});}
};}
async function identity(req){const user=await members.user(req);if(!user)return null;const profile=await members.profile(user);return {...profile,user_id:user.id,verified:Boolean(user.email_confirmed_at)};}
async function generate(req,text,demo=false){
 const handler=require('./ai-assistant').createHandler({demo});let result,code=200;
 const response={setHeader(){},status(n){code=n;return this;},json(value){result=value;return this;}};
 await handler({...req,headers:req.headers,socket:req.socket,method:'POST',body:{task:'inquiry',text,consent:true}},response);
 if(code!==200||!result?.answer)throw Error('ai_unavailable');return result.answer;
}
function createHandler({admin=false,repo=repository(),identify=identity,answer=generate}={}){return async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 if(!['GET','POST','PATCH','DELETE'].includes(req.method))return res.status(405).json({error:'지원하지 않는 요청입니다.'});
 if(!auth.sameOrigin(req))return res.status(403).json({error:'허용되지 않은 요청입니다.'});
 try{
  let member=null;if(admin){if(!await auth.requireAdmin(req,res))return;}else{member=await identify(req);if(!member)return res.status(401).json({error:'로그인 후 내 문의함을 이용해주세요.'});if(member.status!=='active'||!member.consented_at||!member.verified)return res.status(403).json({error:'이용 가능한 인증 회원만 문의함을 이용할 수 있습니다.'});}
  const url=new URL(req.url,'http://localhost'),id=url.searchParams.get('id');
  if(req.method==='GET'){
   if(id){if(!UUID.test(id))return res.status(400).json({error:'문의 번호를 확인해주세요.'});const data=await repo.detail(id,member?.user_id);return data?res.json(data):res.status(404).json({error:'문의를 찾을 수 없습니다.'});}
   const raw=url.searchParams.get('offset')||'0';if(!/^\d{1,6}$/.test(raw))return res.status(400).json({error:'목록 위치를 확인해주세요.'});return res.json({threads:await repo.list(member?.user_id,Number(raw)),offset:Number(raw)});
  }
  let data;try{data=auth.body(req);}catch{return res.status(400).json({error:'입력 내용을 확인해주세요.'});}
  if(!data||JSON.stringify(data).length>16000)return res.status(400).json({error:'입력 내용을 확인해주세요.'});
  if(req.method==='DELETE'){if(!admin)return res.status(405).json({error:'관리자에게 삭제를 요청해주세요.'});if(!UUID.test(data.id||'')||data.confirm!=='문의 삭제')return res.status(400).json({error:'삭제 확인 문구를 입력해주세요.'});await repo.remove(data.id);return res.json({deleted:true});}
  if(admin&&req.method==='PATCH'){
   if(!UUID.test(data.id||'')||!['awaiting_staff','closed'].includes(data.status)||!Number.isSafeInteger(data.revision)||data.revision<0)return res.status(400).json({error:'처리 상태를 확인해주세요.'});
   return res.json({thread:await repo.status(data.id,data.status,data.revision)});
  }
  if(req.method!=='POST'||!UUID.test(data.requestId||'')||typeof data.text!=='string'||!data.text.trim()||data.text.trim().length>6000)return res.status(400).json({error:'문의 내용은 1~6,000자로 입력해주세요.'});
  const text=data.text.trim();
  if(!admin&&data.action==='create'){
   if(data.consent!==true)return res.status(400).json({error:'문의 기록 보관 안내에 동의해주세요.'});
   let result=await repo.create(data.requestId,member.user_id,text),aiError=null;
   if(result.created&&data.aiConsent===true){try{const reply=await answer(req,text);await repo.append(result.thread.id,member.user_id,data.requestId,'ai',reply,result.thread.revision);}catch{aiError='문의는 저장됐습니다. AI 안내를 완료하지 못해 담당자 답변을 기다려주세요.';}}
   return res.status(result.created?201:200).json({...await repo.detail(result.thread.id,member.user_id),aiError});
  }
  if(!UUID.test(data.id||'')||!Number.isSafeInteger(data.revision)||data.revision<0)return res.status(400).json({error:'문의 번호와 최신 상태를 확인해주세요.'});
  const detail=await repo.detail(data.id,member?.user_id);if(!detail)return res.status(404).json({error:'문의를 찾을 수 없습니다.'});
  const result=await repo.append(data.id,detail.thread.user_id,data.requestId,admin?'staff':'member',text,data.revision);
  return res.status(result.created?201:200).json({...await repo.detail(data.id,member?.user_id),delivery:admin?'member_inbox':undefined});
 }catch(error){return res.status(req.method==='GET'?503:409).json({error:req.method==='GET'?'문의 저장소를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.':'저장하지 못했습니다. 새로고침해 최신 상태와 접수 여부를 확인해주세요. 하루 새 문의는 최대 20개입니다.'});}
};}
module.exports={createHandler,repository,identity,generate};
