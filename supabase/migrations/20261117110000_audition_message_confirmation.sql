begin;
-- A human acknowledgement from Google Messages, never a delivery receipt.
alter table public.academy_audition_guests
 add column invite_confirmed_hash text,
 add column invite_confirmed_at timestamptz,
 add check (invite_confirmed_hash is null or invite_confirmed_hash ~ '^[a-f0-9]{64}$');
commit;
