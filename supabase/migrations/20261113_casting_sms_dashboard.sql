begin;

alter table public.academy_casting_notifications add column if not exists sms_batch_id uuid;
create index if not exists casting_notifications_sms_batch on public.academy_casting_notifications(sms_batch_id) where sms_batch_id is not null;
create index if not exists casting_notifications_sending on public.academy_casting_notifications(updated_at) where status='sending';

create table if not exists public.academy_casting_sms_batches (
 id uuid primary key,
 closed boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.academy_casting_sms_batches enable row level security;
revoke all on public.academy_casting_sms_batches from public, anon, authenticated;
grant select, insert, update, delete on public.academy_casting_sms_batches to service_role;

create table if not exists public.academy_casting_sms_device (
 id boolean primary key check (id),
 last_seen_at timestamptz not null,
 state text not null check (state in ('ready','paused','no_sim','no_permission','limited'))
);
alter table public.academy_casting_sms_device enable row level security;
revoke all on public.academy_casting_sms_device from public, anon, authenticated;
grant select, insert, update on public.academy_casting_sms_device to service_role;

create or replace function public.claim_casting_sms_batch(p_batch uuid, p_since timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare jobs jsonb; inserted uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_batch::text,0));
 if exists(select 1 from public.academy_casting_sms_batches where id=p_batch and closed) then return '[]'::jsonb; end if;
 insert into public.academy_casting_sms_batches(id) values(p_batch) on conflict do nothing returning id into inserted;
 if inserted is not null then
  delete from public.academy_casting_sms_batches where created_at < now()-interval '7 days';
  update public.academy_casting_notifications set status='unknown',updated_at=now()
   where status='sending' and updated_at < now()-interval '10 minutes';
  with picked as (
   select id from public.academy_casting_notifications
    where status='pending' and created_at>=p_since order by created_at,id limit 20 for update skip locked
  )
  update public.academy_casting_notifications n
   set status='sending', updated_at=now(), sms_batch_id=p_batch from picked where n.id=picked.id;
 end if;

 with selected as materialized (
  select * from public.academy_casting_notifications
  where sms_batch_id=p_batch and status='sending' and updated_at>=now()-interval '10 minutes'
 ), confirmed_slots as materialized (
  select distinct a.call_id, slot.value as slot
  from (select distinct a.call_id from selected n join public.academy_casting_applications a on a.id=n.application_id where n.kind='schedule') a
  join public.academy_casting_workflows w on w.call_id=a.call_id
  join public.academy_casting_calls c on c.id=a.call_id
  cross join lateral jsonb_array_elements(w.document#>'{schedule,assigned}') slot
  where w.document#>>'{schedule,confirmed}'='true' and w.document->>'callRevision'=c.revision::text
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',n.id,'kind',n.kind,'callId',c.id,'title',c.document->>'title',
  'phone',case when n.kind<>'staff' then a.answers->>'phone' end,
  'location',c.document->>'location','slot',n.slot,
  'eligible',a.expires_at>now() and (n.kind<>'schedule' or (
   exists(select 1 from confirmed_slots s where s.call_id=c.id and s.slot=n.slot)
   and (((n.slot->>'date')||'T'||(n.slot->>'time')||':00+09:00')::timestamptz>now())
  ))) order by n.created_at,n.id),'[]'::jsonb) into jobs
 from selected n
 join public.academy_casting_applications a on a.id=n.application_id
 join public.academy_casting_calls c on c.id=a.call_id;
 return jobs;
end; $$;

create or replace function public.report_casting_sms_batch(p_batch uuid, p_results jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_batch::text,0));
 -- Close even when a timed-out claim has not reached the database yet.
 insert into public.academy_casting_sms_batches(id,closed) values(p_batch,true)
 on conflict(id) do update set closed=true;
 update public.academy_casting_notifications n
 set status=coalesce(
  (select r.status from jsonb_to_recordset(p_results) as r(id bigint,status text) where r.id=n.id),
  case when n.status='sending' and n.updated_at>=now()-interval '10 minutes' then 'pending' else 'unknown' end
 ),updated_at=now()
 where n.sms_batch_id=p_batch and n.status in ('sending','unknown');
end;
$$;

create or replace function public.casting_sms_dashboard(p_call uuid, p_since timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$
 with queue as (
  select n.kind,
   case when n.status='sending' and n.updated_at < now()-interval '10 minutes' then 'unknown'
        when n.status='pending' and n.created_at<p_since then 'skipped'
        else n.status end as status,n.created_at,n.updated_at
  from public.academy_casting_applications a
  join public.academy_casting_notifications n on n.application_id=a.id
  where a.call_id=p_call
 ), totals as (
  select kind,status,count(*) as count from queue group by kind,status
 )
 select jsonb_build_object(
  'device',(select to_jsonb(d)-'id' from public.academy_casting_sms_device d where d.id),
  'counts',coalesce((select jsonb_agg(to_jsonb(t)) from totals t),'[]'::jsonb),
  'oldestPendingAt',(select min(created_at) from queue where status='pending'),
  'lastResultAt',(select max(updated_at) from queue where status in ('accepted','failed','unknown'))
 );
$$;

revoke all on function public.claim_casting_sms_batch(uuid,timestamptz),public.report_casting_sms_batch(uuid,jsonb),public.casting_sms_dashboard(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.claim_casting_sms_batch(uuid,timestamptz),public.report_casting_sms_batch(uuid,jsonb),public.casting_sms_dashboard(uuid,timestamptz) to service_role;

commit;
