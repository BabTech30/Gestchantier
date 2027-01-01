-- ============================================================
-- Migration 024 : avancement des chantiers
-- ============================================================
-- Un chantier peut être découpé en quelques « travaux » (cloisons,
-- peinture...). Chacun a un seul chiffre enregistré, de 0 à 100 :
--   - le curseur le règle à la main (patron et chefs) ;
--   - une tâche cochée le fait avancer toute seule, sans dépasser 90
--     (« c'est fini » se confirme à la main).
-- Le total du chantier est la moyenne selon la taille de chaque partie,
-- et il fait monter les étages.
--
-- Sans travaux, un curseur unique « Tout le chantier » (whole) suffit.
-- Tant que personne n'y touche, rien ne change : l'appli compte les
-- tâches comme avant. Aucun trophée ne dépend d'un curseur.
--
-- Le calcul est fait ICI et nulle part ailleurs : village, trophées et
-- page Chantiers lisent le même chiffre.

-- ============================================================
-- 1. TABLES
-- ============================================================
create table public.project_steps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,

  name text not null check (char_length(btrim(name)) between 1 and 60),
  whole boolean not null default false,                       -- « Tout le chantier »
  weight smallint not null default 2 check (weight in (1, 2, 4)),   -- petit, moyen, gros
  position smallint not null default 0,
  percent numeric(6, 3) not null default 0 check (percent between 0 and 100),
  set_at timestamptz,                                         -- dernier réglage à la main
  set_by uuid references auth.users(id) on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index project_steps_name  on public.project_steps (project_id, lower(btrim(name))) where not whole;
create unique index project_steps_whole on public.project_steps (project_id) where whole;
create index idx_project_steps_company on public.project_steps (company_id);
create index idx_project_steps_set_by  on public.project_steps (set_by);
comment on table public.project_steps is 'Travaux d''un chantier et leur avancement (0 à 100). Aucun prix ici : lisible par toute l''équipe.';

-- Le résultat, une ligne par chantier. `floor` est l'étage affiché : ajouter du travail ne le fait jamais redescendre.
create table public.project_progress (
  project_id uuid primary key references public.projects(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  percent numeric(6, 3) not null,
  floor smallint not null check (floor between 0 and 6),
  kept_at numeric(6, 3) not null,                             -- le total au moment où des étages ont été gardés
  updated_at timestamptz not null default now()
);
create index idx_project_progress_company on public.project_progress (company_id);
comment on table public.project_progress is 'Avancement calculé de chaque chantier. Écrit seulement par les fonctions de la base.';

alter table public.todos
  add column step_id uuid references public.project_steps(id) on delete set null,
  add column pushed_step uuid references public.project_steps(id) on delete set null,   -- ce que la coche a fait avancer...
  add column pushed numeric(6, 3) not null default 0;                                   -- ...et de combien
create index idx_todos_step_id     on public.todos (step_id) where step_id is not null;
create index idx_todos_pushed_step on public.todos (pushed_step) where pushed_step is not null;

create trigger project_steps_updated_at before update on public.project_steps
  for each row execute function public.handle_updated_at();

-- ============================================================
-- 2. CALCUL
-- ============================================================
-- L'étage selon les tâches seules (même règle que peakFloor dans public/etabli.js) : sert de point de départ
create or replace function public.tasks_floor(p_project uuid)
returns int language sql stable set search_path = public as $$
  with t as (
    select created_at as born, case when done then greatest(created_at, coalesce(done_at, created_at)) end as fin
    from public.todos where project_id = p_project),
  e as (select born as at from t union select fin from t where fin is not null),
  n as (select (select count(*) from t where born <= e.at) as total, (select count(*) from t where fin <= e.at) as done from e)
  select coalesce(max(floor(done * 6.0 / greatest(total, 6))), 0)::int from n;
$$;

-- p_lower : la valeur vient d'être baissée volontairement ; seuls les étages réellement perdus disparaissent
create or replace function public.refresh_progress(p_project uuid, p_lower boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_co uuid; v_new numeric; v_real int; v_floor int; v_at numeric(6, 3); v_old public.project_progress; v_parts boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || p_project::text, 0));   -- un calcul à la fois par chantier
  select company_id into v_co from public.projects where id = p_project;
  if v_co is null then return; end if;                                                    -- chantier en cours de suppression
  v_parts := exists (select 1 from public.project_steps where project_id = p_project and not whole);
  select sum(weight * percent) / sum(weight) into v_new
    from public.project_steps where project_id = p_project and whole = not v_parts;
  if v_new is null then delete from public.project_progress where project_id = p_project; return; end if;   -- retour aux tâches
  v_real := floor(v_new * 6 / 100 + 0.0005);
  select * into v_old from public.project_progress where project_id = p_project;
  if v_old.project_id is null then                 v_floor := greatest(v_real, public.tasks_floor(p_project)); v_at := v_new;
  elsif v_real >= v_old.floor then                 v_floor := v_real; v_at := v_new;
  elsif p_lower and v_new < v_old.kept_at then     -- vraie baisse : on perd les étages perdus. Monter puis revenir au même point ne coûte rien.
    v_floor := greatest(v_real, v_old.floor - (floor(v_old.kept_at * 6 / 100 + 0.0005)::int - v_real)); v_at := v_new;
  else                                             v_floor := v_old.floor; v_at := least(v_old.kept_at, v_new); end if;
  insert into public.project_progress (project_id, company_id, percent, floor, kept_at) values (p_project, v_co, v_new, v_floor, v_at)
  on conflict (project_id) do update set percent = excluded.percent, floor = excluded.floor, kept_at = excluded.kept_at, updated_at = now();
end $$;

create or replace function public.project_steps_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_progress(old.project_id);
    -- plus aucune partie (découpage annulé) : l'étage redevient celui du curseur unique
    update public.project_progress p set floor = floor(p.percent * 6 / 100 + 0.0005), kept_at = p.percent
      where p.project_id = old.project_id and not old.whole
        and not exists (select 1 from public.project_steps x where x.project_id = old.project_id and not x.whole);
    return null;
  end if;
  if tg_op = 'INSERT' or new.percent <> old.percent or new.weight <> old.weight then
    perform public.refresh_progress(new.project_id, tg_op = 'UPDATE' and new.percent < old.percent);
  end if;
  return null;
end $$;
create trigger project_steps_changed after insert or update or delete on public.project_steps
  for each row execute function public.project_steps_changed();

-- Une tâche cochée fait avancer sa partie de sa part de ce qui reste, sans dépasser 90. On compte sur 3 tâches au moins par
-- partie, 6 pour un chantier entier : cocher « commander la peinture » ne finit pas la peinture. Décochée, elle rend exactement
-- ce qu'elle avait donné, sauf si le curseur a été réglé à la main depuis : dans ce cas ce réglage la compte déjà, et la recocher
-- ne pousse pas une deuxième fois (marque : pushed_step gardé, pushed à 0).
create or replace function public.todo_moves_progress()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_step public.project_steps; v_left int; v_done int; v_project uuid;
begin
  -- une partie d'un autre chantier est ignorée ; ce que la coche a donné n'est jamais repris de l'appli
  if new.step_id is not null and not exists (select 1 from public.project_steps s
       where s.id = new.step_id and s.project_id = new.project_id and not s.whole) then new.step_id := null; end if;
  if tg_op = 'INSERT' then new.pushed := 0; new.pushed_step := null; return new; end if;
  new.pushed := old.pushed;
  if new.pushed_step is not null then new.pushed_step := old.pushed_step; end if;          -- vidé seulement si la partie disparaît
  if new.done and old.done then new.done_at := old.done_at; new.done_by := old.done_by; end if;   -- cocher deux fois ne rajeunit pas la coche
  if new.done = old.done then return new; end if;
  -- décochée après avoir quitté son chantier, une tâche rend quand même ce qu'elle avait donné là-bas
  v_project := new.project_id;
  if not new.done and old.pushed_step is not null then select coalesce(s.project_id, v_project) into v_project from public.project_steps s where s.id = old.pushed_step; end if;
  if v_project is null then new.pushed := 0; new.pushed_step := null; return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || v_project::text, 0));

  if new.done then
    select * into v_step from public.project_steps s where s.project_id = new.project_id
      and (s.id = new.step_id or (s.whole and new.step_id is null
           and not exists (select 1 from public.project_steps x where x.project_id = new.project_id and not x.whole)))
      for update;
    new.pushed := 0; new.pushed_step := null;
    if v_step.id is null then return new; end if;
    if old.pushed_step = v_step.id then new.pushed_step := v_step.id; return new; end if;   -- déjà comptée dans le réglage à la main
    if v_step.percent >= 90 then return new; end if;
    select count(*) filter (where not t.done), count(*) filter (where t.done) into v_left, v_done from public.todos t
      where t.project_id = new.project_id and t.id <> new.id and (v_step.whole or t.step_id = v_step.id);
    update public.project_steps set percent = percent + (90 - percent) / greatest(v_left + 1, case when v_step.whole then 6 else 3 end - v_done) where id = v_step.id
      returning percent - v_step.percent into new.pushed;
    new.pushed_step := v_step.id;
  else
    update public.project_steps s set percent = greatest(0, s.percent - old.pushed)
      where s.id = old.pushed_step and old.pushed > 0 and (s.set_at is null or old.done_at >= s.set_at);
    if found then new.pushed_step := null; end if;                                           -- sinon la marque reste
    new.pushed := 0;
  end if;
  return new;
