-- ============================================================
-- 020 — Récompenses d'équipe : le chantier qui monte, la série du journal, les trophées
-- ============================================================
-- À exécuter après 019.
-- Principe : aucun classement entre personnes. Tout est calculé ici, à partir du
-- travail réellement enregistré (tâches cochées, journal, photos, planning) :
-- l'appli ne peut pas s'attribuer un trophée toute seule.

-- ------------------------------------------------------------
-- 1. Trophées gagnés par une entreprise (acquis une fois pour toutes)
-- ------------------------------------------------------------
create table if not exists public.company_trophies (
  company_id uuid not null references public.companies(id) on delete cascade,
  code       text not null,
  earned_at  timestamptz not null default now(),
  primary key (company_id, code)
);
alter table public.company_trophies enable row level security;
revoke all on public.company_trophies from anon, authenticated;
grant select on public.company_trophies to authenticated;   -- écriture : uniquement par team_rewards()

drop policy if exists "company_trophies_select" on public.company_trophies;
create policy "company_trophies_select" on public.company_trophies for select to authenticated
  using (public.is_super_admin() or public.is_company_member(company_id));

-- ------------------------------------------------------------
-- 2. Série du journal : nombre de jours travaillés d'affilée avec au moins une note
-- ------------------------------------------------------------
-- Le week-end ne casse pas la série (mais compte s'il est rempli) ; la journée en
-- cours non plus tant qu'elle n'est pas finie.
create or replace function public.journal_streak(p_company_id uuid, p_today date)
returns int language plpgsql stable security definer set search_path = public as $$
declare
  v_days date[];
  v_day date := p_today;
  v_streak int := 0;
begin
  select coalesce(array_agg(distinct (created_at at time zone 'Europe/Paris')::date), '{}') into v_days
  from public.project_notes
  where company_id = p_company_id and created_at > (p_today - 400)::timestamp at time zone 'Europe/Paris';
  for i in 0..400 loop
    if v_day = any(v_days) then v_streak := v_streak + 1;
    elsif v_day = p_today or extract(isodow from v_day) >= 6 then null;
    else exit;
    end if;
    v_day := v_day - 1;
  end loop;
  return v_streak;
end $$;
revoke all on function public.journal_streak(uuid, date) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. Tableau des récompenses de mon équipe (et attribution des nouveaux trophées)
-- ------------------------------------------------------------
create or replace function public.team_rewards()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_co     uuid := public.get_my_company_id();
  v_today  date := (now() at time zone 'Europe/Paris')::date;
  v_monday date;
  v_streak int;
  v_photos int; v_days int; v_done int; v_late int; v_delivered int;
  v_tools int; v_tools_ko int; v_members int;
  v_week_planned boolean; v_full_project boolean;
  v_earned text[];
  v_fresh  text[];
begin
  if v_co is null or not public.is_company_member(v_co) then raise exception 'Accès refusé'; end if;
  v_monday := v_today - (extract(isodow from v_today)::int - 1);
  v_streak := public.journal_streak(v_co, v_today);

  select count(*) filter (where photo_path is not null), count(distinct (created_at at time zone 'Europe/Paris')::date)
    into v_photos, v_days from public.project_notes where company_id = v_co;
  select count(*) filter (where done), count(*) filter (where not done and due_date < v_today)
    into v_done, v_late from public.todos where company_id = v_co;
  select count(*) into v_delivered from public.projects where company_id = v_co and status in ('termine', 'archive');
  select count(*), count(*) filter (where status <> 'ok') into v_tools, v_tools_ko from public.tools where company_id = v_co;
  select count(*) into v_members from public.profiles where company_id = v_co and role is not null and status = 'active';
  -- une semaine dont les cinq jours ouvrés ont du monde au planning
  select exists (select 1 from public.assignments where company_id = v_co and extract(isodow from day) <= 5
                 group by date_trunc('week', day) having count(distinct day) = 5) into v_week_planned;
  -- un chantier d'au moins 6 tâches, toutes faites
  select exists (select 1 from public.todos where company_id = v_co and project_id is not null
                 group by project_id having count(*) >= 6 and bool_and(done)) into v_full_project;

  v_earned := array_remove(array[
    case when v_photos >= 1                  then 'premiere_photo'   end,
    case when v_streak >= 5                  then 'semaine_pleine'   end,
    case when v_done >= 5 and v_late = 0     then 'zero_retard'      end,
    case when v_delivered >= 1               then 'chantier_livre'   end,
    case when v_photos >= 50                 then 'cinquante_photos' end,
    case when v_days >= 20                   then 'un_mois'          end,
    case when v_delivered >= 10              then 'dix_chantiers'    end,
    case when v_tools >= 3 and v_tools_ko = 0 then 'outils_a_jour'   end,
    case when v_done >= 100                  then 'cent_taches'      end,
    case when v_week_planned                 then 'planning_rempli'  end,
    case when v_members >= 3                 then 'equipe_reunie'    end,
    case when v_full_project                 then 'chantier_complet' end
  ]::text[], null);

  with ins as (
    insert into public.company_trophies (company_id, code)
    select v_co, unnest(v_earned) on conflict do nothing returning code)
  select coalesce(array_agg(code), '{}') into v_fresh from ins;

  return json_build_object(
    'today', v_today,
    'streak', v_streak,
    'week', (select json_agg(json_build_object('day', d::date, 'filled', exists (
               select 1 from public.project_notes n where n.company_id = v_co
                 and (n.created_at at time zone 'Europe/Paris')::date = d::date)) order by d)
             from generate_series(v_monday, v_monday + 5, interval '1 day') d),
    'projects', (select coalesce(json_agg(x), '[]'::json) from (
               select p.id, p.name, p.status,
                      (select count(*) from public.todos t where t.project_id = p.id) as total,
                      (select count(*) from public.todos t where t.project_id = p.id and t.done) as done
               from public.projects p
               where p.company_id = v_co and p.status in ('planifie', 'en_cours', 'termine')
               order by (p.status = 'en_cours') desc, (p.status = 'planifie') desc, p.updated_at desc
               limit 30) x),
    'trophies', (select coalesce(json_agg(json_build_object('code', code, 'earned_at', earned_at) order by earned_at), '[]'::json)
                 from public.company_trophies where company_id = v_co),
    'fresh', to_json(v_fresh),
    'counts', json_build_object('photos', v_photos, 'journal_days', v_days, 'todos_done', v_done, 'todos_late', v_late,
                                'delivered', v_delivered, 'tools', v_tools, 'tools_ko', v_tools_ko, 'members', v_members)
  );
end $$;
revoke all on function public.team_rewards() from public, anon;
grant execute on function public.team_rewards() to authenticated;
