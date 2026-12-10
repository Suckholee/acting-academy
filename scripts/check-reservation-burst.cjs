// Local demo HTTP load check. Never runs against the production host or sends SMS.
const assert=require('node:assert/strict'),fs=require('node:fs');
const origin=process.argv[2]||'http://127.0.0.1:4186',url=new URL(origin);
if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('로컬 시연 환경에서만 실행할 수 있습니다.');
let cookie='';
async function api(path,body){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:origin,...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});if(path==='/api/admin-auth')cookie=r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');return {status:r.status,body:await r.json()};}
(async()=>{
 assert.equal((await api('/api/admin-auth',{password:'preview-only'})).status,200);
 const list=await api('/api/admin-audition-reservations');assert.equal(list.body.demo,true,'demo marker required');
 const project=list.body.projects.find(p=>p.title.includes('시연'));assert(project);
 const detail=(await api('/api/admin-audition-reservations?projectId='+project.id)).body;assert.equal(detail.guests.length,500);
 const p=detail.project;assert.equal(p.is_open,false);
 await api('/api/admin-audition-reservations',{action:'save_project',project_id:p.id,revision:p.revision,title:p.title,location:p.location,instructions:p.instructions,is_open:true});
 const slot=detail.slots[0],times=[],statuses={};
 const results=await Promise.all(detail.guests.map(async g=>{const start=performance.now(),r=await api('/api/audition-reservations',{action:'book',token:g.link.split('#')[1],slot_id:slot.id,revision:g.revision});times.push(performance.now()-start);statuses[r.status]=(statuses[r.status]||0)+1;return {g,...r};}));
 const winners=results.filter(r=>r.status===200);assert.equal(winners.length,10);assert.equal(results.filter(r=>r.status===409).length,490);
 for(const {g} of winners){const retry=await api('/api/audition-reservations',{action:'book',token:g.link.split('#')[1],slot_id:slot.id,revision:0});assert.equal(retry.body.guest.slot_id,slot.id);}
 const final=(await api('/api/admin-audition-reservations?projectId='+p.id)).body;assert.equal(final.guests.filter(g=>g.slot_id===slot.id).length,10);
 await api('/api/admin-audition-reservations',{action:'save_project',project_id:p.id,revision:final.project.revision,title:p.title,location:p.location,instructions:p.instructions,is_open:false});
 times.sort((a,b)=>a-b);const report={environment:'local HTTP + PGlite (single database connection; not production capacity)',requests:results.length,statuses,confirmed:10,retryDuplicates:0,p95_ms:Math.round(times[Math.floor(times.length*.95)]),max_ms:Math.round(times.at(-1))};console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
