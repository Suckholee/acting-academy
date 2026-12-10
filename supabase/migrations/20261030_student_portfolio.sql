begin;
create table public.academy_portfolio (
 key text primary key check(key='main'), value jsonb not null default '{"profiles":[],"works":[]}', revision bigint not null default 0
);
insert into public.academy_portfolio(key) values('main');
create table public.academy_portfolio_history (
 revision bigint primary key, value jsonb not null, created_at timestamptz not null default clock_timestamp()
);
alter table public.academy_portfolio enable row level security;
alter table public.academy_portfolio_history enable row level security;
revoke all on public.academy_portfolio,public.academy_portfolio_history from public,anon,authenticated,service_role;
grant select,update on public.academy_portfolio to service_role;
grant select,insert on public.academy_portfolio_history to service_role;
create function public.save_student_portfolio(p_value jsonb,p_revision bigint)
returns bigint language plpgsql security invoker set search_path='' as $$
declare item public.academy_portfolio; next_revision bigint;
begin
 select * into item from public.academy_portfolio where key='main' for update;
 if not found or item.revision<>p_revision then return null; end if;
 insert into public.academy_portfolio_history(revision,value) values(item.revision,item.value) on conflict do nothing;
 next_revision:=item.revision+1;
 update public.academy_portfolio set value=p_value,revision=next_revision where key='main';
 insert into public.academy_portfolio_history(revision,value) values(next_revision,p_value);
 return next_revision;
end; $$;
revoke all on function public.save_student_portfolio(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.save_student_portfolio(jsonb,bigint) to service_role;
commit;
