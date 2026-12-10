alter table public.academy_audition_guests
  add column if not exists imported_birth_value text
  check (imported_birth_value ~ '^[0-9]{4}(-[0-9]{2}-[0-9]{2})?$');