end $$;
create trigger todos_move_progress before insert or update on public.todos
  for each row execute function public.todo_moves_progress();

-- Cocher (012) : le verrou du chantier d'abord, la tâche ensuite, comme partout ici. Sinon deux gestes peuvent s'attendre l'un l'autre.
create or replace function public.set_todo_done(p_todo_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_company_id uuid; v_project uuid;
begin
  select company_id, project_id into v_company_id, v_project from public.todos where id = p_todo_id;
  if v_company_id is null then raise exception 'Tache introuvable'; end if;
  if not (public.is_super_admin() or public.is_company_member(v_company_id)) then raise exception 'Non autorise'; end if;
  if v_project is not null then perform pg_advisory_xact_lock(hashtextextended('avancement:' || v_project::text, 0)); end if;
  update public.todos
    set done    = p_done,
        done_at = case when p_done then now() else null end,
        done_by = case when p_done then auth.uid() else null end
    where id = p_todo_id;
end $$;

-- ============================================================
-- 3. CE QUE L'APPLI PEUT DEMANDER (patron et chefs, chantier planifié ou en cours)
-- ============================================================
create or replace function public.progress_project(p_project uuid)
returns public.projects language plpgsql stable set search_path = public as $$
declare v public.projects;
begin
  select * into v from public.projects where id = p_project;
  if v.id is null or not public.is_company_manager(v.company_id) then raise exception 'Non autorisé'; end if;
  if v.status not in ('planifie', 'en_cours') then raise exception 'Ce chantier n''est pas en cours.'; end if;
  return v;
end $$;

-- La fin commune : rendre l'étage d'avant si c'est une annulation, puis donner le nouveau total
create or replace function public.progress_out(p_project uuid, p_keep int, p_more json)
returns json language plpgsql security definer set search_path = public as $$
declare v public.project_progress;
begin
  if p_keep is not null then
    update public.project_progress set floor = greatest(floor(percent * 6 / 100 + 0.0005), least(greatest(p_keep, 0), 6)), kept_at = percent where project_id = p_project; end if;
  select * into v from public.project_progress where project_id = p_project;
  return (p_more::jsonb || jsonb_build_object('total', v.percent, 'floor', v.floor))::json;
end $$;

-- Ajoute des travaux : [{"name": "Cloisons", "weight": 4, "percent": 50}]. Rend les numéros créés.
create or replace function public.add_steps(p_project uuid, p_steps jsonb)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare v public.projects; v_ids uuid[];
begin
  v := public.progress_project(p_project);
  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) not between 1 and 12 then raise exception 'Choisis entre 1 et 12 travaux.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || p_project::text, 0));
  with r as (
    insert into public.project_steps (company_id, project_id, name, weight, percent, position, set_at, set_by)
    select v.company_id, v.id, left(btrim(x.e ->> 'name'), 60),
           case when x.e ->> 'weight' in ('1', '2', '4') then (x.e ->> 'weight')::smallint else 2 end,
           case when x.e ->> 'percent' in ('50', '100') then (x.e ->> 'percent')::numeric else 0 end,
           coalesce((select max(position) from public.project_steps where project_id = v.id), 0) + x.n, now(), auth.uid()
    from jsonb_array_elements(p_steps) with ordinality x(e, n)
    returning id)
  select array_agg(id) into v_ids from r;
  if (select count(*) from public.project_steps where project_id = v.id and not whole) > 12 then raise exception '12 travaux au plus par chantier.'; end if;
  return v_ids;
