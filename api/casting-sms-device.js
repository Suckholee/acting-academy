const {authorized}=require('./casting-maintenance');
const db=require('./_cms-store');
const {castingSms}=require('../src/casting/sms.cjs');
const {uuid}=require('../src/casting/model.cjs');

const queue='/rest/v1/academy_casting_notifications';
const mobile=value=>/^01[016789]\d{7,8}$/.test(value||'');
const results=new Set(['accepted','failed','unknown']);
const states=new Set(['ready','paused','no_sim','no_permission','limited']);

function createHandler({store=db,env=process.env}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).end();
  if(!authorized(req.headers.authorization,env.CASTING_SMS_DEVICE_TOKEN))return res.status(401).json({error:'unauthorized'});
  try{
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
   const enabled=env.CASTING_SMS_ENABLED==='true'&&env.CASTING_ALIMTALK_ENABLED!=='true';
   if(body?.action==='heartbeat'&&states.has(body.state)){
    await store.request('/rest/v1/academy_casting_sms_device?on_conflict=id',{
     method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
     body:JSON.stringify({id:true,state:body.state,last_seen_at:new Date().toISOString()})
    });
    return res.json({enabled});
   }
   if(body?.action==='reportBatch'&&uuid(body.batch)&&Array.isArray(body.results)&&body.results.length<=20&&
    body.results.every(r=>Number.isSafeInteger(r?.id)&&r.id>0&&results.has(r.status))&&
    new Set(body.results.map(r=>r.id)).size===body.results.length){
    await store.request('/rest/v1/rpc/report_casting_sms_batch',{
     method:'POST',body:JSON.stringify({p_batch:body.batch,p_results:body.results})
    });
    return res.json({ok:true});
   }
   if(body?.action==='report'&&Number.isSafeInteger(body.id)&&body.id>0&&results.has(body.status)){
    await store.request(`${queue}?id=eq.${body.id}&status=in.(sending,unknown)`,{
     method:'PATCH',body:JSON.stringify({status:body.status,updated_at:new Date().toISOString()})
    });
    return res.json({ok:true});
   }
   const batch=body?.action==='nextBatch'&&uuid(body.batch);
   if(!batch&&body?.action!=='next')return res.status(400).json({error:'invalid_request'});
   if(!enabled)return res.json({enabled:false,job:null});
   const since=new Date(env.CASTING_SMS_START_AT);
   const staff=[...new Set((env.CASTING_SMS_STAFF_PHONES||'').split(',').map(v=>v.trim()).filter(Boolean))];
   if(!Number.isFinite(+since)||staff.length>10||!staff.every(mobile))return res.status(503).json({error:'configuration'});
   if(batch){
    const claimed=await store.request('/rest/v1/rpc/claim_casting_sms_batch',{
     method:'POST',body:JSON.stringify({p_batch:body.batch,p_since:since.toISOString()})
    });
    const jobs=[],skipped=[];
    for(const row of claimed){
     const message=castingSms(row);
     const recipients=row.kind==='staff'?staff:[row.phone].filter(mobile);
     if(message&&recipients.length)jobs.push({id:row.id,message,recipients});
     else skipped.push(row.id);
    }
    if(skipped.length)await store.request(
     `${queue}?id=in.(${skipped.join(',')})&sms_batch_id=eq.${body.batch}&status=eq.sending`,{
      method:'PATCH',body:JSON.stringify({status:'skipped',updated_at:new Date().toISOString()})
     }
    );
    return res.json({enabled:true,jobs,more:claimed.length>0});
   }
   const [job]=await store.request('/rest/v1/rpc/claim_casting_notifications',{
    method:'POST',body:JSON.stringify({p_since:since.toISOString(),p_limit:1})
   });
   if(!job)return res.json({enabled:true,job:null});
   const message=castingSms(job);
   const recipients=job.kind==='staff'?staff:[job.phone].filter(mobile);
   if(!message||!recipients.length){
    await store.request(`${queue}?id=eq.${job.id}&status=eq.sending`,{method:'PATCH',body:JSON.stringify({status:'skipped',updated_at:new Date().toISOString()})});
    return res.json({enabled:true,job:null,more:true});
   }
   return res.json({enabled:true,job:{id:job.id,message,recipients}});
  }catch{return res.status(503).json({error:'queue_unavailable'});}
 };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
