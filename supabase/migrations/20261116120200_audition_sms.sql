begin;
grant update on public.academy_audition_guests to service_role;
alter table public.academy_sms_campaigns drop constraint academy_sms_campaigns_source_check;
alter table public.academy_sms_campaigns add constraint academy_sms_campaigns_source_check check(source in ('casting','consultation','reservation'));
alter table public.academy_sms_jobs add column reservation_guest_id uuid references public.academy_audition_guests(id) on delete cascade, add column reservation_hash text;
alter table public.academy_sms_jobs drop constraint academy_sms_jobs_check;
alter table public.academy_sms_jobs add constraint academy_sms_jobs_check check(num_nonnulls(application_id,inquiry_id,reservation_guest_id)=1);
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
   (reservation_guest_id is not null and not exists(select 1 from public.academy_audition_guests a where a.id=j.reservation_guest_id and not a.revoked and a.phone=j.phone and a.token_hash=j.reservation_hash)) or
   (inquiry_id is not null and not exists(select 1 from public.academy_inquiries a where a.id=j.inquiry_id and a.consent and regexp_replace(a.phone,'[[:space:]-]','','g')=j.phone)));
  with picked as (select id from public.academy_sms_jobs where status='pending' order by created_at,id limit 20 for update skip locked)
  update public.academy_sms_jobs j set status='sending',updated_at=now(),batch_id=p_batch from picked where j.id=picked.id;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'message',message,'recipients',jsonb_build_array(phone)) order by id),'[]'::jsonb) into jobs from public.academy_sms_jobs where batch_id=p_batch and status='sending' and updated_at>=now()-interval '10 minutes';
 return jobs;
end; $$;


commit;
