const {createHmac, randomBytes}=require('node:crypto');
const store=require('./_cms-store');

const mobile=value=>/^01[016789]\d{7,8}$/.test(value || '');
const uuid=value=>/^[a-f0-9-]{36}$/i.test(value || '');

function configuration(env=process.env){
 if(env.CASTING_ALIMTALK_ENABLED!=='true')return null;
 const since=new Date(env.CASTING_ALIMTALK_START_AT);
 const staffPhones=[...new Set((env.CASTING_ALIMTALK_STAFF_PHONES||'').split(',').map(v=>v.trim()).filter(Boolean))];
 const config={since,staffPhones,key:env.SOLAPI_API_KEY,secret:env.SOLAPI_API_SECRET,
  profile:env.CASTING_ALIMTALK_PROFILE,
  templates:{receipt:env.CASTING_ALIMTALK_RECEIPT_TEMPLATE,staff:env.CASTING_ALIMTALK_STAFF_TEMPLATE,schedule:env.CASTING_ALIMTALK_SCHEDULE_TEMPLATE}};
 if(!Number.isFinite(+since)||!staffPhones.length||staffPhones.length>10||!staffPhones.every(mobile)||!config.key||!config.secret||!config.profile||!Object.values(config.templates).every(Boolean))throw Error('casting_alimtalk_configuration');
 return config;
}

function messagesFor(job,config){
 if(job.eligible!==true||!uuid(job.callId)||!Object.hasOwn(config.templates,job.kind))return [];
 const staff=job.kind==='staff';
 const recipients=staff?config.staffPhones:[job.phone].filter(mobile);
 const variables={'#{공고명}':job.title};
 if(job.kind==='schedule'){
  variables['#{일시}']=`${job.slot.date} ${job.slot.time} (한국 시간)`;
  variables['#{장소}']=job.location;
  variables['#{심사실}']=String(job.slot.room);
 }
 return recipients.map(to=>({to,type:'ATA',kakaoOptions:{pfId:config.profile,templateId:config.templates[job.kind],disableSms:true,variables}}));
}

async function dispatch(messages,config,fetcher){
 const date=new Date().toISOString(),salt=randomBytes(16).toString('hex');
 const signature=createHmac('sha256',config.secret).update(date+salt).digest('hex');
 const response=await fetcher('https://api.solapi.com/messages/v4/send-many/detail',{
  method:'POST',headers:{'Content-Type':'application/json',Authorization:`HMAC-SHA256 apiKey=${config.key}, date=${date}, salt=${salt}, signature=${signature}`},
  body:JSON.stringify({messages,strict:true}),signal:AbortSignal.timeout(4500),redirect:'error'
 });
 if(!response.ok)return {status:response.status>=500||response.status===408?'unknown':'failed'};
 const data=await response.json(),groupId=data.groupInfo?.groupId;
 if(Array.isArray(data.failedMessageList)&&data.failedMessageList.length)return {status:'failed',groupId};
 return {status:groupId?'accepted':'unknown',groupId};
}

async function deliver({config=configuration(),db=store,fetcher=fetch}={}){
 if(!config)return {enabled:false,processed:0};
 const jobs=await db.request('/rest/v1/rpc/claim_casting_notifications',{method:'POST',body:JSON.stringify({p_since:config.since.toISOString(),p_limit:10})});
 const totals={accepted:0,failed:0,unknown:0,skipped:0};
 for(const job of jobs){
  let result;
  try{
   const messages=messagesFor(job,config);
   result=messages.length?await dispatch(messages,config,fetcher):{status:'skipped'};
  }catch{result={status:'unknown'};}
  await db.request(`/rest/v1/academy_casting_notifications?id=eq.${job.id}&status=eq.sending`,{
   method:'PATCH',body:JSON.stringify({status:result.status,updated_at:new Date().toISOString(),provider_group_id:result.groupId||null})
  });
  totals[result.status]++;
 }
 return {enabled:true,processed:jobs.length,...totals};
}

module.exports={configuration,deliver,messagesFor};
