begin;
alter table public.academy_inquiries
 add column if not exists birth_date date,
 add column if not exists consultation_completed boolean not null default false;
update public.academy_inquiries
 set consultation_completed=true
 where status='상담완료' and not consultation_completed;
notify pgrst, 'reload schema';
commit;
