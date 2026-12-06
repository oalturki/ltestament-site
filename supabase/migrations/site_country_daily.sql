-- Applied 2026-12-06. Visits by country: one count per session, the country only (as Cloudflare names it from the
-- visit: two letters), never the address or anything that points to the visitor. Written by js/site.js via rpc
-- track_country; read by the admin (is_admin()).
create table if not exists public.site_country_daily (
  day date not null default (now() at time zone 'utc')::date,
  country text not null,
  lang text not null,
  page text not null default '',
  n integer not null default 0,
  primary key (day, country, lang, page)
);
alter table public.site_country_daily enable row level security;
drop policy if exists "admin reads" on public.site_country_daily;
create policy "admin reads" on public.site_country_daily for select using (public.is_admin());

create or replace function public.track_country(p_country text, p_lang text, p_page text default '')
returns void language plpgsql security definer set search_path = public as $$
declare c text := upper(coalesce(p_country, '')); pg text := coalesce(p_page, '');
begin
  if c !~ '^[A-Z][A-Z0-9]$' or p_lang not in ('ar','en','ur','fr','es','ru') or pg !~ '^[a-z0-9_-]{0,20}$' then return; end if;
  insert into public.site_country_daily as s (day, country, lang, page, n)
  values ((now() at time zone 'utc')::date, c, p_lang, pg, 1)
  on conflict (day, country, lang, page) do update set n = s.n + 1;
end; $$;
revoke all on function public.track_country(text, text, text) from public;
grant execute on function public.track_country(text, text, text) to anon, authenticated;
