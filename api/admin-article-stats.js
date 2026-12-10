const auth=require('./_admin');
const {repository}=require('./_editorial');
const {createSearchReader}=require('./_article-search');
const {REFRESH_MS,createAnalyticsFetcher,failurePayload}=require('../src/analytics/upstream.cjs');
const {ARTICLE_PATH,EVENTS,TIME_EVENTS,PERIODS,ENABLED_AT}=require('../src/analytics/article-model.cjs');
const {koreaDay}=require('./admin-visitor-stats');
const PROJECT='prj_ZZJdL6kTW3dIAZOgbm7S2bllroeY',TEAM='team_1iI5hBBebN7W1DlmCgfKxza0';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function reading(rows){
 const result=new Map();
 for(const row of rows){
  if(!ARTICLE_PATH.test(row.requestPath)||!EVENTS.includes(row.eventName)||!integer(row.count)||!integer(row.visitors))throw Error('invalid_events');
  if(!result.has(row.requestPath))result.set(row.requestPath,{opens:0,seconds:0,read30:0,read60:0,depth25:0,depth50:0,depth75:0,depth100:0,consults:0});
  const entry=result.get(row.requestPath);
  const key={article_open:'opens',article_read_30s:'read30',article_read_60s:'read60',article_depth_25:'depth25',article_depth_50:'depth50',article_depth_75:'depth75',article_depth_100:'depth100',article_consult:'consults'}[row.eventName];
  if(key)entry[key]+=row.count;else entry.seconds+=row.count*TIME_EVENTS[row.eventName];
 }
 for(const entry of result.values())entry.averageSeconds=entry.opens?Math.round(entry.seconds/entry.opens):null;
 return result;
}
function searchByPath(rows){
 const result=new Map();
 for(const row of rows){const saved=result.get(row.path)||{clicks:0,impressions:0,weightedPosition:0};saved.clicks+=row.clicks;saved.impressions+=row.impressions;saved.weightedPosition+=row.position*row.impressions;result.set(row.path,saved);}
 for(const row of result.values()){row.ctr=row.impressions?row.clicks/row.impressions:0;row.position=row.impressions?row.weightedPosition/row.impressions:null;delete row.weightedPosition;}
 return result;
}
function createHandler({authorize=auth.requireAdmin,repo=repository(),fetcher=fetch,now=()=>new Date(),token=()=>process.env.VERCEL_ANALYTICS_TOKEN,search=createSearchReader({fetcher,now})}={}){
 const analytics=createAnalyticsFetcher(fetcher,{now}),cache=new Map(),pending=new Map();
 async function aggregate(kind,by,filter,since,until){
  if(!token())throw Error('not_configured');
  const q=new URLSearchParams({projectId:PROJECT,teamId:TEAM,since,until,limit:'100',filter});for(const dimension of by)q.append('by',dimension);
  const response=await analytics('https://api.vercel.com/v1/query/web-analytics/'+kind+'/aggregate?'+q,{headers:{Authorization:'Bearer '+token()},signal:AbortSignal.timeout(15000)});
  const body=await response.json();if(body.query?.since!==since||!Array.isArray(body.data))throw Error('invalid_range');
  // Do not silently present truncated top-N data as complete article statistics.
  if(body.data.length>=100)throw Error('too_many_rows');return body.data;
 }
 async function collect(date,period,id){
  const through=koreaDay(date),from=koreaDay(new Date(new Date(through+'T00:00:00+09:00').getTime()-(PERIODS[period]-1)*86400000));
  const since=new Date(from+'T00:00:00+09:00').toISOString(),until=date.toISOString();
  // The search provider uses Pacific calendar days, unlike website visits (KST).
  const searchThrough=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
  const searchFrom=new Date(Date.parse(searchThrough+'T12:00:00Z')-(PERIODS[period]-1)*86400000).toISOString().slice(0,10);
  const articles=[];
  if(id){const row=await repo.get(id);if(!row){const e=Error('not_found');e.status=404;throw e;}articles.push(row);}
  else for(let offset=0;offset<10000;offset+=500){const rows=await repo.list(false,offset,500);articles.push(...rows);if(rows.length<500)break;}
  const path=id?'/journal/'+id:null;
  const filter="environment eq 'production' and "+(path?"requestPath eq '"+path+"'":"requestPath in ("+(articles.length?articles.map(a=>"'/journal/"+a.id+"'").join(','):"'/journal/none'")+")");
  const eventFilter=filter+" and eventName in ("+EVENTS.map(name=>"'"+name+"'").join(',')+")";
  const batches=[];for(let i=0;i<articles.length;i+=8)batches.push(articles.slice(i,i+8));
  const byArticles=async kind=>(await Promise.all(batches.map(batch=>{
   const base="environment eq 'production' and requestPath in ("+batch.map(a=>"'/journal/"+a.id+"'").join(',')+")";
   return aggregate(kind,kind==='events'?['requestPath','eventName']:['requestPath'],base+(kind==='events'?" and eventName in ("+EVENTS.map(n=>"'"+n+"'").join(',')+")":''),since,until);
  }))).flat();
  const results=await Promise.allSettled([
   byArticles('visits'),
   byArticles('events'),
   search(searchFrom,searchThrough),
   path?aggregate('visits',['referrerHostname'],filter,since,until):Promise.resolve(null),
   path?search(searchFrom,searchThrough,path):Promise.resolve(null)
  ]);
  const traffic=new Map();let trafficStatus='available',readingStatus='available',readings=new Map();
  try{if(results[0].status==='rejected')throw results[0].reason;for(const row of results[0].value){if(!ARTICLE_PATH.test(row.requestPath)||!integer(row.visitors)||!integer(row.pageviews))throw Error('invalid_visits');traffic.set(row.requestPath,{visitors:row.visitors,pageviews:row.pageviews});}}catch{trafficStatus='unavailable';}
  try{if(results[1].status==='rejected')throw results[1].reason;readings=reading(results[1].value);}catch{readingStatus='unavailable';}
  const searchData=results[2].status==='fulfilled'?results[2].value:{status:'unavailable',rows:[]},searchRows=searchByPath(searchData.rows||[]);
  const emptyReading={opens:0,seconds:0,averageSeconds:null,read30:0,read60:0,depth25:0,depth50:0,depth75:0,depth100:0,consults:0};
  let sources=null;
  if(path&&results[3].status==='fulfilled'){
   const rows=results[3].value;
   if(rows.every(r=>integer(r.visitors)&&integer(r.pageviews)&&typeof(r.referrerHostname??'')==='string'&&/^[a-zA-Z0-9._-]{0,253}$/.test(r.referrerHostname??'')))sources=rows.map(r=>({hostname:r.referrerHostname||'',visitors:r.visitors,pageviews:r.pageviews}));
  }
  return {period,from,through,timezone:'Asia/Seoul',updatedAt:date.toISOString(),enabledAt:ENABLED_AT,trafficStatus,readingStatus,search:{...searchData,rows:undefined},
   articles:articles.map(a=>{const path='/journal/'+a.id;return{id:a.id,path,title:a.published.title,publishedAt:a.published_at,traffic:trafficStatus==='available'?(traffic.get(path)||{visitors:0,pageviews:0}):null,reading:readingStatus==='available'?(readings.get(path)||{...emptyReading}):null,search:searchData.status==='connected'?(searchRows.get(path)||null):null};}),
   sources,keywords:results[4].status==='fulfilled'?results[4].value:null};
 }
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');if(!await authorize(req,res))return;
  if(req.method!=='GET')return res.status(405).json({error:'지원하지 않는 요청입니다.'});
  const params=new URL(req.url,'http://localhost').searchParams,period=params.get('period')||'7d',id=params.get('articleId');
  if(!Object.hasOwn(PERIODS,period)||id!==null&&!ARTICLE_PATH.test('/journal/'+id))return res.status(400).json({error:'조회 조건을 확인해주세요.'});
  const date=now(),day=koreaDay(date),key=period+':'+(id||''),saved=cache.get(key);
  try{
   if(saved?.day===day&&date.getTime()-saved.at<REFRESH_MS)return res.json(saved.data);
   let task=pending.get(key);if(!task||task.day!==day){task={day};const current=task;task.promise=collect(date,period,id).then(data=>{
    const good=data.trafficStatus==='available'&&data.readingStatus==='available'&&data.search.status==='connected';
    // Retry disconnected/failed sources in a minute, while preserving healthy sources.
    if(cache.size>=100&&!cache.has(key))cache.delete(cache.keys().next().value);
    cache.set(key,{day,at:date.getTime()-(good?0:REFRESH_MS-60000),data});return data;
   }).finally(()=>{if(pending.get(key)===current)pending.delete(key);});pending.set(key,task);}
   return res.json(await task.promise);
  }catch(error){if(error.status===404)return res.status(404).json({error:'공개된 글을 찾을 수 없습니다.'});const failure=failurePayload(error,'게시글 통계를 불러오지 못했습니다. 잠시 후 다시 확인해주세요.');if(saved?.day===day)return res.json({...saved.data,stale:true,warning:failure.error});return res.status(503).json(failure);}
 };
}
module.exports=createHandler();module.exports.createHandler=createHandler;module.exports.reading=reading;module.exports.searchByPath=searchByPath;
