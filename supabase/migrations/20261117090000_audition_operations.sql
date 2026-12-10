begin;
alter table public.academy_audition_projects add column opens_at timestamptz,add column closes_at timestamptz,add check(closes_at is null or opens_at is null or closes_at>opens_at);
alter table public.academy_audition_guests add column sources jsonb not null default '[]'::jsonb check(jsonb_typeof(sources)='array');
create function public.import_audition_guest(p_data jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p academy_audition_projects;g academy_audition_guests;aid uuid;k uuid;src text;
begin
 k:=(p_data->>'project_id')::uuid;
 select * into p from academy_audition_projects where id=k for update;
 if not found then return jsonb_build_object('error','not_found');end if;
 if coalesce(p_data->>'name','')='' or p_data->>'phone' !~ '^01[016789][0-9]{7,8}$' then return jsonb_build_object('error','invalid');end if;
 aid:=(p_data->>'application_id')::uuid;
 if aid is not null and not exists(select 1 from academy_casting_applications where id=aid and call_id=p.call_id and expires_at>now()) then return jsonb_build_object('error','not_found');end if;
 select * into g from academy_audition_guests where project_id=k and phone=p_data->>'phone';
 if found then
  if lower(regexp_replace(g.name,'\s','','g'))<>lower(regexp_replace(p_data->>'name','\s','','g')) then return jsonb_build_object('error','contact_conflict');end if;
  update academy_audition_guests set sources=(select coalesce(jsonb_agg(v),'[]'::jsonb) from (select distinct value v from jsonb_array_elements(g.sources||coalesce(p_data->'sources','[]'::jsonb))) refs),application_id=coalesce(application_id,aid) where id=g.id;
  return jsonb_build_object('status','merged','id',g.id);
 end if;
 if coalesce(p_data->>'email','')<>'' and exists(select 1 from academy_audition_guests where project_id=k and lower(email)=lower(p_data->>'email')) then return jsonb_build_object('error','contact_conflict');end if;
 src:=case when aid is not null then 'casting' when p_data->>'source'='email' then 'email' else 'manual' end;
 insert into academy_audition_guests(id,project_id,application_id,name,phone,email,source,token_version,token_hash,sources)
 values((p_data->>'id')::uuid,k,aid,p_data->>'name',p_data->>'phone',coalesce(p_data->>'email',''),src,p_data->>'token_version',p_data->>'token_hash',coalesce(p_data->'sources','[]'::jsonb)) returning * into g;
 return jsonb_build_object('status','created','id',g.id);
exception when unique_violation then return jsonb_build_object('error','contact_conflict');
end $$;
revoke all on function import_audition_guest(jsonb) from public,anon,authenticated;
grant execute on function import_audition_guest(jsonb) to service_role;

create or replace function public.manage_audition_reservation(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p academy_audition_projects; s academy_audition_slots; g academy_audition_guests; n integer; k uuid; iid uuid;
begin
 k:=(p_data->>'project_id')::uuid;
 if p_action='create_project' then
  insert into academy_audition_projects(id,call_id,title,location,instructions)
  values(k,(p_data->>'call_id')::uuid,p_data->>'title',p_data->>'location',p_data->>'instructions') returning * into p;
  return jsonb_build_object('project',to_jsonb(p));
 end if;
 select * into p from academy_audition_projects where id=k for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if p_action='save_project' then
  if p.revision<>(p_data->>'revision')::integer then return jsonb_build_object('error','stale'); end if;
  update academy_audition_projects set title=p_data->>'title',location=p_data->>'location',instructions=p_data->>'instructions',is_open=(p_data->>'is_open')::boolean,opens_at=(p_data->>'opens_at')::timestamptz,closes_at=(p_data->>'closes_at')::timestamptz,revision=revision+1 where id=k returning * into p;
  return jsonb_build_object('project',to_jsonb(p));
 elsif p_action='save_slot' then
  select * into s from academy_audition_slots where id=(p_data->>'id')::uuid and project_id=k;
  if found then
   if s.revision<>(p_data->>'revision')::integer then return jsonb_build_object('error','stale'); end if;
   select count(*) into n from academy_audition_guests where slot_id=s.id;
   if n>(p_data->>'capacity')::integer then return jsonb_build_object('error','below_capacity'); end if;
   if n>0 and (s.starts_at<>(p_data->>'starts_at')::timestamptz or s.ends_at<>(p_data->>'ends_at')::timestamptz) then return jsonb_build_object('error','booked_time'); end if;
   update academy_audition_slots set starts_at=(p_data->>'starts_at')::timestamptz,ends_at=(p_data->>'ends_at')::timestamptz,capacity=(p_data->>'capacity')::integer,enabled=(p_data->>'enabled')::boolean,revision=revision+1 where id=s.id returning * into s;
  else
   if p_data->>'revision' is not null then return jsonb_build_object('error','not_found'); end if;
   insert into academy_audition_slots(id,project_id,starts_at,ends_at,capacity,enabled) values((p_data->>'id')::uuid,k,(p_data->>'starts_at')::timestamptz,(p_data->>'ends_at')::timestamptz,(p_data->>'capacity')::integer,(p_data->>'enabled')::boolean) returning * into s;
  end if;
  return jsonb_build_object('slot',to_jsonb(s));
 elsif p_action='add_guest' then
  iid:=(p_data->>'inquiry_id')::uuid;
  if p_data->>'application_id' is not null then
   insert into academy_audition_guests(id,project_id,application_id,name,phone,email,source,token_version,token_hash)
   select (p_data->>'id')::uuid,k,id,answers->>'name',regexp_replace(answers->>'phone','[^0-9+]','','g'),lower(coalesce(answers->>'email','')),'casting',p_data->>'token_version',p_data->>'token_hash' from academy_casting_applications where id=(p_data->>'application_id')::uuid and call_id=p.call_id and expires_at>now() returning * into g;
   if not found then return jsonb_build_object('error','not_found');end if;
  elsif iid is not null then
   insert into academy_audition_guests(id,project_id,inquiry_id,name,phone,email,source,token_version,token_hash)
   select (p_data->>'id')::uuid,k,id,name,regexp_replace(phone,'[^0-9+]','','g'),'','consultation',p_data->>'token_version',p_data->>'token_hash' from academy_inquiries where id=iid and consent and not purposes @> '["무료특강 신청"]'::jsonb returning * into g;
   if not found then return jsonb_build_object('error','not_found'); end if;
  else
   insert into academy_audition_guests(id,project_id,name,phone,email,source,token_version,token_hash)
   values((p_data->>'id')::uuid,k,p_data->>'name',p_data->>'phone',p_data->>'email',p_data->>'source',p_data->>'token_version',p_data->>'token_hash') returning * into g;
  end if;
  return jsonb_build_object('guest',to_jsonb(g));
 elsif p_action in ('rotate_link','revoke_link','cancel_booking') then
  select * into g from academy_audition_guests where id=(p_data->>'id')::uuid and project_id=k;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if g.revision<>(p_data->>'revision')::integer then return jsonb_build_object('error','stale'); end if;
  if p_action='rotate_link' then
   update academy_audition_guests set token_version=p_data->>'token_version',token_hash=p_data->>'token_hash',revoked=false,revision=revision+1 where id=g.id returning * into g;
  elsif p_action='revoke_link' then
   update academy_audition_guests set revoked=true,revision=revision+1 where id=g.id returning * into g;
  else
   update academy_audition_guests set slot_id=null,booked_at=null,revision=revision+1 where id=g.id returning * into g;
  end if;
  return jsonb_build_object('guest',to_jsonb(g));
 end if;
 return jsonb_build_object('error','invalid');
exception when unique_violation then return jsonb_build_object('error','duplicate');
end $$;

-- Limits are shared by all function instances. Only validated guest tokens allocate a row.
create table public.academy_audition_request_limits (
 guest_id uuid not null references academy_audition_guests(id) on delete cascade,
 action text not null check(action in ('view','book')),
 window_start timestamptz not null default now(), requests integer not null default 1,
 primary key(guest_id,action)
);
alter table academy_audition_request_limits enable row level security;
revoke all on academy_audition_request_limits from public,anon,authenticated;
create function public.allow_audition_request(p_id uuid,p_hash text,p_action text) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 if not exists(select 1 from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked) then return false;end if;
 insert into academy_audition_request_limits as limits(guest_id,action) values(p_id,p_action)
 on conflict(guest_id,action) do update set
 requests=case when limits.window_start<=now()-interval '1 minute' then 1 else limits.requests+1 end,
 window_start=case when limits.window_start<=now()-interval '1 minute' then now() else limits.window_start end
 returning requests into n;
 return n<=case when p_action='book' then 10 else 30 end;
end $$;
revoke all on function allow_audition_request(uuid,text,text) from public,anon,authenticated,service_role;
alter function public.audition_reservation_view(uuid,text) rename to audition_reservation_view_internal;
alter function public.book_audition_slot(uuid,text,uuid,integer) rename to book_audition_slot_internal;
create or replace function public.audition_reservation_view_internal(p_id uuid,p_hash text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare g academy_audition_guests; p academy_audition_projects;
begin
 select * into g from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked;
 if not found then return jsonb_build_object('error','invalid_link'); end if;
 select * into p from academy_audition_projects where id=g.project_id;
 if exists(select 1 from academy_audition_slots where project_id=p.id) and not exists(select 1 from academy_audition_slots where project_id=p.id and ends_at>now()-interval '30 days') then return jsonb_build_object('error','expired'); end if;
 return jsonb_build_object('project',jsonb_build_object('title',p.title,'location',p.location,'instructions',p.instructions,'is_open',p.is_open and (p.opens_at is null or now()>=p.opens_at) and (p.closes_at is null or now()<p.closes_at),'opens_at',p.opens_at,'closes_at',p.closes_at),
  'guest',jsonb_build_object('name',left(g.name,1)||repeat('*',greatest(char_length(g.name)-1,1)),'slot_id',g.slot_id,'revision',g.revision),
  'slots',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'starts_at',s.starts_at,'ends_at',s.ends_at,'capacity',s.capacity,'enabled',s.enabled,'booked',(select count(*) from academy_audition_guests a where a.slot_id=s.id),'past',s.starts_at<=now()) order by s.starts_at) from academy_audition_slots s where s.project_id=p.id),'[]'::jsonb));
