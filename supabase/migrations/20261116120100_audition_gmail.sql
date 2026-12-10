begin;
alter table academy_audition_projects add column mail_subject text not null default '' check(length(mail_subject)<=120), add column mail_enabled boolean not null default false, add column mail_since timestamptz not null default now(), add column mail_checkpoint timestamptz, add column mail_page text, add column mail_until timestamptz, add column mail_lease uuid, add column mail_leased_at timestamptz, add column mail_last_sync timestamptz, add column mail_error text;
create unique index academy_audition_application on academy_audition_guests(project_id,application_id) where application_id is not null;
create table academy_gmail_connection (
 id text primary key check(id='academy'), email text not null, encrypted_token text not null, updated_at timestamptz not null default now()
);
create table academy_audition_mail (
 id uuid primary key, project_id uuid not null references academy_audition_projects(id),
 mailbox text not null, message_id text not null, subject text not null, sender text not null,
 received_at timestamptz not null, excerpt text not null check(length(excerpt)<=12000),
 candidate jsonb not null, reason text not null default '',
 status text not null default 'review' check(status in ('review','imported','ignored')),
 guest_id uuid references academy_audition_guests(id) on delete set null,
 created_at timestamptz not null default now(), unique(mailbox,message_id)
);
create index audition_mail_project on academy_audition_mail(project_id,created_at desc);
alter table academy_gmail_connection enable row level security;
alter table academy_audition_mail enable row level security;
revoke all on academy_gmail_connection,academy_audition_mail from public,anon,authenticated;
grant select,insert,update,delete on academy_gmail_connection,academy_audition_mail to service_role;
grant update on academy_audition_projects to service_role;