end $$;

-- Règle un curseur. p_step vide = « Tout le chantier ». p_seen = la valeur qu'on avait sous les yeux : si elle a changé, rien
-- n'est écrasé. p_percent vide = on retire le curseur unique (annuler le tout premier réglage). 
-- Pour « Annuler » : p_keep = l'étage à rendre, p_at = la date du réglage d'avant (rendue dans `was_at`).
create or replace function public.set_progress(p_project uuid, p_step uuid, p_percent numeric, p_seen numeric, p_keep int default null, p_at timestamptz default null)
returns json language plpgsql security definer set search_path = public as $$
declare v public.projects; s public.project_steps; v_was timestamptz;
begin
  v := public.progress_project(p_project);
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || p_project::text, 0));
  select * into s from public.project_steps where project_id = v.id and (id = p_step or (p_step is null and whole)) for update;
  if s.id is null and p_step is not null then raise exception 'Cette partie n''existe plus.'; end if;
  if abs(coalesce(s.percent, -1) - coalesce(p_seen, -1)) > 0.01 then
    return json_build_object('moved', true); end if;
  v_was := s.set_at;
  if p_percent is null then
    if s.id is not null and not s.whole then raise exception 'Valeur manquante'; end if;
    delete from public.project_steps where id = s.id;
  elsif p_percent not between 0 and 100 then raise exception 'Valeur entre 0 et 100';
  elsif s.id is null then
    if exists (select 1 from public.project_steps where project_id = v.id) then raise exception 'Ce chantier est réglé partie par partie.'; end if;
    insert into public.project_steps (company_id, project_id, name, whole, percent, set_at, set_by)
      values (v.company_id, v.id, 'Tout le chantier', true, p_percent, now(), auth.uid()) returning * into s;
    -- le premier réglage à la main remplace le compte des tâches, y compris s'il est plus bas
    update public.project_progress set floor = floor(percent * 6 / 100 + 0.0005), kept_at = percent where project_id = v.id;
  else
    update public.project_steps set percent = p_percent, set_at = least(coalesce(p_at, now()), now()), set_by = auth.uid() where id = s.id;
    update public.todos set pushed_step = null where id in (                                  -- nouveau réglage : les tâches décochées comptent à nouveau
      select id from public.todos where pushed_step = s.id and not done for update skip locked);
  end if;
  return public.progress_out(v.id, p_keep, json_build_object('step', s.id, 'percent', p_percent, 'was_at', v_was));
