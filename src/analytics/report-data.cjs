const {TIME_EVENTS}=require('./sections.cjs');
const {publicPagePath,pageLabel}=require('./page-model.cjs');
const {sourceName}=require('./source-model.cjs');
const {createAnalyticsFetcher}=require('./upstream.cjs');
const {TAG}=require('../../api/event-application');
const {koreaDay}=require('../../api/admin-visitor-stats');
const projectId='prj_ZZJdL6kTW3dIAZOgbm7S2bllroeY',teamId='team_1iI5hBBebN7W1DlmCgfKxza0';
const dayMs=86400000;
const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*dayMs).toISOString().slice(0,10);
const validDay=value=>/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&shift(value,0)===value;
function bounds(day,days,now){
 const start=Date.parse(shift(day,1-days)+'T00:00:00+09:00');
 const end=Math.min(now.getTime(),start+days*dayMs);
 return {since:new Date(start).toISOString(),until:new Date(end).toISOString()};
}
function analytics({fetcher=fetch,token=()=>process.env.VERCEL_ANALYTICS_TOKEN,count=require('../../api/_cms-store').count}={}){
 const get=createAnalyticsFetcher(fetcher);
 async function aggregate(range,by,kind='visits',extra=''){
  const key=token();
  if(!key)throw Error('not_configured');
  const q=new URLSearchParams({projectId,teamId,by,...range,limit:'100',filter:"environment eq 'production'"+extra});
  const response=await get('https://api.vercel.com/v1/query/web-analytics/'+kind+'/aggregate?'+q,
   {headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(12000)});
  const {data,query}=await response.json();
  if(!Array.isArray(data)||query?.since!==range.since||
    (query.until&&Date.parse(query.until)!==Date.parse(range.until))||
    data.some(r=>![r.visitors,kind==='events'?r.count:r.pageviews].every(v=>Number.isSafeInteger(v)&&v>=0)))throw Error('invalid_analytics_range');
  return data;
 }
 async function total(range){
  const rows=await aggregate(range,'environment');
  if(rows.length>1||rows.length&&rows[0].environment!=='production')throw Error('invalid_production');
  const r=rows[0]||{visitors:0,pageviews:0};
  const bounce=Number.isFinite(r.bounceRate)&&r.bounceRate>=0&&r.bounceRate<=1?Math.round(r.bounceRate*100):
   Number.isSafeInteger(r.bounces)&&r.bounces>=0&&r.sessions>0&&r.bounces<=r.sessions?Math.round(100*r.bounces/r.sessions):null;
  return {visitors:r.visitors,views:r.pageviews,bounce};
 }
 async function applications({since,until}){
  const q=new URLSearchParams({select:'id',limit:'1',purposes:'cs.'+JSON.stringify(['수강 신청']),created_at:'gte.'+since});
  q.append('created_at','lt.'+until);q.append('purposes','not.cs.'+JSON.stringify([TAG]));
  const n=await count('/rest/v1/academy_inquiries?'+q);
  if(!Number.isSafeInteger(n)||n<0)throw Error('invalid_inquiries');
  return n;
 }
 async function engagement(range){
  const rows=await aggregate(range,'eventName','events'," and eventName in ('section_seen','section_time_1s','section_time_5s','section_time_10s','article_open','ai_tag_entry')");
  const events=new Map(rows.map(row=>[row.eventName,row]));
  const measured=events.get('section_seen')?.visitors||0;
  const seconds=Object.entries(TIME_EVENTS).reduce((s,[name,weight])=>s+weight*(events.get(name)?.count||0),0);
  return {measured,seconds,articles:events.get('article_open')?.visitors||0,ai:events.get('ai_tag_entry')?.count||0};
 }
 async function sources(range){
  const rows=await aggregate(range,'referrerHostname');
  return rows.filter(r=>r.referrerHostname&&/^[a-zA-Z0-9._-]{1,253}$/.test(r.referrerHostname))
   .map(r=>({name:sourceName(r.referrerHostname),host:r.referrerHostname,visitors:r.visitors})).sort((a,b)=>b.visitors-a.visitors);
 }
 async function pages(range){
  const rows=await aggregate(range,'requestPath');
  return rows.filter(r=>publicPagePath(r.requestPath)).sort((a,b)=>b.visitors-a.visitors)
   .map(r=>({name:pageLabel(r.requestPath),visitors:r.visitors,views:r.pageviews})).slice(0,8);
 }
 async function build(day,days,now){
  const range=bounds(day,days,now),prior=Object.fromEntries(Object.entries(range).map(([k,v])=>[k,new Date(Date.parse(v)-days*dayMs).toISOString()]));
  const current=await total(range);
  const daily=days===1?[]:await Promise.all([1-days,2-days,0].map(async offset=>{
   const date=shift(day,offset);
   return {date,...await total(bounds(date,1,now)).catch(()=>({visitors:null,views:null,bounce:null}))};
  }));
  const parts={previous:total(prior),sources:sources(range),pages:pages(range),engagement:engagement(range),applications:applications(range),
   apply:aggregate(range,'environment','visits'," and requestPath in ('/apply','/apply.html')").then(rows=>rows[0]?.visitors||0)};
  const report={day,days,daily,from:shift(day,1-days),...range,...current,live:day===koreaDay(now),generated:now.toISOString()};
  const values=await Promise.allSettled(Object.values(parts));
  Object.keys(parts).forEach((name,i)=>{report[name]=values[i].status==='fulfilled'?values[i].value:null;});
  report.partial=daily.some(row=>row.visitors===null)||values.some(v=>v.status==='rejected');
  return report;
 }
 return build;
}
module.exports={analytics,shift,validDay,bounds,koreaDay};