end $$;

create or replace function public.book_audition_slot_internal(p_id uuid,p_hash text,p_slot uuid,p_revision integer) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare g academy_audition_guests; p academy_audition_projects; s academy_audition_slots; k uuid;
begin
 select project_id into k from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked;
 if not found then return jsonb_build_object('error','invalid_link'); end if;
 select * into p from academy_audition_projects where id=k for update;
 select * into g from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked;
 if not found then return jsonb_build_object('error','invalid_link'); end if;
 if g.slot_id is not distinct from p_slot then return audition_reservation_view_internal(p_id,p_hash); end if;
 if g.revision<>p_revision then return jsonb_build_object('error','stale'); end if;
 if not p.is_open or (p.opens_at is not null and now()<p.opens_at) or (p.closes_at is not null and now()>=p.closes_at) then return jsonb_build_object('error','closed'); end if;
 if g.slot_id is not null and exists(select 1 from academy_audition_slots where id=g.slot_id and starts_at<=now()) then return jsonb_build_object('error','past'); end if;
 if p_slot is not null then
  select * into s from academy_audition_slots where id=p_slot and project_id=k;
  if not found then return jsonb_build_object('error','invalid_slot'); end if;
  if not s.enabled or s.starts_at<=now() then return jsonb_build_object('error','closed'); end if;
  if (select count(*) from academy_audition_guests where slot_id=s.id)>=s.capacity then return jsonb_build_object('error','full'); end if;
 end if;
 update academy_audition_guests set slot_id=p_slot,booked_at=case when p_slot is null then null else now() end,revision=revision+1 where id=p_id;
 return audition_reservation_view_internal(p_id,p_hash);
