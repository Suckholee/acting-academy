begin;
-- A project spans multiple dates and can link to an existing audition call.
create table public.academy_audition_projects (
 id uuid primary key, call_id uuid unique references public.academy_casting_calls(id) on delete set null,
 title text not null check (char_length(title) between 1 and 120),
 location text not null default '' check (char_length(location)<=300),
 instructions text not null default '' check (char_length(instructions)<=4000),
 is_open boolean not null default false, revision integer not null default 0,
 created_at timestamptz not null default now()
);
create table public.academy_audition_slots (
 id uuid primary key, project_id uuid not null references public.academy_audition_projects(id),
 starts_at timestamptz not null, ends_at timestamptz not null,
 capacity integer not null check(capacity between 1 and 1000), enabled boolean not null default true,
 revision integer not null default 0, check(ends_at>starts_at),
 unique(project_id,starts_at), unique(project_id,id)
);
create table public.academy_audition_guests (
 id uuid primary key, project_id uuid not null references public.academy_audition_projects(id),
 inquiry_id uuid references public.academy_inquiries(id) on delete cascade,
 application_id uuid references public.academy_casting_applications(id) on delete set null,
 name text not null check(char_length(name) between 1 and 80),
 phone text not null default '' check(char_length(phone)<=30),
 email text not null default '' check(char_length(email)<=254),
 source text not null check(source in ('consultation','casting','email','manual')),
 token_version text not null, token_hash text not null check(token_hash ~ '^[a-f0-9]{64}$'),
 revoked boolean not null default false, slot_id uuid, booked_at timestamptz,
 revision integer not null default 0, created_at timestamptz not null default now(),
 check(phone<>'' or email<>''), unique(project_id,inquiry_id),
 foreign key(project_id,slot_id) references public.academy_audition_slots(project_id,id)
);
create unique index academy_audition_phone on public.academy_audition_guests(project_id,phone) where phone<>'';
create unique index academy_audition_email on public.academy_audition_guests(project_id,lower(email)) where email<>'';
create index academy_audition_guests_slot on public.academy_audition_guests(slot_id);

-- Every mutation locks the project first, serializing claims, capacity edits and revocation.
create function public.manage_audition_reservation(p_action text,p_data jsonb) returns jsonb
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
  update academy_audition_projects set title=p_data->>'title',location=p_data->>'location',instructions=p_data->>'instructions',is_open=(p_data->>'is_open')::boolean,revision=revision+1 where id=k returning * into p;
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

create function public.audition_reservation_view(p_id uuid,p_hash text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare g academy_audition_guests; p academy_audition_projects;
begin
 select * into g from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked;
 if not found then return jsonb_build_object('error','invalid_link'); end if;
 select * into p from academy_audition_projects where id=g.project_id;
 if exists(select 1 from academy_audition_slots where project_id=p.id) and not exists(select 1 from academy_audition_slots where project_id=p.id and ends_at>now()-interval '30 days') then return jsonb_build_object('error','expired'); end if;
 return jsonb_build_object('project',jsonb_build_object('title',p.title,'location',p.location,'instructions',p.instructions,'is_open',p.is_open),
  'guest',jsonb_build_object('name',left(g.name,1)||repeat('*',greatest(char_length(g.name)-1,1)),'slot_id',g.slot_id,'revision',g.revision),
  'slots',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'starts_at',s.starts_at,'ends_at',s.ends_at,'capacity',s.capacity,'enabled',s.enabled,'booked',(select count(*) from academy_audition_guests a where a.slot_id=s.id),'past',s.starts_at<=now()) order by s.starts_at) from academy_audition_slots s where s.project_id=p.id),'[]'::jsonb));
end $$;

create function public.book_audition_slot(p_id uuid,p_hash text,p_slot uuid,p_revision integer) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare g academy_audition_guests; p academy_audition_projects; s academy_audition_slots; k uuid;
begin
 select project_id into k from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked;
 if not found then return jsonb_build_object('error','invalid_link'); end if;
 select * into p from academy_audition_projects where id=k for update;
 select * into g from academy_audition_guests where id=p_id and token_hash=p_hash and not revoked;
 if not found then return jsonb_build_object('error','invalid_link'); end if;
 if g.slot_id is not distinct from p_slot then return audition_reservation_view(p_id,p_hash); end if;
 if g.revision<>p_revision then return jsonb_build_object('error','stale'); end if;
 if not p.is_open then return jsonb_build_object('error','closed'); end if;
 if g.slot_id is not null and exists(select 1 from academy_audition_slots where id=g.slot_id and starts_at<=now()) then return jsonb_build_object('error','past'); end if;
 if p_slot is not null then
  select * into s from academy_audition_slots where id=p_slot and project_id=k;
  if not found then return jsonb_build_object('error','invalid_slot'); end if;
  if not s.enabled or s.starts_at<=now() then return jsonb_build_object('error','closed'); end if;
  if (select count(*) from academy_audition_guests where slot_id=s.id)>=s.capacity then return jsonb_build_object('error','full'); end if;
 end if;
 update academy_audition_guests set slot_id=p_slot,booked_at=case when p_slot is null then null else now() end,revision=revision+1 where id=p_id;
 return audition_reservation_view(p_id,p_hash);
end $$;

alter table academy_audition_projects enable row level security;
alter table academy_audition_slots enable row level security;
alter table academy_audition_guests enable row level security;
revoke all on academy_audition_projects,academy_audition_slots,academy_audition_guests from public,anon,authenticated;
grant select on academy_audition_projects,academy_audition_slots,academy_audition_guests to service_role;
revoke all on function manage_audition_reservation(text,jsonb),audition_reservation_view(uuid,text),book_audition_slot(uuid,text,uuid,integer) from public,anon,authenticated;
grant execute on function manage_audition_reservation(text,jsonb),audition_reservation_view(uuid,text),book_audition_slot(uuid,text,uuid,integer) to service_role;
commit;
