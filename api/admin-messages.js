const crypto=require('node:crypto');
const auth=require('./_admin');
const db=require('./_cms-store');
const {templates,uuid,prepare}=require('../src/messaging/model.cjs');
const {recipients}=require('./_messaging');
const {stageById}=require('../src/messaging/reservation-stages.cjs');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function createHandler({store=db,requireAdmin=(...args)=>auth.requireAdmin(...args),env=process.env}={}){
 const sign=value=>crypto.createHmac('sha256',env.ADMIN_SESSION_SECRET).update(value).digest('hex');
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(!await requireAdmin(req,res))return;
  try{
   const p=new URL(req.url,'http://localhost').searchParams;
   if(req.method==='GET'){
    if(p.get('view')==='recipients'){
     const source=p.get('source'),offset=Number(p.get('offset')||0),callId=p.get('callId'),projectId=p.get('projectId'),stage=p.get('stage')||'invite';
     if(!['casting','consultation','reservation'].includes(source)||!Number.isSafeInteger(offset)||offset<0||offset>100000||(callId&&!uuid(callId))||(projectId&&!uuid(projectId))||(source==='reservation'&&!stageById(stage)))return res.status(400).json({error:'대상 구분을 확인해주세요.'});
     const rows=await recipients(store,{source,offset,callId,projectId,stage,env});return res.json({people:rows.slice(0,100),more:rows.length>100,offset});
    }
    if(p.get('view')==='campaign'){
     if(!uuid(p.get('id')))return res.status(400).json({error:'발송 내역을 확인해주세요.'});
     const jobs=await store.request('/rest/v1/academy_sms_jobs?select=id,name,phone,message,status,updated_at&campaign_id=eq.'+p.get('id')+'&order=id.asc');return res.json({jobs});
    }
    const [device,campaigns,calls,projects]=await Promise.all([
     store.request('/rest/v1/academy_casting_sms_device?select=state,last_seen_at&limit=1'),
     store.request('/rest/v1/rpc/academy_sms_history',{method:'POST',body:'{}'}),
     store.request('/rest/v1/academy_casting_calls?select=id,document&order=created_at.desc&limit=200'),
     store.request('/rest/v1/academy_audition_projects?select=id,title,call_id,is_open&order=created_at.desc,id')]);
    return res.json({templates,projects,device:device[0]||null,enabled:env.SMS_MANUAL_ENABLED==='true',connectionReady:!!env.CASTING_SMS_DEVICE_TOKEN,campaigns,calls:calls.map(c=>({id:c.id,title:c.document.title})),download:'/downloads/kactstar-sms-gateway-v2.0.apk'});
   }
   if(req.method!=='POST')return res.status(405).end();
   let body;try{body=auth.body(req);}catch{return res.status(400).json({error:'요청 내용을 확인해주세요.'});}
   if(Buffer.byteLength(JSON.stringify(body)||'')>100000)return res.status(413).json({error:'선택한 발송 명단이 너무 큽니다.'});
   if(body?.action==='confirm_web_sent'){
    if(body.source!=='reservation'||!uuid(body.id)||!/^[a-f0-9]{64}$/.test(body.hash||'')||body.confirmed!==true)return res.status(400).json({error:'Google 메시지 웹에서 실제 발송 여부를 확인해주세요.'});
    const stage=body.stage||'invite';if(!stageById(stage))return res.status(400).json({error:'문자 단계를 확인해주세요.'});
    const [person]=await recipients(store,{source:'reservation',ids:[body.id],stage,env});
    if(!person?.eligible||person.reservationHash!==body.hash||(stage!=='invite'&&body.context!==person.messageContext))return res.status(409).json({error:'예약 일정 또는 대상 정보가 변경되었습니다. 최신 명단·문구를 다시 확인해주세요.'});
    if(stage==='invite'){
     const rows=await store.request('/rest/v1/academy_audition_guests?id=eq.'+body.id+'&token_hash=eq.'+body.hash+'&revoked=eq.false&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({invite_confirmed_hash:body.hash,invite_confirmed_at:new Date().toISOString()})});
     if(!rows.length)return res.status(409).json({error:'대상 또는 링크가 변경되었습니다. 최신 명단을 다시 확인해주세요.'});
    }else await store.request('/rest/v1/academy_audition_message_confirmations?on_conflict=guest_id,stage',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({guest_id:body.id,stage,context_hash:person.messageContext,confirmed_at:new Date().toISOString()})});
    return res.json({confirmed:true});
   }
   if(body?.action==='connection'){
    if(!env.CASTING_SMS_DEVICE_TOKEN)return res.status(503).json({error:'발송폰 연결 설정이 아직 준비되지 않았습니다.'});
    return res.json({code:env.CASTING_SMS_DEVICE_TOKEN});
   }
   if(body?.action==='cancel'&&uuid(body.id)){
    const result=await store.request('/rest/v1/rpc/cancel_academy_sms',{method:'POST',body:JSON.stringify({p_campaign:body.id})});return res.json({canceled:result});
   }
   if(!['preview','send'].includes(body?.action)||!['casting','consultation','reservation'].includes(body.source)||!Array.isArray(body.ids)||!body.ids.length||body.ids.length>(body.source==='reservation'?1000:100)||!body.ids.every(uuid)||new Set(body.ids).size!==body.ids.length||!uuid(body.requestId)||!templates.some(t=>t.id===body.templateId&&(t.source===body.source||t.source==='all')))return res.status(400).json({error:'발송 대상과 문구를 확인해주세요. 일반 문자는 100명, 예약 초대는 1,000명까지 선택할 수 있습니다.'});
   if(body.source==='reservation'&&body.action==='send')return res.status(409).json({error:'예약 안내는 Google 메시지 웹에서 발송해주세요. 이 화면에서는 개인별 번호와 문구를 준비합니다.'});
   const stage=body.stage||'invite';
   if(body.source==='reservation'&&(!stageById(stage)||(body.templateId!=='custom'&&body.templateId!==stageById(stage).templateId)))return res.status(400).json({error:'문자 단계와 안내 문구를 맞춰주세요.'});
   const people=await recipients(store,{source:body.source,ids:body.ids,stage,env});
   if(body.source==='reservation'&&body.projectId&&(!uuid(body.projectId)||people.some(p=>p.projectId!==body.projectId)))return res.status(409).json({error:'선택한 오디션과 신청자의 개인 코드가 일치하지 않습니다. 명단을 다시 확인해주세요.'});
   if(people.length!==body.ids.length)return res.status(409).json({error:'일부 대상이 삭제되었거나 보관 기간이 끝났습니다. 명단을 새로고침해주세요.'});
   let prepared;try{prepared=prepare(body.text,body.ids.map(id=>people.find(p=>p.id===id)));}catch(e){return res.status(400).json({error:e.message});}
   const hash=digest({source:body.source,templateId:body.templateId,jobs:prepared.jobs,requestId:body.requestId});
   if(body.action==='preview'){
    const expires=Date.now()+10*60*1000,value=expires+'.'+hash;
    return res.json({...prepared,proof:value+'.'+sign(value),expires});
   }
   if(env.SMS_MANUAL_ENABLED!=='true')return res.status(409).json({error:'문자 발송 연결을 먼저 완료해주세요.'});
   const proof=/^(\d{13})\.([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(body.proof||'');
   if(!proof||Number(proof[1])<Date.now()||proof[2]!==hash||!auth.equal(proof[3],sign(proof[1]+'.'+proof[2])))return res.status(409).json({error:'미리보기 이후 대상 정보가 변경되었거나 10분이 지났습니다. 다시 미리보기해주세요.'});
   const result=await store.request('/rest/v1/rpc/enqueue_academy_sms',{method:'POST',body:JSON.stringify({p_id:body.requestId,p_digest:hash,p_source:body.source,p_template:body.templateId,p_title:templates.find(t=>t.id===body.templateId).title,p_jobs:prepared.jobs})});
   return res.json(result);
  }catch{return res.status(503).json({error:'연결을 확인하지 못했습니다. 발송을 눌렀다면 같은 확인 화면에서 다시 시도하세요. 같은 요청은 중복 등록되지 않습니다.'});}
 };
}
module.exports=createHandler();module.exports.createHandler=createHandler;
