begin;
create table if not exists public.academy_audition_message_confirmations (
 guest_id uuid not null references public.academy_audition_guests(id) on delete cascade,
 stage text not null check(stage in ('confirmed','reminder','thanks')),
 context_hash text not null check(context_hash ~ '^[a-f0-9]{64}$'),
 confirmed_at timestamptz not null default now(),
 primary key(guest_id,stage)
);
alter table public.academy_audition_message_confirmations enable row level security;
revoke all on public.academy_audition_message_confirmations from public,anon,authenticated;
grant select,insert,update on public.academy_audition_message_confirmations to service_role;
commit;
