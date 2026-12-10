begin;

create table public.academy_casting_portfolios (
  application_id uuid primary key references public.academy_casting_applications(id) on delete cascade,
  document jsonb not null
);

create table public.academy_casting_portfolio_files (
  application_id uuid not null references public.academy_casting_portfolios(application_id) on delete cascade,
  slot smallint not null,
  name text not null,
  mime text not null,
  content bytea not null,
  primary key (application_id, slot)
);

alter table public.academy_casting_portfolios enable row level security;
alter table public.academy_casting_portfolio_files enable row level security;
revoke all on public.academy_casting_portfolios, public.academy_casting_portfolio_files from public, anon, authenticated;
grant select, insert on public.academy_casting_portfolios, public.academy_casting_portfolio_files to service_role;

create function public.snapshot_casting_portfolio() returns trigger
language plpgsql security invoker set search_path='' as $$
declare applicant uuid; copied boolean;
begin
  if new.profile->'memberPortfolio' is distinct from 'true'::jsonb then
    return new;
  end if;
  applicant := (new.profile->>'memberId')::uuid;
  if new.profile->>'submittedAs' is distinct from 'member'
     or new.answers->'consent' is distinct from 'true'::jsonb then
    raise exception 'portfolio_not_authorized';
  end if;

  with snapshot as (
    insert into public.academy_casting_portfolios(application_id, document)
    select new.id, p.document
    from public.academy_member_portfolios p
    join public.academy_members m on m.user_id=p.user_id
    where p.user_id=applicant and m.status='active' and m.consented_at is not null
    returning application_id
  ), files as (
    insert into public.academy_casting_portfolio_files(application_id, slot, name, mime, content)
    select snapshot.application_id, f.slot, f.name, f.mime, f.content
    from snapshot cross join public.academy_member_portfolio_files f
    where f.user_id=applicant
  )
  select exists(select 1 from snapshot) into copied;
  if not copied then
    raise exception 'portfolio_missing';
  end if;
  return new;
end;
$$;

revoke all on function public.snapshot_casting_portfolio() from public, anon, authenticated;
grant execute on function public.snapshot_casting_portfolio() to service_role;

create trigger snapshot_casting_portfolio
after insert on public.academy_casting_applications
for each row execute function public.snapshot_casting_portfolio();

commit;
