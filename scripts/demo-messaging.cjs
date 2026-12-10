const {randomUUID}=require('node:crypto');
function createDemo(){
 const call='00000000-0000-4000-8000-000000000010',campaigns=[],jobs=[];
 const names=['김서윤','이도현','박지우','최하린','정민준','한서연','윤지호','서유진'];
 const casting=names.map((name,i)=>({id:`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,call_id:call,answers:{name:name+' (시연)',phone:'010000000'+String(i+1).padStart(2,'0')},status:['접수','검토 중','연락 예정','심사 완료'][i%4],expires_at:'2099-01-01',created_at:'2026-11-15T01:00:00Z'}));
 const inquiries=names.slice(0,5).map((name,i)=>({id:`00000000-0000-4000-9000-${String(i+1).padStart(12,'0')}`,name:name+' (시연)',phone:'010000001'+String(i+1).padStart(2,'0'),status:['신규','연락 중','상담완료'][i%3],courses:['카메라 연기 과정'],consent:true,created_at:'2026-11-15T01:00:00Z'}));
 const store={async request(route,options={}){
  const p=new URL(route,'http://local').searchParams;const body=options.body?JSON.parse(options.body):{};
  const filtered=rows=>{const id=p.get('id');if(id?.startsWith('in.(')){const ids=id.slice(4,-1).split(',');return rows.filter(r=>ids.includes(r.id));}return rows.slice(Number(p.get('offset')||0),Number(p.get('offset')||0)+101);};
  if(route.startsWith('/rest/v1/academy_casting_applications'))return filtered(casting);
  if(route.startsWith('/rest/v1/academy_casting_calls'))return [{id:call,document:{title:'《다음 장면》 주·조연 공개 오디션',location:'김정태 배우아카데미'}}];
  if(route.startsWith('/rest/v1/academy_inquiries'))return filtered(inquiries);
  if(route.startsWith('/rest/v1/academy_inquiry_workflow'))return [];
  if(route.startsWith('/rest/v1/academy_casting_sms_device'))return [{state:'ready',last_seen_at:new Date().toISOString()}];
  if(route.endsWith('/academy_sms_history'))return campaigns.map(c=>({...c,counts:jobs.filter(j=>j.campaign_id===c.id).reduce((s,j)=>({...s,[j.status]:(s[j.status]||0)+1}),{})}));
  if(route.startsWith('/rest/v1/academy_sms_jobs'))return jobs.filter(j=>j.campaign_id===p.get('campaign_id')?.slice(3));
  if(route.endsWith('/enqueue_academy_sms')){if(!campaigns.some(c=>c.id===body.p_id)){campaigns.unshift({id:body.p_id,title:body.p_title,source:body.p_source,total:body.p_jobs.length,created_at:new Date().toISOString()});jobs.push(...body.p_jobs.map(j=>({...j,id:randomUUID(),campaign_id:body.p_id,status:'pending',updated_at:new Date().toISOString()})));}return {id:body.p_id,total:body.p_jobs.length};}
  if(route.endsWith('/cancel_academy_sms')){let n=0;for(const j of jobs)if(j.campaign_id===body.p_campaign&&j.status==='pending'){j.status='canceled';n++;}return n;}
  throw Error('unknown_demo_route');
 }};
 const handler=require('../api/admin-messages').createHandler({store,env:{...process.env,SMS_MANUAL_ENABLED:'true',CASTING_SMS_DEVICE_TOKEN:'demo-only-not-a-live-device-token-0000'}});
 return async(req,res)=>{const proxy={setHeader:(...args)=>res.setHeader(...args),status:n=>{res.status(n);return proxy;},json:data=>res.json({...data,demo:true}),end:()=>res.end()};return handler(req,proxy);};
}
module.exports={createDemo};
