begin;

create table public.academy_member_portfolios (
  user_id uuid primary key references public.academy_members(user_id) on delete cascade,
  document jsonb not null check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 100000),
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);

create table public.academy_member_portfolio_files (
  user_id uuid not null references public.academy_members(user_id) on delete cascade,
  slot smallint not null check (slot between 0 and 8),
  name text not null check (char_length(name) between 1 and 150),
  mime text not null,
  content bytea not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, slot),
  check (
    (slot > 0 and mime in ('image/jpeg', 'image/png', 'image/webp') and octet_length(content) between 1 and 614400)
    or (slot = 0 and mime in ('application/pdf', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
        and octet_length(content) between 1 and 2097152)
  )
);

alter table public.academy_member_portfolios enable row level security;
alter table public.academy_member_portfolio_files enable row level security;
revoke all on public.academy_member_portfolios, public.academy_member_portfolio_files from public, anon, authenticated;
grant select, insert, update, delete on public.academy_member_portfolios, public.academy_member_portfolio_files to service_role;

commit;
