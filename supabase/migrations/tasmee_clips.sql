-- تسجيلات جلسات التسميع للتطوير (6 ديسمبر 2026): صوت كل صفحة سُمِّعت، مع حكم النظام على كل كلمة فيها، يُحفظ في
-- المخزن الخاص «recitations» تحت مجلد صاحبه. للتدريب والاختبار والتطوير فقط، لا يُنشر. الآن للمشرف وحده (هو وافق
-- على حفظ تلاواته، ومنها قراءات بأخطاء متعمدة: «deliberate» يميزها فلا تُعدّ قراءة صحيحة في التدريب). يُفتح للقراء
-- لاحقًا بخيار «ساهم بتلاوتك» وموافقة صريحة (ولي الأمر في حسابات الأطفال).
create table public.tasmee_clips (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session text not null check (char_length(session) <= 40),              -- one tasmee session (its pages share it)
  surah int not null check (surah between 1 and 114),
  ayah int not null, ayah_to int not null,
  page int check (page between 1 and 604),
  seconds numeric(6,1) check (seconds between 0 and 600),
  raw_mic boolean not null default false,                                -- the phone's sound processing turned off
  deliberate boolean not null default false,                             -- read with mistakes made on purpose
  note text check (note is null or char_length(note) <= 300),
  words jsonb,                                                           -- [[ayah, word no. in the Mushaf, verdict], …]
  level numeric(5,2),                                                    -- the reader's level the service had at the end
  device text check (device is null or char_length(device) <= 200),
  version text check (version is null or char_length(version) <= 20),    -- the site's version (js/version.json)
  path text not null,
  created_at timestamptz not null default now()
);
create index tasmee_clips_account on public.tasmee_clips(account_id, created_at);
create index tasmee_clips_session on public.tasmee_clips(session);
alter table public.tasmee_clips enable row level security;
create policy "own or admin tasmee clips read" on public.tasmee_clips for select to authenticated
  using (account_id = (select auth.uid()) or public.is_admin());
create policy "admin tasmee clips write" on public.tasmee_clips for insert to authenticated
  with check (account_id = (select auth.uid()) and public.is_admin());
create policy "own tasmee clips mark" on public.tasmee_clips for update to authenticated
  using (account_id = (select auth.uid())) with check (account_id = (select auth.uid()));
create policy "own tasmee clips delete" on public.tasmee_clips for delete to authenticated
  using (account_id = (select auth.uid()));
-- (the audio: storage bucket «recitations», path <uid>/tasmee/<session>/<page>-<n>.wav — the bucket's policies already
-- keep each folder to its owner, readable by the admin)
