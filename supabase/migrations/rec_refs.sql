-- Reference recitations for the reciters' standard (maqayis), admin only: a recitation by a careful reader from outside
-- (e.g. a child in a Quran contest) measured by the service; only the numbers are kept here, never the audio.
create table public.rec_refs (
  id bigint generated always as identity primary key,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  age_band text check (age_band in ('child', 'teen', 'adult')),
  sex text check (sex in ('m', 'f')),
  surah int not null check (surah between 1 and 114),
  ayah int not null, ayah_to int not null,
  engine text not null check (char_length(engine) <= 60),
  result jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.rec_refs enable row level security;
create policy "admin refs" on public.rec_refs for all to authenticated using (public.is_admin()) with check (public.is_admin());
