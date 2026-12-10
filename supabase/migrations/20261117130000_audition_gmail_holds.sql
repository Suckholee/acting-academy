begin;
create or replace function import_audition_mail(p_data jsonb,p_approve boolean default false) returns jsonb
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
 if p.intake_hold_phones ? (c->>'phone') then
  update academy_audition_mail set reason='기존 외부 명단 연락처 충돌 · 확인 보류' where id=m.id;return jsonb_build_object('status','review');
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
  if g.phone<>c->>'phone' then update academy_audition_mail set reason='같은 이메일에 다른 휴대전화 · 확인 필요' where id=m.id;return jsonb_build_object('status','review');end if;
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
 update academy_audition_guests set sources=(select coalesce(jsonb_agg(v),'[]'::jsonb) from (select distinct value v from jsonb_array_elements(sources||jsonb_build_array('https://mail.google.com/mail/u/?authuser=kactstar%40gmail.com#all/'||m.message_id))) refs) where id=g.id;
 update academy_audition_mail set status='imported',candidate=c,reason='',guest_id=g.id where id=m.id;
 return jsonb_build_object('status','imported','guest_id',g.id);
end $$;
revoke all on function import_audition_mail(jsonb,boolean) from public,anon,authenticated;
grant execute on function import_audition_mail(jsonb,boolean) to service_role;
commit;
