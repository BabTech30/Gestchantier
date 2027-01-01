-- ============================================================
-- 015 — Pilotage super-admin : visites, activité, contrôle des comptes
-- ============================================================
-- À exécuter après 014.

-- Dernière activité de chaque utilisateur (mise à jour à l'ouverture de l'appli)
alter table public.profiles add column if not exists last_seen_at timestamptz;

-- Compteur de visites : un total par jour, sans adresse IP ni identifiant.
--   visitor = ouverture du site sans être connecté
--   member  = ouverture par un utilisateur connecté
create table if not exists public.site_visits (
  day  date    not null,
  kind text    not null check (kind in ('visitor', 'member')),
  hits integer not null default 0,
  primary key (day, kind)
);
alter table public.site_visits enable row level security;   -- aucune policy : accès par fonctions uniquement
revoke all on public.site_visits from anon, authenticated;

-- Appelée par l'appli à chaque ouverture. p_count = false : ne met à jour que la dernière activité.
create or replace function public.log_visit(p_count boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_count and not public.is_super_admin() then   -- les visites du super-admin ne comptent pas
    insert into public.site_visits (day, kind, hits)
    values ((now() at time zone 'Europe/Paris')::date, case when auth.uid() is null then 'visitor' else 'member' end, 1)
    on conflict (day, kind) do update set hits = public.site_visits.hits + 1;
  end if;
  if auth.uid() is not null then
    update public.profiles set last_seen_at = now() where id = auth.uid();
  end if;
end $$;
revoke all on function public.log_visit(boolean) from public;
grant execute on function public.log_visit(boolean) to anon, authenticated;

-- Une entreprise suspendue ou rejetée ne donne plus accès à ses données.
create or replace function public.is_company_member(p_company_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p join public.companies c on c.id = p.company_id
    where p.id = auth.uid() and p.company_id = p_company_id and p.role is not null
      and p.status = 'active' and c.status = 'active'
  );
$$;
create or replace function public.is_company_manager(p_company_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p join public.companies c on c.id = p.company_id
    where p.id = auth.uid() and p.company_id = p_company_id and p.role in ('admin', 'chef')
      and p.status = 'active' and c.status = 'active'
  );
$$;

-- Vue d'ensemble pour le tableau de bord du super-admin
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
        select u.id, u.email, p.first_name, p.last_name, p.role, p.status, p.company_id, c.name as company_name,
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
               (select p.email from public.profiles p where p.company_id = c.id and p.role = 'admin' order by p.created_at limit 1) as owner_email
        from public.companies c) x)
  ) into result;
  return result;
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- Suspendre / réactiver une entreprise
create or replace function public.admin_set_company_status(p_company_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'Statut non autorisé'; end if;
  update public.companies set status = p_status where id = p_company_id and status in ('active', 'suspended');
  if not found then raise exception 'Entreprise introuvable, ou pas encore validée'; end if;
end $$;
revoke all on function public.admin_set_company_status(uuid, text) from public, anon;
grant execute on function public.admin_set_company_status(uuid, text) to authenticated;

-- Suspendre / réactiver un compte utilisateur
create or replace function public.admin_set_user_status(p_user_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'Statut non autorisé'; end if;
  if p_user_id = auth.uid() then raise exception 'Tu ne peux pas suspendre ton propre compte'; end if;
  update public.profiles set status = p_status
  where id = p_user_id and role is distinct from 'super_admin' and status in ('active', 'suspended');
  if not found then raise exception 'Compte introuvable, ou pas encore actif'; end if;
end $$;
revoke all on function public.admin_set_user_status(uuid, text) from public, anon;
grant execute on function public.admin_set_user_status(uuid, text) to authenticated;
