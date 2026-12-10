const {PGlite}=require('@electric-sql/pglite'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const core=require('../api/_audition-reservations');
function createDemo({showcase=false}={}){
 const db=new PGlite();const call=async(name,values)=>(await db.query('select '+name+'('+values.map((_,i)=>'$'+(i+1)).join(',')+') as result',values)).rows[0].result;
 const ready=(async()=>{
  await db.exec("create role anon;create role authenticated;create role service_role;create table academy_inquiries(id uuid primary key,name text,phone text,consent boolean default true,purposes jsonb default '[]');");
  const casting=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261111_casting.sql'),'utf8');await db.exec(casting.slice(0,casting.indexOf('-- The call lock'))+'commit;');
  for(const file of ['20261115_manual_sms.sql','20261116120000_audition_reservations.sql','20261116120100_audition_gmail.sql','20261116120200_audition_sms.sql','20261117090000_audition_operations.sql'])await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/migrations',file),'utf8'));
  const project=crypto.randomUUID();await call('manage_audition_reservation',['create_project',{project_id:project,title:'겨울 신인 배우 오디션 · 시연',location:'김정태 배우아카데미 · 2층 오디션실',instructions:'시작 10분 전까지 도착해주세요. 자유 연기 1분을 준비해주세요.'}]);await call('manage_audition_reservation',['save_project',{project_id:project,title:'겨울 신인 배우 오디션 · 시연',location:'김정태 배우아카데미 · 2층 오디션실',instructions:'시작 10분 전까지 도착해주세요. 자유 연기 1분을 준비해주세요.',is_open:false,revision:0}]);
  const slots=require('../src/reservations/schedule.cjs').buildSchedule({from:'2026-11-28',to:'2026-12-02'}).map(s=>({...s,id:crypto.randomUUID()}));await call('create_audition_schedule',[project,slots]);
  for(let i=0;i<(showcase?500:3);i++){const guest={id:crypto.randomUUID(),project_id:project,name:'가상지원자'+String(i+1).padStart(3,'0'),phone:'010'+String(i+1).padStart(8,'0'),email:'',source:'manual',token_version:crypto.randomBytes(24).toString('hex')};guest.token_hash=core.hashToken(core.tokenFor(guest));await call('manage_audition_reservation',['add_guest',guest]);}

 })();
 const repo={demo:true,async projects(){await ready;return (await db.query('select * from academy_audition_projects order by created_at desc')).rows;},async detail(id){await ready;return {project:(await db.query('select * from academy_audition_projects where id=$1',[id])).rows[0],slots:(await db.query('select * from academy_audition_slots where project_id=$1 order by starts_at',[id])).rows,guests:(await db.query('select * from academy_audition_guests where project_id=$1 order by created_at',[id])).rows};},async importGuest(data){await ready;return call('import_audition_guest',[data]);},async schedule(id,slots){await ready;return call('create_audition_schedule',[id,slots]);},async manage(action,data){await ready;return call('manage_audition_reservation',[action,data]);},async view(id,hash){await ready;return call('audition_reservation_view',[id,hash]);},async book(id,hash,slot,revision){await ready;return call('book_audition_slot',[id,hash,slot,revision]);}};
 const smsStore={async request(route,options={}){await ready;
  if(route.includes('/rpc/academy_sms_history'))return call('academy_sms_history',[]);
  if(route.includes('/rpc/enqueue_academy_sms')){const b=JSON.parse(options.body);return call('enqueue_academy_sms',[b.p_id,b.p_digest,b.p_source,b.p_template,b.p_title,b.p_jobs]);}
  if(route.includes('academy_casting_sms_device'))return [{state:'ready',last_seen_at:new Date().toISOString()}];
  if(route.includes('academy_casting_calls'))return [];
  const u=new URL(route,'http://demo'),table=u.pathname.split('/').at(-1);
  if(!['academy_audition_guests','academy_audition_projects','academy_sms_jobs'].includes(table))throw Error('demo_route');
  let rows=(await db.query('select * from '+table)).rows;
  for(const key of ['id','project_id','campaign_id']){const filter=u.searchParams.get(key);if(filter?.startsWith('eq.'))rows=rows.filter(r=>r[key]===filter.slice(3));else if(filter?.startsWith('in.(')){const ids=filter.slice(4,-1).split(',');rows=rows.filter(r=>ids.includes(r[key]));}}
  rows.sort((a,b)=>a.id.localeCompare(b.id));const offset=Number(u.searchParams.get('offset'))||0,limit=Number(u.searchParams.get('limit'))||rows.length;return rows.slice(offset,offset+limit);
 }};
 const messageHandler=require('../api/admin-messages').createHandler({store:smsStore,env:{...process.env,SMS_MANUAL_ENABLED:'true',ACADEMY_SITE_URL:'http://127.0.0.1:'+(process.env.KJT_PREVIEW_PORT||4174)}});
 return {messages:async(req,res)=>{const json=res.json.bind(res);res.json=data=>json({...data,demo:true});return messageHandler(req,res);},admin:core.createAdminHandler({repo}),guest:core.createGuestHandler({repo}),gmail:async(req,res)=>{if(!await require('../api/_admin').requireAdmin(req,res))return;if(req.method!=='GET')return res.status(409).json({error:'시연 환경입니다. 실제 Gmail 연결은 운영 서버에서 설정해주세요.'});const id=new URL(req.url,'http://localhost').searchParams.get('projectId');return res.json({configured:false,connected:false,account:'kactstar@gmail.com',project:(await repo.detail(id)).project,messages:[]});}};
}
module.exports={createDemo};
