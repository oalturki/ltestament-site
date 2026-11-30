-- The reciters' standard (maqayis): the admin's own numbers for the strictness levels (margin, pass share, evenness),
-- over the defaults in asr-space/maqayis_settings.json. One row, admin only.
create table public.mq_settings (
  id int primary key default 1 check (id = 1),
  levels jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.mq_settings enable row level security;
create policy "admin mq settings" on public.mq_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
