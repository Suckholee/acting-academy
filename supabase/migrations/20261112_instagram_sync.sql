-- Server-only connection and cache. No client can read the access token.
create table if not exists public.academy_instagram_sync (
  account text primary key check (account = 'kactstar'),
  user_id text not null,
  access_token text not null,
  refreshed_at timestamptz not null default now(),
  token_expires_at timestamptz,
  posts jsonb not null default '[]'::jsonb check (jsonb_typeof(posts) = 'array'),
  synced_at timestamptz,
  lease_until timestamptz,
  last_error text
);
alter table public.academy_instagram_sync enable row level security;
revoke all on public.academy_instagram_sync from public, anon, authenticated;
grant all on public.academy_instagram_sync to service_role;

create or replace function public.claim_instagram_sync(p_force boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
declare claimed integer;
begin
  update public.academy_instagram_sync set lease_until = now() + interval '90 seconds'
  where account = 'kactstar'
    and (lease_until is null or lease_until < now())
    and (p_force or synced_at is null or synced_at < now() - interval '5 minutes');
  get diagnostics claimed = row_count;
  return claimed = 1;
end;
$$;
revoke all on function public.claim_instagram_sync(boolean) from public, anon, authenticated;
grant execute on function public.claim_instagram_sync(boolean) to service_role;
