const store=require('./_cms-store');
const {SOURCES}=require('../src/analytics/attribution.cjs');
const {uuid}=require('../src/casting/model.cjs');

// Read only public call identifiers or the saved channel, never applicant details.
async function pages(database,table,params){
 const all=[];
 for(let offset=0;offset<100000;offset+=1000){
  const query=new URLSearchParams(params);query.set('order','id.asc');query.set('limit','1000');query.set('offset',String(offset));
  const rows=await database.request('/rest/v1/'+table+'?'+query);
  if(!Array.isArray(rows)||rows.length>1000)throw Error('invalid_casting_rows');
  all.push(...rows);if(rows.length<1000)return all;
 }
 throw Error('casting_report_too_large');
}
async function auditionPaths(database=store){
 const calls=await pages(database,'academy_casting_calls',{select:'id'});
 if(calls.some(call=>!uuid(call.id)))throw Error('invalid_casting_id');
 return calls.map(call=>'/auditions/'+call.id);
}
function applicationQuery(since,until,select='id'){
 const query=new URLSearchParams({select,created_at:'gte.'+since});query.append('created_at','lt.'+until);return query;
}
async function auditionSources(database,since,until){
 const rows=await pages(database,'academy_casting_applications',applicationQuery(since,until,'entry_source:answers->>entrySource'));
 const counts=new Map();
 for(const row of rows){
  if(!Object.hasOwn(row,'entry_source'))throw Error('invalid_casting_source');
  const source=row.entry_source===null?'uncollected':[...SOURCES,'filmmakers','gmail'].includes(row.entry_source)?row.entry_source:'unknown';
  counts.set(source,(counts.get(source)||0)+1);
 }
 return [...counts].map(([source,auditions])=>({source,auditions}));
}
module.exports={auditionPaths,auditionSources,applicationQuery};