end $$;
revoke all on function audition_reservation_view_internal(uuid,text),book_audition_slot_internal(uuid,text,uuid,integer) from public,anon,authenticated,service_role;
create function public.audition_reservation_view(p_id uuid,p_hash text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if not exists(select 1 from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked) then return jsonb_build_object('error','invalid_link');end if;
 if not allow_audition_request(p_id,p_hash,'view') then return jsonb_build_object('error','rate_limited');end if;
 return audition_reservation_view_internal(p_id,p_hash);
exception when lock_not_available then return jsonb_build_object('error','busy');
end $$;
create function public.book_audition_slot(p_id uuid,p_hash text,p_slot uuid,p_revision integer) returns jsonb
language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if not exists(select 1 from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked) then return jsonb_build_object('error','invalid_link');end if;
 if not allow_audition_request(p_id,p_hash,'book') then return jsonb_build_object('error','rate_limited');end if;
 return book_audition_slot_internal(p_id,p_hash,p_slot,p_revision);
exception when lock_not_available then return jsonb_build_object('error','busy');
end $$;
revoke all on function audition_reservation_view(uuid,text),book_audition_slot(uuid,text,uuid,integer) from public,anon,authenticated;
grant execute on function audition_reservation_view(uuid,text),book_audition_slot(uuid,text,uuid,integer) to service_role;
alter table public.academy_sms_campaigns drop constraint academy_sms_campaigns_total_check;
alter table public.academy_sms_campaigns add constraint academy_sms_campaigns_total_check check(total between 1 and (case when source='reservation' then 1000 else 100 end));
create or replace function public.enqueue_academy_sms(p_id uuid,p_digest text,p_source text,p_template text,p_title text,p_jobs jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare old public.academy_sms_campaigns; j jsonb; total integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sms-campaign:'||p_id::text,0));
 select * into old from public.academy_sms_campaigns where id=p_id;
 if found then
  if old.digest<>p_digest then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',old.id,'total',old.total,'repeated',true);
 end if;
 total=jsonb_array_length(p_jobs);
 if total<1 or total>(case when p_source='reservation' then 1000 else 100 end) then raise exception 'invalid_count';end if;
 -- Recheck live records inside the transaction, so deleting a recipient never leaves a new orphan send.
 for j in select value from jsonb_array_elements(p_jobs) loop
  if p_source='casting' then
   perform 1 from public.academy_casting_applications where id=(j->>'recipientId')::uuid and expires_at>now() and regexp_replace(answers->>'phone','[[:space:]-]','','g')=j->>'phone' for share;
  elsif p_source='reservation' then
   perform 1 from public.academy_audition_guests where id=(j->>'recipientId')::uuid and not revoked and phone=j->>'phone' and token_hash=j->>'reservationHash' for share;
  elsif p_source='consultation' then
   perform 1 from public.academy_inquiries where id=(j->>'recipientId')::uuid and consent and not purposes @> '["무료특강 신청"]'::jsonb and regexp_replace(phone,'[[:space:]-]','','g')=j->>'phone' for share;
  else raise exception 'invalid_source'; end if;
  if not found then raise exception 'recipient_changed'; end if;
 end loop;
 insert into public.academy_sms_campaigns(id,digest,source,template_id,title,total) values(p_id,p_digest,p_source,p_template,p_title,total);
 insert into public.academy_sms_jobs(campaign_id,application_id,inquiry_id,reservation_guest_id,reservation_hash,name,phone,message)
 select p_id,case when p_source='casting' then (entry->>'recipientId')::uuid end,case when p_source='consultation' then (entry->>'recipientId')::uuid end,case when p_source='reservation' then (entry->>'recipientId')::uuid end,case when p_source='reservation' then entry->>'reservationHash' end,entry->>'name',entry->>'phone',entry->>'message' from jsonb_array_elements(p_jobs) entry;
 return jsonb_build_object('id',p_id,'total',total,'repeated',false);
end; $$;


create function public.create_audition_schedule(p_project uuid,p_slots jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare entry jsonb; existing academy_audition_slots; made integer;
begin
 perform 1 from academy_audition_projects where id=p_project for update;
 if not found then return jsonb_build_object('error','not_found');end if;
 if jsonb_array_length(p_slots)<1 or jsonb_array_length(p_slots)>300 then return jsonb_build_object('error','invalid');end if;
 for entry in select value from jsonb_array_elements(p_slots) loop
  if (entry->>'starts_at')::timestamptz<=now() then return jsonb_build_object('error','past');end if;
  for existing in select * from academy_audition_slots where project_id=p_project and starts_at<(entry->>'ends_at')::timestamptz and ends_at>(entry->>'starts_at')::timestamptz loop
   if existing.starts_at<>(entry->>'starts_at')::timestamptz or existing.ends_at<>(entry->>'ends_at')::timestamptz or existing.capacity<>(entry->>'capacity')::integer then return jsonb_build_object('error','duplicate');end if;
  end loop;
 end loop;
 insert into academy_audition_slots(id,project_id,starts_at,ends_at,capacity,enabled)
 select (v->>'id')::uuid,p_project,(v->>'starts_at')::timestamptz,(v->>'ends_at')::timestamptz,(v->>'capacity')::integer,true from jsonb_array_elements(p_slots) v
 where not exists(select 1 from academy_audition_slots where project_id=p_project and starts_at=(v->>'starts_at')::timestamptz);
 get diagnostics made=row_count;
 return jsonb_build_object('created',made,'reused',jsonb_array_length(p_slots)-made);
end $$;
revoke all on function create_audition_schedule(uuid,jsonb) from public,anon,authenticated;
grant execute on function create_audition_schedule(uuid,jsonb) to service_role;

commit;
