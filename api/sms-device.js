const {authorized}=require('./casting-maintenance');
const db=require('./_cms-store');
const legacy=require('./casting-sms-device');
const {uuid}=require('../src/messaging/model.cjs');
function createHandler({store=db,env=process.env}={}){
 const fallback=legacy.createHandler({store,env});
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).end();
  if(!authorized(req.headers.authorization,env.CASTING_SMS_DEVICE_TOKEN))return res.status(401).json({error:'unauthorized'});
  try{
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
   if(body?.action==='heartbeat'){
    const proxy={setHeader:(...args)=>res.setHeader(...args),status:code=>res.status(code),json:data=>res.json({...data,enabled:env.SMS_MANUAL_ENABLED==='true'||data.enabled})};
    return await fallback(req,proxy);
   }
   if(body?.action==='reportBatch'&&uuid(body.batch)&&Array.isArray(body.results)&&body.results.length<=20&&body.results.every(r=>Number.isSafeInteger(r?.id)&&r.id>0&&['accepted','failed','unknown'].includes(r.status))&&new Set(body.results.map(r=>r.id)).size===body.results.length){
    await store.request('/rest/v1/rpc/report_academy_sms',{method:'POST',body:JSON.stringify({p_batch:body.batch,p_results:body.results})});
    return await fallback(req,res);
   }
   if(body?.action==='nextBatch'&&uuid(body.batch)&&env.SMS_MANUAL_ENABLED==='true'){
    const jobs=await store.request('/rest/v1/rpc/claim_academy_sms',{method:'POST',body:JSON.stringify({p_batch:body.batch})});
    if(jobs.length)return res.json({enabled:true,jobs,more:true});
    // Only one queue owns jobs for each batch UUID; the report closes both queues idempotently.
    const proxy={setHeader:(...args)=>res.setHeader(...args),status:code=>res.status(code),json:data=>res.json({...data,enabled:true})};
    return await fallback(req,proxy);
   }
   return await fallback(req,res);
  }catch{return res.status(503).json({error:'queue_unavailable'});}
 };
}
module.exports=createHandler();module.exports.createHandler=createHandler;
