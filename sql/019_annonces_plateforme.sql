-- ============================================================
-- 019 — Espace super-admin : annonces aux entreprises, journal complet, contacts
-- ============================================================
-- À exécuter après 018.

-- ------------------------------------------------------------
-- 1. Annonces de la plateforme (du super-admin vers les entreprises)
-- ------------------------------------------------------------
-- company_id vide = toutes les entreprises. Ne pas confondre avec la table
-- « announcements », qui contient les messages internes de chaque entreprise.
create table if not exists public.platform_notices (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text not null default '',
  company_id uuid references public.companies(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  constraint platform_notices_title_len check (char_length(title) between 1 and 120),
  constraint platform_notices_body_len  check (char_length(body) <= 2000)
);
create index if not exists platform_notices_company_idx on public.platform_notices (company_id, expires_at);

alter table public.platform_notices enable row level security;
revoke all on public.platform_notices from anon, authenticated;
grant select on public.platform_notices to authenticated;   -- écriture : uniquement par les fonctions ci-dessous

-- Lecture : le super-admin voit tout ; un membre actif d'une entreprise active voit
-- les annonces en cours adressées à tout le monde ou à son entreprise.
drop policy if exists "platform_notices_select" on public.platform_notices;
create policy "platform_notices_select" on public.platform_notices for select to authenticated
  using (
    public.is_super_admin()
    or (expires_at > now() and public.is_company_member(coalesce(company_id, public.get_my_company_id())))
  );

create or replace function public.admin_send_notice(p_title text, p_body text, p_company_id uuid default null, p_days int default 30)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := btrim(coalesce(p_body, ''));
  v_target text := 'toutes les entreprises';
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if v_title = '' then raise exception 'Le titre est obligatoire'; end if;
  if char_length(v_title) > 120 then raise exception 'Titre trop long (120 caractères maximum)'; end if;
  if char_length(v_body) > 2000 then raise exception 'Message trop long (2000 caractères maximum)'; end if;
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'Durée non autorisée'; end if;
  if p_company_id is not null then
    select name into v_target from public.companies where id = p_company_id;
    if v_target is null then raise exception 'Entreprise introuvable'; end if;
  end if;
  insert into public.platform_notices (title, body, company_id, created_by, expires_at)
  values (v_title, v_body, p_company_id, auth.uid(), now() + make_interval(days => p_days))
  returning id into v_id;
  perform public.admin_log_add('Annonce envoyée', v_title || ' → ' || v_target);
  return v_id;
end $$;
revoke all on function public.admin_send_notice(text, text, uuid, int) from public, anon;
grant execute on function public.admin_send_notice(text, text, uuid, int) to authenticated;

create or replace function public.admin_delete_notice(p_notice_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_title text;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  delete from public.platform_notices where id = p_notice_id returning title into v_title;
  if v_title is null then raise exception 'Annonce introuvable'; end if;
  perform public.admin_log_add('Annonce retirée', v_title);
end $$;
revoke all on function public.admin_delete_notice(uuid) from public, anon;
grant execute on function public.admin_delete_notice(uuid) to authenticated;

-- ------------------------------------------------------------
-- 2. Journal : les 200 dernières actions (au lieu de 30)
-- ------------------------------------------------------------
create or replace function public.admin_recent_log()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  return (select coalesce(json_agg(x), '[]'::json) from (
    select l.at, l.action, l.target, p.email as actor_email
    from public.admin_log l left join public.profiles p on p.id = l.actor
    order by l.at desc limit 200) x);
end $$;
revoke all on function public.admin_recent_log() from public, anon;
grant execute on function public.admin_recent_log() to authenticated;

-- ------------------------------------------------------------
-- 3. Vue d'ensemble : ajoute le nom et le téléphone du patron, et le téléphone des utilisateurs
-- ------------------------------------------------------------
create or replace function public.admin_overview()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  result json;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  select json_build_object(
    'visits', (
      select coalesce(json_agg(json_build_object('day', d::date, 'visitor', coalesce(v.hits, 0), 'member', coalesce(m.hits, 0)) order by d), '[]'::json)
      from generate_series(today - 29, today, interval '1 day') d
      left join public.site_visits v on v.day = d::date and v.kind = 'visitor'
      left join public.site_visits m on m.day = d::date and m.kind = 'member'),
    'users', (
      select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
        select u.id, u.email, p.first_name, p.last_name, p.phone, p.role, p.status, p.company_id, c.name as company_name,
               u.created_at, u.last_sign_in_at, p.last_seen_at, (u.email_confirmed_at is not null) as confirmed
        from auth.users u
        left join public.profiles p on p.id = u.id
        left join public.companies c on c.id = p.company_id) x),
    'companies', (
      select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
        select c.id, c.name, c.trade, c.status, c.created_at,
               (select count(*) from public.profiles p where p.company_id = c.id) as members,
               (select count(*) from public.projects pr where pr.company_id = c.id) as projects,
               (select max(p.last_seen_at) from public.profiles p where p.company_id = c.id) as last_activity,
               o.email as owner_email, o.phone as owner_phone,
               nullif(btrim(coalesce(o.first_name, '') || ' ' || coalesce(o.last_name, '')), '') as owner_name
        from public.companies c
        left join lateral (
          select p.email, p.phone, p.first_name, p.last_name from public.profiles p
          where p.company_id = c.id and p.role = 'admin' order by p.created_at limit 1) o on true) x)
  ) into result;
  return result;
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
