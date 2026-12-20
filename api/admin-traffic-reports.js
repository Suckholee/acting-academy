const auth=require('./_admin');
const {analytics,koreaDay,shift,validDay}=require('../src/analytics/report-data.cjs');
const {archive}=require('../src/analytics/report-archive.cjs');
const {failurePayload}=require('../src/analytics/upstream.cjs');
function createHandler({authorize=auth.requireAdmin,secret=()=>process.env.CRON_SECRET,now=()=>new Date(),storage=archive(),build=analytics()}={}){
 const jobs=new Map(),cache=new Map();
 async function report(day,days,date){
  const key=day+'/'+days,today=koreaDay(date);
  if(day!==today){
   const stored=await storage.read(day,days).catch(()=>null);
   if(stored)return {...stored,saved:true};
   if(shift(day,1-days)<shift(today,-30))throw Error('archive_only');
  }
  const hit=cache.get(key);
  if(hit&&hit.live===(day===today)&&date-Date.parse(hit.generated)<300000)return hit;
  if(jobs.has(key))return jobs.get(key);
  const task=build(day,days,date).then(async data=>{
   const saved=!data.live&&!data.partial&&await storage.save(data).catch(()=>false);
   if(!data.live&&!data.partial&&!saved)console.warn('traffic_private_archive_failed',{days});
   const result={...data,saved};
   if(data.live&&!data.partial){
    if(cache.size>=4)cache.clear();
    cache.set(key,result);
   }
   return result;
  }).finally(()=>jobs.delete(key));
  jobs.set(key,task);
  return task;
 }
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(req.method!=='GET')return res.status(405).json({error:'지원하지 않는 요청입니다.'});
  const params=new URL(req.url,'https://localhost').searchParams;
  const cron=Boolean(req.headers.authorization);
  if(cron){
   if(!secret()||!auth.equal(req.headers.authorization||'','Bearer '+secret()))return res.status(401).json({error:'인증이 필요합니다.'});
  }else if(!await authorize(req,res))return;
  const date=now(),today=koreaDay(date),yesterday=shift(today,-1);
  try{
   if(cron){
    const result=[];
    for(const days of [1,3]){
     const r=await report(yesterday,days,date);
     result.push(r.saved);
    }
    return res.status(result.every(Boolean)?200:503).json({day:yesterday,saved:result});
   }
   const day=params.get('date')??yesterday,days=Number(params.get('days')??1);
   if(![1,3].includes(days)||!validDay(day)||day>today||day<'2026-10-29')return res.status(400).json({error:'조회할 날짜를 확인해 주세요.'});
   const value=await report(day,days,date);
   const dates=await storage.list(days).catch(()=>null);
   return res.json({today,dates,report:value});
  }catch(error){
   if(error.message==='archive_only')return res.status(404).json({error:'해당 기간에 보관된 보고서가 없습니다. 최근 30일 내에서 선택해 주세요.'});
   const reason=['invalid_analytics_start','invalid_analytics_end','invalid_analytics_counts','invalid_production','not_configured','analytics_upstream_failed'].includes(error.message)?error.message:error.name;
   console.warn('traffic_report_unavailable',{reason,status:error.status,code:error.cause?.code});
   return res.status(503).json(failurePayload(error,'방문 통계를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.'));
  }
 };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
