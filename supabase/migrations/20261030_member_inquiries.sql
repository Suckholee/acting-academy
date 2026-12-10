begin;
create table public.academy_member_inquiries (
 id uuid primary key, user_id uuid not null references public.academy_members(user_id) on delete cascade,
 title text not null check(length(title) between 1 and 100),
 status text not null default 'awaiting_staff' check(status in ('awaiting_staff','answered','closed')),
 revision bigint not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.academy_inquiry_messages (
 id uuid primary key default gen_random_uuid(), thread_id uuid not null references public.academy_member_inquiries(id) on delete cascade,
 request_id uuid not null, role text not null check(role in ('member','ai','staff')), body text not null check(length(body) between 1 and 6000),
 created_at timestamptz not null default clock_timestamp(), unique(thread_id,request_id,role)
);
create index on public.academy_member_inquiries(user_id,updated_at desc);
create index on public.academy_inquiry_messages(thread_id,created_at,id);
alter table public.academy_member_inquiries enable row level security;
alter table public.academy_inquiry_messages enable row level security;
revoke all on public.academy_member_inquiries,public.academy_inquiry_messages from public,anon,authenticated;
grant select,insert,update,delete on public.academy_member_inquiries,public.academy_inquiry_messages to service_role;
create function public.create_member_inquiry(p_id uuid,p_user uuid,p_body text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item public.academy_member_inquiries; first_body text;
begin
 if not exists(select 1 from public.academy_members where user_id=p_user and status='active' and consented_at is not null) then raise exception 'inactive_member'; end if;
 if p_body is null or length(btrim(p_body)) not between 1 and 6000 then raise exception 'invalid_body'; end if;
 -- Serialize concurrent creates and enforce a per-member budget.
 perform 1 from public.academy_members where user_id=p_user for update;
 select * into item from public.academy_member_inquiries where id=p_id;
 if found then
  select body into first_body from public.academy_inquiry_messages where thread_id=p_id and role='member' order by created_at limit 1;
  if item.user_id<>p_user or first_body<>p_body then raise exception 'request_conflict'; end if;
  return jsonb_build_object('thread',to_jsonb(item),'created',false);
 end if;
 if (select count(*) from public.academy_member_inquiries where user_id=p_user and created_at>now()-interval '1 day')>=20 then raise exception 'daily_limit'; end if;
 insert into public.academy_member_inquiries(id,user_id,title) values(p_id,p_user,left(p_body,100)) returning * into item;
 insert into public.academy_inquiry_messages(thread_id,request_id,role,body) values(p_id,p_id,'member',p_body);
 return jsonb_build_object('thread',to_jsonb(item),'created',true);
end; $$;
create function public.append_member_inquiry(p_thread uuid,p_user uuid,p_request uuid,p_role text,p_body text,p_revision bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item public.academy_member_inquiries; message public.academy_inquiry_messages;
begin
 select * into item from public.academy_member_inquiries where id=p_thread for update;
 if not found or item.user_id<>p_user then raise exception 'not_found'; end if;
 if p_role is null or p_role not in ('member','ai','staff') or p_body is null or length(btrim(p_body)) not between 1 and 6000 then raise exception 'invalid_message'; end if;
 if not exists(select 1 from public.academy_members where user_id=p_user and status='active' and consented_at is not null) then raise exception 'inactive_member'; end if;
 select * into message from public.academy_inquiry_messages where thread_id=p_thread and request_id=p_request and role=p_role;
 if found then
  if message.body<>p_body then raise exception 'request_conflict'; end if;
  return jsonb_build_object('thread',to_jsonb(item),'message',to_jsonb(message),'created',false);
 end if;
 if item.revision<>p_revision then raise exception 'revision_conflict'; end if;
 if (select count(*) from public.academy_inquiry_messages where thread_id=p_thread)>=500 then raise exception 'message_limit'; end if;
 insert into public.academy_inquiry_messages(thread_id,request_id,role,body) values(p_thread,p_request,p_role,p_body) returning * into message;
 update public.academy_member_inquiries set revision=revision+1,updated_at=clock_timestamp(),status=case when p_role='staff' then 'answered' when p_role='member' then 'awaiting_staff' else status end where id=p_thread returning * into item;
 return jsonb_build_object('thread',to_jsonb(item),'message',to_jsonb(message),'created',true);
end; $$;
create function public.set_member_inquiry_status(p_id uuid,p_status text,p_revision bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item public.academy_member_inquiries;
begin
 if p_status is null or p_status not in ('awaiting_staff','closed') then raise exception 'invalid_status'; end if;
 update public.academy_member_inquiries set status=p_status,revision=revision+1,updated_at=clock_timestamp() where id=p_id and revision=p_revision returning * into item;
 if not found then raise exception 'revision_conflict'; end if;
 return to_jsonb(item);
end; $$;
revoke all on function public.create_member_inquiry(uuid,uuid,text),public.append_member_inquiry(uuid,uuid,uuid,text,text,bigint),public.set_member_inquiry_status(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.create_member_inquiry(uuid,uuid,text),public.append_member_inquiry(uuid,uuid,uuid,text,text,bigint),public.set_member_inquiry_status(uuid,text,bigint) to service_role;
commit;
