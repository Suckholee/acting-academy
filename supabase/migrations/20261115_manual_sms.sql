begin;
create table if not exists public.academy_sms_campaigns (
 id uuid primary key, digest text not null, source text not null check(source in ('casting','consultation')),
 template_id text not null, title text not null, total integer not null check(total between 1 and 100), created_at timestamptz not null default now()
);
create table if not exists public.academy_sms_batches(id uuid primary key, closed boolean not null default false,created_at timestamptz not null default now());
create table if not exists public.academy_sms_jobs (
 id bigint generated always as identity primary key,
 campaign_id uuid not null references public.academy_sms_campaigns(id) on delete cascade,
 application_id uuid references public.academy_casting_applications(id) on delete cascade,
 inquiry_id uuid references public.academy_inquiries(id) on delete cascade,
 name text not null, phone text not null check(phone ~ '^01[016789][0-9]{7,8}$'),message text not null check(length(message) between 10 and 1200),
 status text not null default 'pending' check(status in ('pending','sending','accepted','failed','unknown','canceled','skipped')),
 batch_id uuid, created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(num_nonnulls(application_id,inquiry_id)=1),unique(campaign_id,phone)
);
create index if not exists sms_jobs_pending on public.academy_sms_jobs(created_at,id) where status='pending';
create index if not exists sms_jobs_batch on public.academy_sms_jobs(batch_id);
create index if not exists sms_jobs_campaign on public.academy_sms_jobs(campaign_id);
alter table public.academy_sms_campaigns enable row level security;
alter table public.academy_sms_jobs enable row level security;
alter table public.academy_sms_batches enable row level security;
revoke all on public.academy_sms_campaigns,public.academy_sms_jobs,public.academy_sms_batches from public,anon,authenticated;
grant select,insert,update,delete on public.academy_sms_campaigns,public.academy_sms_jobs,public.academy_sms_batches to service_role;
grant usage,select on sequence public.academy_sms_jobs_id_seq to service_role;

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
 if total<1 or total>100 then raise exception 'invalid_count';end if;
 -- Recheck live records inside the transaction, so deleting a recipient never leaves a new orphan send.
 for j in select value from jsonb_array_elements(p_jobs) loop
  if p_source='casting' then
   perform 1 from public.academy_casting_applications where id=(j->>'recipientId')::uuid and expires_at>now() and regexp_replace(answers->>'phone','[[:space:]-]','','g')=j->>'phone' for share;
  elsif p_source='consultation' then
   perform 1 from public.academy_inquiries where id=(j->>'recipientId')::uuid and consent and not purposes @> '["무료특강 신청"]'::jsonb and regexp_replace(phone,'[[:space:]-]','','g')=j->>'phone' for share;
  else raise exception 'invalid_source'; end if;
  if not found then raise exception 'recipient_changed'; end if;
 end loop;
 insert into public.academy_sms_campaigns(id,digest,source,template_id,title,total) values(p_id,p_digest,p_source,p_template,p_title,total);
 insert into public.academy_sms_jobs(campaign_id,application_id,inquiry_id,name,phone,message)
 select p_id,case when p_source='casting' then (entry->>'recipientId')::uuid end,case when p_source='consultation' then (entry->>'recipientId')::uuid end,entry->>'name',entry->>'phone',entry->>'message' from jsonb_array_elements(p_jobs) entry;
 return jsonb_build_object('id',p_id,'total',total,'repeated',false);
end; $$;

create or replace function public.claim_academy_sms(p_batch uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare inserted uuid; jobs jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('manual:'||p_batch::text,0));
 if exists(select 1 from public.academy_sms_batches where id=p_batch and closed) then return '[]'::jsonb;end if;
 insert into public.academy_sms_batches(id) values(p_batch) on conflict do nothing returning id into inserted;
 if inserted is not null then
  delete from public.academy_sms_campaigns where created_at<now()-interval '90 days';
  delete from public.academy_sms_batches where created_at<now()-interval '7 days';
  update public.academy_sms_jobs set status='unknown',updated_at=now() where status='sending' and updated_at<now()-interval '10 minutes';
  update public.academy_sms_jobs j set status='skipped',updated_at=now() where status='pending' and (
   (application_id is not null and not exists(select 1 from public.academy_casting_applications a where a.id=j.application_id and a.expires_at>now() and regexp_replace(a.answers->>'phone','[[:space:]-]','','g')=j.phone)) or
   (inquiry_id is not null and not exists(select 1 from public.academy_inquiries a where a.id=j.inquiry_id and a.consent and regexp_replace(a.phone,'[[:space:]-]','','g')=j.phone)));
  with picked as (select id from public.academy_sms_jobs where status='pending' order by created_at,id limit 20 for update skip locked)
  update public.academy_sms_jobs j set status='sending',updated_at=now(),batch_id=p_batch from picked where j.id=picked.id;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'message',message,'recipients',jsonb_build_array(phone)) order by id),'[]'::jsonb) into jobs from public.academy_sms_jobs where batch_id=p_batch and status='sending' and updated_at>=now()-interval '10 minutes';
 return jobs;
end; $$;

create or replace function public.report_academy_sms(p_batch uuid,p_results jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('manual:'||p_batch::text,0));
 insert into public.academy_sms_batches(id,closed) values(p_batch,true) on conflict(id) do update set closed=true;
 update public.academy_sms_jobs j set status=coalesce((select r.status from jsonb_to_recordset(p_results) as r(id bigint,status text) where r.id=j.id),case when j.status='sending' and j.updated_at>=now()-interval '10 minutes' then 'pending' else 'unknown' end),updated_at=now() where batch_id=p_batch and status in ('sending','unknown');
end; $$;

create or replace function public.cancel_academy_sms(p_campaign uuid)
returns integer language plpgsql security invoker set search_path='' as $$
declare amount integer;
begin update public.academy_sms_jobs set status='canceled',updated_at=now() where campaign_id=p_campaign and status='pending';get diagnostics amount=row_count;return amount;end; $$;

create or replace function public.academy_sms_history()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('counts',(select coalesce(jsonb_object_agg(s.status,s.amount),'{}'::jsonb) from (select case when status='sending' and updated_at<now()-interval '10 minutes' then 'unknown' else status end as status,count(*) as amount from public.academy_sms_jobs where campaign_id=c.id group by 1) s)) order by c.created_at desc),'[]'::jsonb) from (select id,title,source,total,created_at from public.academy_sms_campaigns order by created_at desc limit 30) c;
$$;
revoke all on function public.enqueue_academy_sms(uuid,text,text,text,text,jsonb),public.claim_academy_sms(uuid),public.report_academy_sms(uuid,jsonb),public.cancel_academy_sms(uuid),public.academy_sms_history() from public,anon,authenticated;
grant execute on function public.enqueue_academy_sms(uuid,text,text,text,text,jsonb),public.claim_academy_sms(uuid),public.report_academy_sms(uuid,jsonb),public.cancel_academy_sms(uuid),public.academy_sms_history() to service_role;
commit;
