begin;

create table public.academy_casting_notifications (
 id bigint generated always as identity primary key,
 application_id uuid not null references public.academy_casting_applications(id) on delete cascade,
 kind text not null check (kind in ('receipt','staff','schedule')),
 event_key text not null,
 slot jsonb,
 status text not null default 'pending' check (status in ('pending','sending','accepted','failed','unknown','skipped')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 provider_group_id text,
 unique(application_id,kind,event_key)
);
create index casting_notifications_pending on public.academy_casting_notifications(created_at,id) where status='pending';
alter table public.academy_casting_notifications enable row level security;
revoke all on public.academy_casting_notifications from public,anon,authenticated;
grant select,insert,update on public.academy_casting_notifications to service_role;
grant usage on sequence public.academy_casting_notifications_id_seq to service_role;

create function public.enqueue_casting_receipt() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.academy_casting_notifications(application_id,kind,event_key)
 values(new.id,'receipt','submission'),(new.id,'staff','submission');
 return new;
end; $$;
create trigger casting_receipt_notifications after insert on public.academy_casting_applications
 for each row execute function public.enqueue_casting_receipt();

create function public.enqueue_casting_schedule() returns trigger language plpgsql security invoker set search_path='' as $$
declare assignment jsonb; previous_slot jsonb;
begin
 if tg_op='UPDATE' and old.document->'schedule'=new.document->'schedule' then return new; end if;
 update public.academy_casting_notifications n set status='skipped',updated_at=now()
 from public.academy_casting_applications a
 where n.application_id=a.id and a.call_id=new.call_id and n.kind='schedule' and n.status='pending'
 and (new.document#>>'{schedule,confirmed}' is distinct from 'true' or not exists (
  select 1 from jsonb_array_elements(new.document#>'{schedule,assigned}') s where s=n.slot
 ));
 if new.document#>>'{schedule,confirmed}' is distinct from 'true' then return new; end if;
 for assignment in select value from jsonb_array_elements(new.document#>'{schedule,assigned}') loop
  if tg_op='UPDATE' and old.document#>>'{schedule,confirmed}'='true' and exists (
   select 1 from jsonb_array_elements(old.document#>'{schedule,assigned}') s where s=assignment
  ) then continue; end if;
  select n.slot into previous_slot from public.academy_casting_notifications n
   where n.application_id=(assignment->>'id')::uuid and n.kind='schedule' and n.status in ('pending','sending','accepted','unknown')
   order by n.id desc limit 1;
  if previous_slot=assignment then continue; end if;
  insert into public.academy_casting_notifications(application_id,kind,event_key,slot)
   select a.id,'schedule',new.revision::text,assignment from public.academy_casting_applications a
   where a.id=(assignment->>'id')::uuid and a.call_id=new.call_id and a.expires_at>now()
   on conflict do nothing;
 end loop;
 return new;
end; $$;
create trigger casting_schedule_notifications after insert or update on public.academy_casting_workflows
 for each row execute function public.enqueue_casting_schedule();

create function public.claim_casting_notifications(p_since timestamptz,p_limit integer default 10) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare jobs jsonb;
begin
 -- A worker that stopped after dispatch may have sent the message. Never resend it automatically.
 update public.academy_casting_notifications set status='unknown',updated_at=now()
 where status='sending' and updated_at<now()-interval '10 minutes';
 with picked as (
  select n.id from public.academy_casting_notifications n
  where n.status='pending' and n.created_at>=p_since
  order by n.created_at,n.id limit greatest(0,least(p_limit,20)) for update skip locked
 ), claimed as (
  update public.academy_casting_notifications n set status='sending',updated_at=now()
  from picked where n.id=picked.id returning n.*
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',n.id,'kind',n.kind,'callId',c.id,'title',c.document->>'title',
  'phone',case when n.kind<>'staff' then a.answers->>'phone' end,
  'location',c.document->>'location','slot',n.slot,
  'eligible',a.expires_at>now() and (n.kind<>'schedule' or (
    w.document#>>'{schedule,confirmed}'='true'
    and w.document->>'callRevision'=c.revision::text
    and exists(select 1 from jsonb_array_elements(w.document#>'{schedule,assigned}') s where s=n.slot)
    and (((n.slot->>'date')||'T'||(n.slot->>'time')||':00+09:00')::timestamptz>now())
  )))), '[]'::jsonb) into jobs
 from claimed n join public.academy_casting_applications a on a.id=n.application_id
 join public.academy_casting_calls c on c.id=a.call_id
 left join public.academy_casting_workflows w on w.call_id=c.id;
 return jobs;
end; $$;
revoke all on function public.enqueue_casting_receipt(),public.enqueue_casting_schedule(),public.claim_casting_notifications(timestamptz,integer) from public,anon,authenticated;
grant execute on function public.enqueue_casting_receipt(),public.enqueue_casting_schedule(),public.claim_casting_notifications(timestamptz,integer) to service_role;
commit;
