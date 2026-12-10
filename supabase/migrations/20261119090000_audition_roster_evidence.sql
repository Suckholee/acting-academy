begin;
alter table public.academy_audition_guests add column if not exists roster_evidence jsonb not null default '[]'::jsonb check(jsonb_typeof(roster_evidence)='array');
create or replace function public.import_audition_guest(p_data jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p academy_audition_projects;g academy_audition_guests;aid uuid;k uuid;src text;
begin
 k:=(p_data->>'project_id')::uuid;
 select * into p from academy_audition_projects where id=k for update;
 if not found then return jsonb_build_object('error','not_found');end if;
 if p.intake_hold_phones ? (p_data->>'phone') then return jsonb_build_object('error','contact_conflict');end if;
 if coalesce(p_data->>'name','')='' or p_data->>'phone' !~ '^01[016789][0-9]{7,8}$' then return jsonb_build_object('error','invalid');end if;
 if p_data ? 'roster_evidence' and (jsonb_typeof(p_data->'roster_evidence')<>'array' or jsonb_array_length(p_data->'roster_evidence')>30 or octet_length((p_data->'roster_evidence')::text)>30000) then return jsonb_build_object('error','invalid');end if;
 aid:=(p_data->>'application_id')::uuid;
 if aid is not null and not exists(select 1 from academy_casting_applications where id=aid and call_id=p.call_id and expires_at>now()) then return jsonb_build_object('error','not_found');end if;
 select * into g from academy_audition_guests where project_id=k and phone=p_data->>'phone';
 if found then
  if lower(regexp_replace(g.name,'\s','','g'))<>lower(regexp_replace(p_data->>'name','\s','','g')) then return jsonb_build_object('error','contact_conflict');end if;
  update academy_audition_guests set sources=(select coalesce(jsonb_agg(v),'[]'::jsonb) from (select distinct value v from jsonb_array_elements(g.sources||coalesce(p_data->'sources','[]'::jsonb))) refs),application_id=coalesce(application_id,aid),roster_evidence=(select coalesce(jsonb_agg(v),'[]'::jsonb) from (select distinct value v from jsonb_array_elements(g.roster_evidence||coalesce(p_data->'roster_evidence','[]'::jsonb))) evidence) where id=g.id;
  return jsonb_build_object('status','merged','id',g.id);
 end if;
 if coalesce(p_data->>'email','')<>'' and exists(select 1 from academy_audition_guests where project_id=k and lower(email)=lower(p_data->>'email')) then return jsonb_build_object('error','contact_conflict');end if;
 src:=case when aid is not null then 'casting' when p_data->>'source'='email' then 'email' else 'manual' end;
 insert into academy_audition_guests(id,project_id,application_id,name,phone,email,source,token_version,token_hash,sources,roster_evidence)
 values((p_data->>'id')::uuid,k,aid,p_data->>'name',p_data->>'phone',coalesce(p_data->>'email',''),src,p_data->>'token_version',p_data->>'token_hash',coalesce(p_data->'sources','[]'::jsonb),coalesce(p_data->'roster_evidence','[]'::jsonb)) returning * into g;
 return jsonb_build_object('status','created','id',g.id);
exception when unique_violation then return jsonb_build_object('error','contact_conflict');
end $$;
revoke all on function import_audition_guest(jsonb) from public,anon,authenticated;
grant execute on function import_audition_guest(jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