end $$;

-- Change la taille d'une partie, sauf si un collègue l'a déjà changée
create or replace function public.set_step_weight(p_step uuid, p_weight int, p_seen int, p_keep int default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_project uuid; n int;
begin
  select project_id into v_project from public.project_steps where id = p_step and not whole;
  perform public.progress_project(v_project);
  if p_weight is null or p_weight not in (1, 2, 4) then raise exception 'Petit, moyen ou gros.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || v_project::text, 0));
  update public.project_steps set weight = p_weight where id = p_step and weight = p_seen;
  get diagnostics n = row_count;
  if n = 0 then return json_build_object('moved', true); end if;
  return public.progress_out(v_project, p_keep, json_build_object('step', p_step));
end $$;

-- Retire des parties ; leurs tâches restent, sans nature. Rend le nombre de parties retirées.
create or replace function public.drop_steps(p_project uuid, p_steps uuid[], p_keep int default null)
returns json language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.progress_project(p_project);
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || p_project::text, 0));
  delete from public.project_steps where project_id = p_project and id = any(p_steps) and not whole;
  get diagnostics n = row_count;
  return public.progress_out(p_project, p_keep, json_build_object('gone', n));
end $$;

-- ============================================================
-- 4. DROITS
-- ============================================================
alter table public.project_steps    enable row level security;
alter table public.project_progress enable row level security;
revoke all on public.project_steps, public.project_progress from public, anon, authenticated;
grant select on public.project_steps, public.project_progress to authenticated;
-- Rien ne s'écrit directement : tout passe par les fonctions ci-dessus, qui prennent leur tour chantier par chantier.

create policy "project_steps_select" on public.project_steps for select to authenticated
  using (public.is_super_admin() or public.is_company_member(company_id));
create policy "project_progress_select" on public.project_progress for select to authenticated
  using (public.is_super_admin() or public.is_company_member(company_id));

revoke all on function public.tasks_floor(uuid), public.refresh_progress(uuid, boolean), public.project_steps_changed(),
  public.todo_moves_progress(), public.progress_project(uuid), public.progress_out(uuid, int, json) from public, anon, authenticated;
revoke all on function public.add_steps(uuid, jsonb), public.set_progress(uuid, uuid, numeric, numeric, int, timestamptz),
  public.set_step_weight(uuid, int, int, int), public.drop_steps(uuid, uuid[], int), public.set_todo_done(uuid, boolean) from public, anon;
grant execute on function public.add_steps(uuid, jsonb), public.set_progress(uuid, uuid, numeric, numeric, int, timestamptz),
  public.set_step_weight(uuid, int, int, int), public.drop_steps(uuid, uuid[], int), public.set_todo_done(uuid, boolean) to authenticated;

-- ============================================================
-- 5. TROPHÉES ET ÉTAGES : la même fonction qu'avant (020), qui rend aussi l'avancement de chaque chantier
-- ============================================================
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
                      (select count(*) from public.todos t where t.project_id = p.id and t.done) as done,
                      g.percent, g.floor                       -- vides tant que personne n'a touché à un curseur
               from public.projects p left join public.project_progress g on g.project_id = p.id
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
