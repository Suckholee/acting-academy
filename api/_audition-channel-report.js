const {createHash}=require('node:crypto');
const verified=require('./_audition-verified-intake.json');
const koreanDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const day=value=>koreanDate.format(new Date(value));
function channelReport(project,web,mail){
 const seed=project.id===verified.projectId?verified:null;
 const gmail={...seed?.gmail},website={},castik=seed?.castik||{};
 const known=new Set(seed?.knownMail);
 for(const row of web){
  if(row.source==='gmail')continue;
  const date=day(row.created_at);website[date]=(website[date]||0)+1;
 }
 for(const row of mail){
  const date=day(row.received_at);
  if(seed&&(date<seed.verified||known.has(createHash('sha256').update(row.message_id).digest('hex'))))continue;
  if(row.status==='ignored'||row.thread_id&&row.thread_id!==row.message_id||/^\s*(?:re\s*:|\[캐스틱\])|공고\s*문의|협업\s*제안/i.test(row.subject))continue;
  gmail[date]=(gmail[date]||0)+1;
 }
 const today=day(Date.now()),dates=[...Object.keys(gmail),...Object.keys(website),...Object.keys(castik),today].sort();
 const rows=[];
 for(let t=Date.parse(dates[0]+'T00:00:00Z');t<=Date.parse(today+'T00:00:00Z');t+=86400000){
  const date=new Date(t).toISOString().slice(0,10);
  rows.push({date,gmail:gmail[date]||0,website:website[date]||0,castik:castik[date]??null});
 }
 return {rows,verified:seed?.verified||null,mailSync:project.mail_checkpoint||null,mailEnabled:project.mail_enabled===true};
}
module.exports={channelReport};
