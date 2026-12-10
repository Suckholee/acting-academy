const store=require('./_cms-store');
const {TIME_EVENTS}=require('../src/analytics/sections.cjs');
const {TIME_EVENTS:ARTICLE_TIME_EVENTS}=require('../src/analytics/article-model.cjs');
const {publicPagePath,pageLabel}=require('../src/analytics/page-model.cjs');
const weights={...TIME_EVENTS,...ARTICLE_TIME_EVENTS},integer=n=>Number.isSafeInteger(n)&&n>=0;
const quote=value=>"'"+value.replace(/'/g,"''")+"'";
async function mapLimit(items,run){
 const results=new Array(items.length);let index=0;
 await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{for(;;){const i=index++;if(i>=items.length)return;results[i]=await run(items[i]);}}));return results;
}
async function pageTitles(paths,database=store){
 const result={};
 for(const [prefix,table,field]of [['/auditions/','academy_casting_calls','document'],['/journal/','academy_editorial','published']]){
  const ids=paths.filter(path=>path.startsWith(prefix)).map(path=>path.slice(prefix.length)).filter(id=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
  for(let offset=0;offset<ids.length;offset+=100){
   const q=new URLSearchParams({select:'id,title:'+field+'->>title',id:'in.('+ids.slice(offset,offset+100).join(',')+')',limit:'100'});
   const rows=await database.request('/rest/v1/'+table+'?'+q);
   if(!Array.isArray(rows))throw Error('invalid_page_titles');
   for(const row of rows)if(ids.includes(row.id)&&typeof row.title==='string'&&row.title.trim())result[prefix+row.id]=row.title;
  }
 }
 return result;
}
async function readPageAnalytics({aggregate,loadTitles=pageTitles}){
 let queries=0;
 async function query(kind,by,filter){if(++queries>64)throw Error('page_query_limit');return aggregate(kind,by,filter);}
 // A full top-N response is never silently accepted as all pages. Split by
 // observed prefixes, plus a complement for unseen prefixes, until complete.
 async function discover(kind,extra='',prefix='/',scope='',depth=0){
  if(depth>32)throw Error('page_query_depth');
  const filter="environment eq 'production'"+extra+" and startswith(requestPath,"+quote(prefix)+")"+scope;
  const rows=await query(kind,['requestPath'],filter);
  const actual=rows.filter(row=>typeof row.requestPath==='string'&&row.requestPath.startsWith('/'));
  if(new Set(actual.map(row=>row.requestPath)).size!==actual.length)throw Error('duplicate_page_path');
  if(actual.some(row=>!integer(row.visitors)||!integer(kind==='visits'?row.pageviews:row.count)))throw Error('invalid_page_counts');
  if(rows.some(row=>!actual.includes(row)&&row.requestPath!=='Others'))throw Error('invalid_page_path');
  if(rows.length<100&&actual.length===rows.length)return actual;
  const prefixes=[...new Set(actual.filter(row=>row.requestPath.length>prefix.length).map(row=>row.requestPath.slice(0,prefix.length+1)))];
  if(!prefixes.length)throw Error('incomplete_page_report');
  const exact=actual.filter(row=>row.requestPath===prefix);
  const children=await mapLimit(prefixes,child=>discover(kind,extra,child,scope,depth+1));
  const excluded=["requestPath eq "+quote(prefix),...prefixes.map(child=>"startswith(requestPath,"+quote(child)+")")].join(' or ');
  const rest=await discover(kind,extra,prefix,scope+' and not ('+excluded+')',depth+1);
  return [...exact,...children.flat(),...rest];
 }
 const [trafficResult,measuredResult]=await Promise.allSettled([discover('visits'),discover('events'," and eventName in ('section_seen','article_open')")]);
 const trafficOK=trafficResult.status==='fulfilled',measuredOK=measuredResult.status==='fulfilled';
 if(!trafficOK&&!measuredOK)throw Error('pages_unavailable');
 const traffic=new Map((trafficOK?trafficResult.value:[]).filter(row=>publicPagePath(row.requestPath)).map(row=>[row.requestPath,row]));
 const measured=new Map((measuredOK?measuredResult.value:[]).filter(row=>publicPagePath(row.requestPath)).map(row=>[row.requestPath,row]));
 const paths=[...new Set([...traffic.keys(),...measured.keys()])].sort(),time=new Map();
 const batches=[];for(let i=0;i<paths.length;i+=10)batches.push(paths.slice(i,i+10));
 await mapLimit(batches,async batch=>{
  try{
   const filter="environment eq 'production' and requestPath in ("+batch.map(quote).join(',')+") and eventName in ("+Object.keys(weights).map(quote).join(',')+")";
   const rows=await query('events',['requestPath','eventName'],filter),keys=new Set();
   for(const row of rows){const key=row.requestPath+':'+row.eventName;if(!batch.includes(row.requestPath)||!Object.hasOwn(weights,row.eventName)||!integer(row.count)||!integer(row.visitors)||keys.has(key))throw Error('invalid_page_time');keys.add(key);}
   if(rows.length>batch.length*Object.keys(weights).length)throw Error('incomplete_page_time');
   for(const path of batch)time.set(path,0);
   for(const row of rows)time.set(row.requestPath,time.get(row.requestPath)+row.count*weights[row.eventName]);
  }catch{for(const path of batch)time.set(path,null);}
 });
 const titles=await Promise.resolve().then(()=>loadTitles(paths)).catch(()=>({}));
 return {status:trafficOK&&measuredOK&&[...time.values()].every(integer)?'available':'partial',pages:paths.map(path=>{
  const visitors=measuredOK?(measured.get(path)?.visitors||0):null,seconds=time.get(path)??null;
  return {path,label:titles[path]||pageLabel(path),pageVisitors:trafficOK?(traffic.get(path)?.visitors||0):null,pageviews:trafficOK?(traffic.get(path)?.pageviews||0):null,visitors,seconds,averageSeconds:visitors&&seconds!==null?Math.round(seconds/visitors):null};
 }).sort((a,b)=>(b.seconds??-1)-(a.seconds??-1)||a.path.localeCompare(b.path))};
}
module.exports={readPageAnalytics,pageTitles};