create function claim_audition_mail_sync(p_project uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p academy_audition_projects;
begin
 update academy_audition_projects set mail_lease=p_lease,mail_leased_at=now(),mail_until=coalesce(mail_until,now())
 where id=p_project and mail_enabled and mail_subject<>'' and (mail_lease is null or mail_leased_at<now()-interval '5 minutes') returning * into p;
 if not found then return null;end if;
 return to_jsonb(p);
end $$;

create function import_audition_mail(p_data jsonb,p_approve boolean default false) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p academy_audition_projects; m academy_audition_mail; g academy_audition_guests; c jsonb; app uuid; matches integer; existing_name text; result jsonb;
begin
 select * into p from academy_audition_projects where id=(p_data->>'project_id')::uuid for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if p_approve then
  select * into m from academy_audition_mail where id=(p_data->>'mail_id')::uuid and project_id=p.id for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if m.status='imported' then return jsonb_build_object('status','imported','guest_id',m.guest_id); end if;
  c=p_data->'candidate';
 else
  if not p.mail_enabled then return jsonb_build_object('error','closed'); end if;
  insert into academy_audition_mail(id,project_id,mailbox,message_id,subject,sender,received_at,excerpt,candidate,reason)
  values((p_data->>'mail_id')::uuid,p.id,p_data->>'mailbox',p_data->>'message_id',p_data->>'subject',p_data->>'sender',(p_data->>'received_at')::timestamptz,p_data->>'excerpt',p_data->'candidate',coalesce(p_data->>'reason','')) on conflict(mailbox,message_id) do nothing returning * into m;
  if not found then return jsonb_build_object('status','already_seen'); end if;
  if coalesce(p_data->>'reason','')<>'' then return jsonb_build_object('status','review'); end if;
  c=m.candidate;
 end if;
 if length(coalesce(c->>'name','')) not between 1 and 80 or coalesce(c->>'phone','') !~ '^01[016789][0-9]{7,8}$' then
  update academy_audition_mail set reason='이름·휴대전화 확인 필요' where id=m.id; return jsonb_build_object('status','review');
 end if;
 -- Resolve conflicting existing audition applications before creating a textable guest.
 if p.call_id is not null then
  select count(*),min(id::text)::uuid into matches,app from academy_casting_applications where call_id=p.call_id and regexp_replace(answers->>'phone','[^0-9]','','g')=c->>'phone';
  if matches>1 then update academy_audition_mail set reason='기존 공고 지원서가 여러 건입니다.' where id=m.id;return jsonb_build_object('status','review');end if;
  if matches=1 then
   select answers->>'name' into existing_name from academy_casting_applications where id=app;
   if existing_name<>c->>'name' then update academy_audition_mail set reason='기존 공고 지원자의 이름과 다릅니다.' where id=m.id;return jsonb_build_object('status','review');end if;
  end if;
 end if;
 select count(*),min(id::text)::uuid into matches,app from academy_audition_guests where project_id=p.id and (phone=c->>'phone' or (c->>'email'<>'' and lower(email)=lower(c->>'email')));
 if matches>1 then update academy_audition_mail set reason='연락처와 이메일이 서로 다른 기존 신청자와 일치합니다.' where id=m.id;return jsonb_build_object('status','review');end if;
 if matches=1 then
  select * into g from academy_audition_guests where id=app;
  if g.name<>c->>'name' then update academy_audition_mail set reason='동일 연락처의 기존 신청자 이름과 다릅니다.' where id=m.id;return jsonb_build_object('status','review');end if;
 else
  insert into academy_audition_guests(id,project_id,name,phone,email,source,token_version,token_hash)
  values((p_data->>'guest_id')::uuid,p.id,c->>'name',c->>'phone',coalesce(c->>'email',''),'email',p_data->>'token_version',p_data->>'token_hash') returning * into g;
 end if;
 if p.call_id is not null and g.application_id is null then
  select count(*),min(id::text)::uuid into matches,app from academy_casting_applications where call_id=p.call_id and regexp_replace(answers->>'phone','[^0-9]','','g')=g.phone;
  if matches>1 then update academy_audition_mail set reason='같은 연락처로 기존 공고 지원서가 여러 건 있습니다.',guest_id=g.id where id=m.id;return jsonb_build_object('status','review');end if;
  if matches=1 then
   select answers->>'name' into existing_name from academy_casting_applications where id=app;
   if existing_name<>g.name then update academy_audition_mail set reason='기존 공고 지원자의 이름과 다릅니다.',guest_id=g.id where id=m.id;return jsonb_build_object('status','review');end if;
  else
   app=gen_random_uuid();
   insert into academy_casting_applications(id,call_id,answers,profile,consent_notice)
   values(app,p.call_id,jsonb_build_object('name',g.name,'phone',g.phone,'email',g.email,'birthYear','','gender','','region','','roles','[]'::jsonb,'dates','[]'::jsonb,'experience','','skills','','notes','Gmail 접수 · 추가 지원 정보는 원문을 확인해주세요.','entrySource','gmail','consultationConsent',false,'aiConsent',false),
   jsonb_build_object('name','Gmail 원문에서 첨부 확인','photos','[]'::jsonb,'gmailMessageId',m.message_id),jsonb_build_object('source','gmail','messageId',m.message_id,'receivedAt',m.received_at,'consultation',jsonb_build_object('agreed',false)));
  end if;
  update academy_audition_guests set application_id=app where id=g.id;
 end if;
 update academy_audition_mail set status='imported',candidate=c,reason='',guest_id=g.id where id=m.id;
 return jsonb_build_object('status','imported','guest_id',g.id);
end $$;
revoke all on function claim_audition_mail_sync(uuid,uuid),import_audition_mail(jsonb,boolean) from public,anon,authenticated;
grant execute on function claim_audition_mail_sync(uuid,uuid),import_audition_mail(jsonb,boolean) to service_role;
create function save_audition_mail_settings(p_id uuid,p_subject text,p_since timestamptz,p_enabled boolean,p_revision integer) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p academy_audition_projects; changed boolean;
begin
 select * into p from academy_audition_projects where id=p_id for update;
 if not found then return jsonb_build_object('error','not_found');end if;
 if p_revision is null or p.revision<>p_revision then return jsonb_build_object('error','stale');end if;
 if p.mail_lease is not null and p.mail_leased_at>now()-interval '5 minutes' then return jsonb_build_object('error','busy');end if;
 changed=p.mail_subject<>p_subject or p.mail_since<>p_since;
 update academy_audition_projects set mail_subject=p_subject,mail_since=p_since,mail_enabled=p_enabled,revision=revision+1,
 mail_page=case when changed then null else mail_page end,mail_until=case when changed then null else mail_until end,mail_checkpoint=case when changed then null else mail_checkpoint end,
 mail_lease=null,mail_leased_at=null where id=p_id;
 return jsonb_build_object('saved',true);
end $$;
revoke all on function save_audition_mail_settings(uuid,text,timestamptz,boolean,integer) from public,anon,authenticated;
grant execute on function save_audition_mail_settings(uuid,text,timestamptz,boolean,integer) to service_role;
commit;
