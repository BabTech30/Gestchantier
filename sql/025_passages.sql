-- ============================================================
-- Migration 025 : les passages
-- ============================================================
-- Un passage = une personne de l'équipe OU un intervenant, sur UN chantier,
-- avec ses jours et ses tâches. Il est écrit une seule fois ; planning,
-- accueil, chantier, fiche intervenant, tâches et rappels le lisent tous.
--
--   passages      qui, où, où on en est
--   assignments   ses jours (la table du planning existait déjà)
--   todos         ses tâches (passage_id)
--
-- Une tâche d'un passage a toujours la personne et la date du passage :
-- c'est la base qui les tient à jour. Retards, rappels et trophées
-- suivent donc sans rien recalculer ailleurs.
--
-- On n'écrit jamais dans ces tables directement : une seule fonction,
-- write_passages, tout ou rien. À exécuter après 024.

-- ============================================================
-- 1. TABLES
-- ============================================================
create sequence public.passages_rev;
revoke all on sequence public.passages_rev from public, anon, authenticated;

create table public.passages (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  project_id    uuid not null references public.projects(id) on delete cascade,
  user_id       uuid references public.profiles(id) on delete cascade,               -- l'équipe...
  contractor_id uuid references public.contractors(id) on delete cascade,            -- ...ou un intervenant
  line_id       uuid references public.project_contractors(id) on delete cascade,    -- sa ligne rôle / prix / paiement sur ce chantier
  state         text not null default 'prevu' check (state in ('prevu', 'fini', 'verifie')),   -- intervenant : fini = à vérifier
  rev           bigint not null default nextval('public.passages_rev'),              -- change à chaque écriture : personne n'écrase personne
  reported_at   timestamptz,
  reported_by   uuid references auth.users(id) on delete set null,
  undo          jsonb,                                                               -- de quoi annuler la dernière réponse du patron
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (num_nonnulls(user_id, contractor_id) = 1),
  check ((contractor_id is null) = (line_id is null))
);
create index idx_passages_company     on public.passages (company_id);
create index idx_passages_project     on public.passages (project_id);
create index idx_passages_user        on public.passages (user_id) where user_id is not null;
create index idx_passages_contractor  on public.passages (contractor_id) where contractor_id is not null;
create index idx_passages_line        on public.passages (line_id) where line_id is not null;
create index idx_passages_reported_by on public.passages (reported_by) where reported_by is not null;
create index idx_passages_created_by  on public.passages (created_by);
comment on table public.passages is 'Qui vient sur quel chantier. Jours dans assignments, tâches dans todos. Aucun prix ici.';

alter table public.assignments
  alter column user_id drop not null,
  add column contractor_id uuid references public.contractors(id) on delete cascade,
  add column passage_id uuid references public.passages(id) on delete cascade,
  add column slot text not null default 'jour' check (slot in ('jour', 'matin', 'aprem'));

alter table public.todos
  add column passage_id uuid references public.passages(id) on delete set null,
  add column own_due date;                                                          -- l'échéance écrite à la main, rendue si la tâche quitte le passage
create index idx_todos_passage on public.todos (passage_id) where passage_id is not null;

-- La mémoire des envois (2 jours) : le même envoi, rejoué après une coupure, rend la même réponse et ne change rien
create table public.passage_sends (
  key        uuid primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  answer     jsonb not null,
  lines      jsonb not null default '{}',                                            -- {passage d'un intervenant : sa ligne de prix AVANT}, pour qu'annuler le remette sur la même
  days       jsonb not null default '{}',                                            -- {passage d'un intervenant : son nombre de jours AVANT}, pour pouvoir annuler sans l'offre
  at         timestamptz not null default now()
);
create index idx_passage_sends_company on public.passage_sends (company_id, at);
alter table public.passage_sends enable row level security;
revoke all on public.passage_sends from public, anon, authenticated;

-- ============================================================
-- 2. REPRISE DE L'EXISTANT
-- ============================================================
-- Le planning : une suite de jours sur le même chantier (trou de 4 jours au plus) = un passage
create temporary table old_days as
  select id, company_id, project_id, user_id, created_by, created_at,
         sum(brk) over (partition by user_id, project_id order by day) as grp
  from (select a.*, case when a.day - lag(a.day) over (partition by a.user_id, a.project_id order by a.day) <= 4 then 0 else 1 end as brk
        from public.assignments a) x;
create temporary table old_groups as
  select gen_random_uuid() as id, company_id, project_id, user_id, grp, min(created_at) as created_at, (array_agg(created_by))[1] as created_by
  from old_days group by company_id, project_id, user_id, grp;
insert into public.passages (id, company_id, project_id, user_id, created_by, created_at)
  select id, company_id, project_id, user_id, created_by, created_at from old_groups;
update public.assignments a set passage_id = g.id
  from old_days d join old_groups g on g.user_id = d.user_id and g.project_id = d.project_id and g.grp = d.grp where d.id = a.id;
drop table old_groups, old_days;

create or replace function public.check_assignment_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and not exists (select 1 from public.profiles where id = new.user_id and company_id = new.company_id) then
    raise exception 'Cette personne ne fait pas partie de l''entreprise';
  end if;
  return new;
end $$;

-- Les intervenants qui avaient des dates : leurs jours ouvrés (tous les jours si c'était un week-end). Dates passées : vérifié, pas de fausse alerte.
-- Commencé sans date de fin : il est peut-être encore là, l'appli demandera « C'est fini ? ».
-- Sans date, sur un chantier ouvert et encore « prévu » : date à fixer.
with l as (
  insert into public.passages (company_id, project_id, contractor_id, line_id, state, created_by, created_at)
  select l.company_id, l.project_id, l.contractor_id, l.id,
         case when l.status in ('termine', 'paye') or p.status in ('termine', 'archive') or coalesce(l.end_date, case when l.status = 'prevu' then l.start_date end) < current_date then 'verifie' else 'prevu' end, l.created_by, l.created_at
  from public.project_contractors l join public.projects p on p.id = l.project_id
  where l.start_date is not null or l.end_date is not null or (l.status = 'prevu' and p.status in ('planifie', 'en_cours'))
  returning id, company_id, project_id, contractor_id, line_id)
insert into public.assignments (company_id, project_id, contractor_id, passage_id, day)
select l.company_id, l.project_id, l.contractor_id, l.id, d::date
from l join public.project_contractors c on c.id = l.line_id
cross join lateral (select coalesce(c.start_date, c.end_date) as a, least(coalesce(c.end_date, c.start_date), coalesce(c.start_date, c.end_date) + 2000) as b) r
cross join lateral generate_series(r.a, r.b, interval '1 day') d
where extract(isodow from d) <= 5
   or not exists (select 1 from generate_series(r.a, r.b, interval '1 day') w where extract(isodow from w) <= 5);
-- Une ancienne version de l'appli encore ouverte sur un téléphone écrit ici : on refuse, plutôt que d'enregistrer des dates que personne ne lit
create or replace function public.line_dates_moved()
returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'Recharge la page : les jours se règlent maintenant dans le planning.';
end $$;
create trigger project_contractors_old_dates before update of start_date, end_date on public.project_contractors
  for each row when (new.start_date is distinct from old.start_date or new.end_date is distinct from old.end_date) execute function public.line_dates_moved();
comment on column public.project_contractors.start_date is 'Remplacé par les passages (025). N''est plus lu.';
comment on column public.project_contractors.end_date   is 'Remplacé par les passages (025). N''est plus lu.';

-- ============================================================
-- 3. RÈGLES DES JOURS
-- ============================================================
alter table public.assignments
  alter column passage_id set not null,
  add constraint assignments_one_person check (num_nonnulls(user_id, contractor_id) = 1),
  drop constraint assignments_user_id_day_key;
-- Une personne de l'équipe n'est jamais à deux endroits : ni deux fois le matin, ni deux fois l'après-midi.
-- Un intervenant peut l'être (une société a plusieurs équipes) : l'appli prévient, sans bloquer.
create unique index assignments_user_morning   on public.assignments (user_id, day) where user_id is not null and slot <> 'aprem';
create unique index assignments_user_afternoon on public.assignments (user_id, day) where user_id is not null and slot <> 'matin';
create unique index assignments_passage_day    on public.assignments (passage_id, day);
create index idx_assignments_contractor on public.assignments (contractor_id, day) where contractor_id is not null;

drop policy if exists "assignments_insert" on public.assignments;
drop policy if exists "assignments_update" on public.assignments;
drop policy if exists "assignments_delete" on public.assignments;
revoke all on public.assignments from public, anon, authenticated;
grant select on public.assignments to authenticated;

alter table public.passages enable row level security;
revoke all on public.passages from public, anon, authenticated;
grant select on public.passages to authenticated;
-- le détail (ligne de prix, réponse à annuler) : patron et chefs. L'équipe lit le planning par la fonction planning().
create policy "passages_select" on public.passages for select to authenticated
  using (public.is_super_admin() or public.is_company_manager(company_id));

-- ============================================================
-- 4. LES TÂCHES SUIVENT LEUR PASSAGE
-- ============================================================
create or replace function public.passage_last_day(p_passage uuid)
returns date language sql stable set search_path = public as $$
  select max(day) from public.assignments where passage_id = p_passage;
$$;

create or replace function public.todo_follows_passage()
returns trigger language plpgsql security definer set search_path = public as $$
declare p public.passages;
begin
  if tg_op = 'UPDATE' and old.passage_id is not null and new.passage_id = old.passage_id
     and (new.project_id is distinct from old.project_id or new.assigned_to is distinct from old.assigned_to) then
    new.passage_id := null;                                                       -- changée de chantier ou confiée à quelqu'un d'autre : elle quitte le passage
  end if;
  if new.passage_id is null then
    -- elle quitte son passage : elle retrouve l'échéance écrite à la main s'il y en avait une, et n'est à personne. Déjà faite, on garde qui l'avait.
    if tg_op = 'UPDATE' and old.passage_id is not null then
      if new.assigned_to is not distinct from old.assigned_to and not new.done then new.assigned_to := null; end if;
      if new.due_date is not distinct from old.due_date then new.due_date := old.own_due; end if;
    end if;
    new.own_due := null;
    return new;
  end if;
  select * into p from public.passages where id = new.passage_id;
  if p.id is null or p.company_id <> new.company_id or p.project_id is distinct from new.project_id then
    raise exception 'Ce passage n''est pas sur ce chantier'; end if;
  if tg_op = 'UPDATE' and old.passage_id is not null then new.own_due := old.own_due; else new.own_due := new.due_date; end if;
  if tg_op = 'UPDATE' and old.passage_id = new.passage_id and not new.done and not old.done and new.due_date is distinct from old.due_date
     and new.due_date is distinct from least(old.own_due, public.passage_last_day(p.id)) then
    raise exception 'Cette tâche suit son passage : change ses jours dans le planning.'; end if;
  new.assigned_to := p.user_id;
  if not new.done then new.due_date := least(new.own_due, public.passage_last_day(p.id)); end if;      -- la plus proche des deux ; least ignore les vides
  return new;
end $$;
create trigger todos_follow_passage before insert or update on public.todos
  for each row execute function public.todo_follows_passage();

-- La même fonction qu'avant (024), à une ligne près : supprimer le compte de quelqu'un qui a coché une tâche ne bloque plus.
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
  if new.done and old.done then new.done_at := old.done_at; if new.done_by is not null then new.done_by := old.done_by; end if; end if;   -- cocher deux fois ne rajeunit pas la coche ; un compte supprimé s'efface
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

-- L'inverse : les tâches d'un intervenant cochées ou rouvertes ailleurs (chantier, À prévoir) font suivre son passage.
-- Cochées par le patron ou un chef, c'est vérifié ; par un compagnon, c'est à vérifier.
create or replace function public.passage_follows_todos()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_line uuid;
begin
  if not exists (select 1 from public.todos where passage_id = new.passage_id and not done) then
    update public.passages set state = case when public.is_company_manager(company_id) then 'verifie' else 'fini' end,
      reported_at = now(), reported_by = auth.uid(), undo = null
     where id = new.passage_id and contractor_id is not null and state = 'prevu';
  elsif not new.done then
    update public.passages set state = 'prevu', reported_at = null, reported_by = null, undo = null, rev = nextval('public.passages_rev')
     where id = new.passage_id and contractor_id is not null and state <> 'prevu' returning line_id into v_line;
    update public.project_contractors set status = 'en_cours' where id = v_line and status = 'termine';
  end if;
  return null;
end $$;
create trigger todos_passage_follows after update of done on public.todos
  for each row when (new.passage_id is not null and new.done is distinct from old.done) execute function public.passage_follows_todos();

-- ============================================================
-- 5. ÉCRIRE : une seule porte, tout ou rien
-- ============================================================
-- p_items : l'état VOULU de chaque passage touché par le geste.
--   { id, seen, gone: true }                                         le passage disparaît, ses tâches restent sur le chantier (free, drop, unstep possibles)
--   { id, seen, project_id, user_id | contractor_id, days: [{d, s}], le passage a exactement ces jours (aucun = date à fixer)
--     take: [tâches à lui donner], free: [{id, assigned_to}] (à lui retirer, avec leur personne d'avant),
--     add: [{id, title, step_id, step_name}], drop: [{id, at}] (à supprimer si personne n'y a touché depuis), unstep: [parties vides à retirer],
--     state (intervenant, tout est coché : son état d'avant, pour annuler) }
-- seen = le `rev` qu'on avait sous les yeux (vide pour un nouveau passage).
-- Rend { ok, at, items: [{id, rev, state}], steps: [parties créées], lines: [passages dont la ligne de prix vient d'être créée] }, ou { moved: [...] } si un collègue est passé avant,
-- ou { busy: [...] } si quelqu'un de l'équipe est déjà pris. Dans ces deux cas, rien n'est écrit.
-- p_key : le numéro du geste. Le même envoi rejoué (réseau coupé) ne change rien.
create or replace function public.write_passages(p_key uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x jsonb; t jsonb; p public.passages; v_co uuid := public.get_my_company_id(); v_pr public.projects;
  v_ids uuid[]; v_moved jsonb; v_busy jsonb; v_steps uuid[] := '{}'; v_lines uuid[] := '{}'; v_step uuid; v_name text; v_line uuid; v_days jsonb; v_out jsonb;
  v_pro boolean; v_max int; v_before jsonb; v_rows jsonb;
begin
  if v_co is null or not public.is_company_manager(v_co) then raise exception 'Réservé au patron et aux chefs.'; end if;
  if p_key is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Demande invalide'; end if;
  select array_agg((e ->> 'id')::uuid) into v_ids from jsonb_array_elements(p_items) e;
  if array_position(v_ids, null) is not null or (select count(distinct i) from unnest(v_ids) i) <> cardinality(v_ids) then raise exception 'Demande invalide'; end if;

  -- toujours dans cet ordre : le planning de l'entreprise, puis l'avancement de chaque chantier touché
  perform pg_advisory_xact_lock(hashtextextended('planning:' || v_co::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || y.project_id::text, 0)) from (
    select distinct k.project_id from (select (e ->> 'project_id')::uuid as project_id from jsonb_array_elements(p_items) e
      union select project_id from public.passages where id = any(v_ids) and company_id = v_co) k where k.project_id is not null order by 1) y;

  -- déjà reçu ?
  delete from public.passage_sends where company_id = v_co and at < now() - interval '2 days';
  select answer into v_out from public.passage_sends where key = p_key and company_id = v_co;
  if v_out is not null then return v_out || '{"again": true}'; end if;
  -- un collègue est passé avant ?
  select jsonb_agg(e -> 'id') into v_moved from jsonb_array_elements(p_items) e left join public.passages q on q.id = (e ->> 'id')::uuid
    where q.rev is distinct from (e ->> 'seen')::bigint or (q.id is not null and q.company_id <> v_co);
  -- une tâche demandée est dans le passage de quelqu'un d'autre : on ne la prend pas en silence
  if v_moved is null then
    select jsonb_agg(distinct o.passage_id) into v_moved from jsonb_array_elements(p_items) e cross join lateral jsonb_array_elements_text(coalesce(e -> 'take', '[]')) k
      join public.todos o on o.id = k::uuid and o.company_id = v_co where o.passage_id is not null and o.passage_id <> all (v_ids);
  end if;
  if v_moved is not null then return jsonb_build_object('moved', v_moved); end if;
  v_pro := public.company_can(v_co, 'contractors');
  select coalesce(jsonb_object_agg(q.id, (select count(*) from public.assignments a where a.passage_id = q.id)), '{}'), coalesce(jsonb_object_agg(q.id, q.line_id), '{}') into v_before, v_rows
    from public.passages q where q.id = any(v_ids) and q.company_id = v_co and q.contractor_id is not null;

  -- on vide d'abord, on remplit ensuite : échanger deux personnes ou décaler une semaine ne se marche pas dessus
  begin
    for x in select * from jsonb_array_elements(p_items) loop
      select * into p from public.passages where id = (x ->> 'id')::uuid;
      -- ce qui s'en va : tâches rendues avec leurs valeurs d'avant, tâches et parties créées pour rien
      for t in select * from jsonb_array_elements(coalesce(x -> 'free', '[]')) loop
        update public.todos set passage_id = null where id = (t ->> 'id')::uuid and passage_id = p.id;
        if found and t ->> 'assigned_to' is not null then
          update public.todos set assigned_to = (select id from public.profiles where id = (t ->> 'assigned_to')::uuid and company_id = v_co) where id = (t ->> 'id')::uuid and not done; end if;
      end loop;
      delete from public.todos o using jsonb_array_elements(coalesce(x -> 'drop', '[]')) e
        where o.company_id = v_co and o.passage_id = p.id and not o.done and o.id = (e ->> 'id')::uuid and o.updated_at <= (e ->> 'at')::timestamptz;
      delete from public.project_steps s where s.project_id = p.project_id and not s.whole and s.percent = 0
        and s.id in (select e::uuid from jsonb_array_elements_text(coalesce(x -> 'unstep', '[]')) e) and not exists (select 1 from public.todos o where o.step_id = s.id);
      if coalesce((x ->> 'gone')::boolean, false) then
        delete from public.passages where id = p.id;
        if (x ->> 'unline')::boolean then                                         -- annuler : sa ligne sur le chantier repart aussi, si personne n'y a rien écrit
          delete from public.project_contractors l where l.id = p.line_id and l.price_ht is null and l.notes is null and l.status in ('prevu', 'en_cours')
            and not exists (select 1 from public.passages o where o.line_id = l.id);
        end if;
        continue;
      end if;
      v_days := coalesce(x -> 'days', '[]');
      if jsonb_typeof(v_days) <> 'array' or jsonb_array_length(v_days) > 2000
         or exists (select 1 from jsonb_array_elements(v_days) d where (d ->> 'd')::date is null or ((d ->> 'd')::date not between current_date - 800 and current_date + 1100
                    and not exists (select 1 from public.assignments a where a.passage_id = p.id and a.day = (d ->> 'd')::date))) then
        raise exception 'Vérifie les jours choisis.'; end if;
      -- sans l'offre, un intervenant peut être décalé, raccourci, retiré ; et annuler remet ce qu'il avait. Pas de jour en plus.
      if not v_pro and coalesce(p.contractor_id::text, x ->> 'contractor_id') is not null then
        select greatest((v_before ->> (x ->> 'id'))::int, max((days ->> (x ->> 'id'))::int)) into v_max from public.passage_sends where company_id = v_co and at > now() - interval '1 day';
        -- « il reviendra, je ne sais pas quand » : aucun jour en plus, seulement une date à fixer pour quelqu'un qui est déjà là
        if v_max is null and jsonb_array_length(v_days) = 0 and exists (select 1 from jsonb_array_elements(p_items) e join public.passages q on q.id = (e ->> 'id')::uuid
             where q.company_id = v_co and q.contractor_id = (x ->> 'contractor_id')::uuid and q.project_id = (x ->> 'project_id')::uuid) then v_max := 0; end if;
        if v_max is null or jsonb_array_length(v_days) > v_max then raise exception 'Les intervenants font partie des offres Pro et Équipe. Regarde « Mon offre ».'; end if;
      end if;
      if p.id is null then
        select * into v_pr from public.projects where id = (x ->> 'project_id')::uuid and company_id = v_co;
        if v_pr.id is null then raise exception 'Ce chantier n''existe plus.'; end if;
        v_line := null;
        if x ->> 'contractor_id' is not null then
          if not exists (select 1 from public.contractors where id = (x ->> 'contractor_id')::uuid and company_id = v_co) then raise exception 'Cet intervenant n''est plus dans ton carnet.'; end if;
          -- un passage qu'on remet (annuler) retrouve sa ligne de prix, même payée ; sinon la dernière encore ouverte
          select l.id into v_line from public.passage_sends z join public.project_contractors l on l.id = (z.lines ->> (x ->> 'id'))::uuid
            where z.company_id = v_co and l.contractor_id = (x ->> 'contractor_id')::uuid and l.project_id = v_pr.id order by z.at desc limit 1;
          if v_line is null then select id into v_line from public.project_contractors where contractor_id = (x ->> 'contractor_id')::uuid and project_id = v_pr.id and status <> 'paye' order by created_at desc limit 1; end if;
          if v_line is null then
            insert into public.project_contractors (company_id, project_id, contractor_id, role)
              select v_co, v_pr.id, c.id, c.trade from public.contractors c where c.id = (x ->> 'contractor_id')::uuid returning id into v_line;
            v_lines := v_lines || (x ->> 'id')::uuid;
          end if;
        elsif not exists (select 1 from public.profiles where id = (x ->> 'user_id')::uuid and company_id = v_co) then raise exception 'Cette personne ne fait plus partie de l''équipe.';
        end if;
        insert into public.passages (id, company_id, project_id, user_id, contractor_id, line_id)
          values ((x ->> 'id')::uuid, v_co, v_pr.id, case when v_line is null then (x ->> 'user_id')::uuid end, (x ->> 'contractor_id')::uuid, v_line);
      else
        delete from public.assignments a where a.passage_id = p.id
          and not exists (select 1 from jsonb_array_elements(v_days) d where (d ->> 'd')::date = a.day and coalesce(d ->> 's', 'jour') = a.slot);
      end if;
      update public.passages set rev = nextval('public.passages_rev'), undo = null where id = (x ->> 'id')::uuid;
    end loop;

    select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'day', a.day, 'slot', a.slot, 'passage_id', a.passage_id, 'project_id', a.project_id, 'for', q.id) order by a.day) into v_busy
      from jsonb_array_elements(p_items) e join public.passages q on q.id = (e ->> 'id')::uuid and q.user_id is not null
      cross join lateral jsonb_array_elements(coalesce(e -> 'days', '[]')) d
      join public.assignments a on a.user_id = q.user_id and a.day = (d ->> 'd')::date and a.passage_id <> q.id
        and (a.slot = 'jour' or coalesce(d ->> 's', 'jour') in ('jour', a.slot))
      where not coalesce((e ->> 'gone')::boolean, false);
    if v_busy is not null then raise exception using errcode = 'GC409'; end if;

    for x in select * from jsonb_array_elements(p_items) loop
      continue when coalesce((x ->> 'gone')::boolean, false);
      select * into p from public.passages where id = (x ->> 'id')::uuid;
      select * into v_pr from public.projects where id = p.project_id;
      if v_pr.status in ('termine', 'archive') and exists (select 1 from jsonb_array_elements(coalesce(x -> 'days', '[]')) d
           where (d ->> 'd')::date >= current_date and not exists (select 1 from public.assignments a where a.passage_id = p.id and a.day = (d ->> 'd')::date)) then
        raise exception 'Ce chantier est terminé.'; end if;
      insert into public.assignments (company_id, project_id, user_id, contractor_id, passage_id, day, slot)
        select v_co, p.project_id, p.user_id, p.contractor_id, p.id, (d ->> 'd')::date, coalesce(d ->> 's', 'jour')
        from jsonb_array_elements(coalesce(x -> 'days', '[]')) d
        where not exists (select 1 from public.assignments a where a.passage_id = p.id and a.day = (d ->> 'd')::date);

      -- les tâches
      update public.todos set passage_id = p.id where company_id = v_co and project_id = p.project_id
        and id in (select e::uuid from jsonb_array_elements_text(coalesce(x -> 'take', '[]')) e);
      if jsonb_array_length(coalesce(x -> 'add', '[]')) > 40 then raise exception '40 tâches au plus à la fois.'; end if;
      for t in select * from jsonb_array_elements(coalesce(x -> 'add', '[]')) loop
        -- chantier découpé en parties : la tâche va dans la sienne, créée au besoin (12 au plus), pour que la valider fasse monter le chantier
        v_step := null; v_name := left(btrim(coalesce(t ->> 'step_name', '')), 60);
        select id into v_step from public.project_steps where project_id = p.project_id and not whole and (id = (t ->> 'step_id')::uuid or lower(btrim(name)) = lower(v_name))
          order by (id = (t ->> 'step_id')::uuid) desc nulls last limit 1;
        if v_step is null and v_name <> '' and v_pr.status in ('planifie', 'en_cours')
           and (select count(*) between 1 and 11 from public.project_steps where project_id = p.project_id and not whole) then
          v_step := (public.add_steps(p.project_id, jsonb_build_array(jsonb_build_object('name', v_name, 'weight', 2))))[1]; v_steps := v_steps || v_step;
        end if;
        insert into public.todos (id, company_id, project_id, title, category, step_id, passage_id)
          values ((t ->> 'id')::uuid, v_co, p.project_id, left(btrim(t ->> 'title'), 200), 'Chantier', v_step, p.id);
      end loop;
      update public.todos set due_date = least(own_due, public.passage_last_day(p.id)) where passage_id = p.id and not done and due_date is distinct from least(own_due, public.passage_last_day(p.id));

      -- où en est l'intervenant : du travail en plus le remet « prévu » ; sinon l'état demandé, s'il y en a un
      if p.contractor_id is not null then
        if exists (select 1 from public.todos where passage_id = p.id and not done) then
          update public.passages set state = 'prevu', reported_at = null, reported_by = null where id = p.id and state <> 'prevu';
          update public.project_contractors set status = 'en_cours' where id = p.line_id and status = 'termine';
        elsif x ->> 'state' is not null then update public.passages set state = x ->> 'state' where id = p.id;
        end if;
      end if;
    end loop;
  exception when sqlstate 'GC409' then return jsonb_build_object('busy', v_busy);
  end;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'rev', rev, 'state', state)), '[]') into v_out from public.passages where id = any(v_ids);
  v_out := jsonb_build_object('ok', true, 'at', now(), 'items', v_out, 'steps', to_jsonb(v_steps), 'lines', to_jsonb(v_lines));
  insert into public.passage_sends (key, company_id, answer, days, lines) values (p_key, v_co, v_out, v_before, v_rows);
  return v_out;
end $$;

-- ============================================================
-- 6. LA RÉPONSE DU PATRON OU D'UN CHEF (intervenant seulement)
-- ============================================================
--   'ok'        : c'est fait. p_last = « il a tout fini ici » : sa ligne passe à payer, et sa partie à 100 s'il n'y reste rien.
--   'reprendre' : pas fini. p_open = les tâches à rouvrir (vide = toutes).
--   'annuler'   : remet tout comme avant la dernière réponse.
-- p_key, p_seen : comme write_passages. { moved } si ça a changé entre-temps ; ok = false si c'était déjà fait.
create or replace function public.review_passage(p_key uuid, p_id uuid, p_seen bigint, p_action text, p_open uuid[] default null, p_last boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.passages; l public.project_contractors; u jsonb; s record; v_ok boolean := true; v_co uuid := public.get_my_company_id();
begin
  if v_co is null or not public.is_company_manager(v_co) then raise exception 'Réservé au patron et aux chefs.'; end if;
  if p_key is null or p_action is null or p_action not in ('ok', 'reprendre', 'annuler') then raise exception 'Réponse inconnue'; end if;
  select * into v from public.passages where id = p_id and company_id = v_co and contractor_id is not null;
  if v.id is null then return '{"moved": true}'; end if;
  perform pg_advisory_xact_lock(hashtextextended('planning:' || v.company_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('avancement:' || v.project_id::text, 0));
  select * into v from public.passages where id = p_id for update;
  select answer into u from public.passage_sends where key = p_key and company_id = v_co;
  if u is not null then return u || '{"again": true}'; end if;
  if v.id is null or v.rev is distinct from p_seen then return '{"moved": true}'; end if;
  p_last := coalesce(p_last, false) and not exists (select 1 from public.passages o where o.line_id = v.line_id and o.id <> v.id and o.state <> 'verifie');      -- un autre passage reste à vérifier : pas encore à payer
  select * into l from public.project_contractors where id = v.line_id for update;
  u := jsonb_build_object('action', p_action, 'state', v.state, 'line', l.status, 'reported_at', v.reported_at, 'reported_by', v.reported_by, 'steps', '[]'::jsonb,
                          'total', (select percent from public.project_progress where project_id = v.project_id),
                          'floor', (select floor from public.project_progress where project_id = v.project_id));

  if p_action = 'ok' and (v.state <> 'verifie' or (p_last and l.status in ('prevu', 'en_cours'))) then
    if v.state = 'verifie' and v.undo ->> 'action' = 'ok' then u := v.undo;      -- « Oui, tout est fini » juste après « C'est bon » : un seul « Annuler »
    else u := u || jsonb_build_object('at', now(), 'tasks', (select coalesce(jsonb_agg(id), '[]') from public.todos where passage_id = v.id and not done)); end if;
    update public.passages set state = 'verifie' where id = v.id;
    update public.todos set done = true, done_at = now(), done_by = auth.uid() where passage_id = v.id and not done;
    if p_last then
      update public.project_contractors set status = 'termine' where id = l.id and status in ('prevu', 'en_cours');
      for s in select x.id, x.percent, x.set_at from public.project_steps x where x.percent < 100
                 and x.id in (select step_id from public.todos where passage_id = v.id)
                 and not exists (select 1 from public.todos t where t.step_id = x.id and not t.done) loop
        u := jsonb_set(u, '{steps}', (u -> 'steps') || jsonb_build_object('id', s.id, 'percent', s.percent, 'set_at', s.set_at, 'now', now()));
        update public.project_steps set percent = 100, set_at = now(), set_by = auth.uid() where id = s.id;
      end loop;
    else update public.project_contractors set status = 'en_cours' where id = l.id and status = 'prevu'; end if;
    update public.passages set undo = u where id = v.id;

  elsif p_action = 'reprendre' and exists (select 1 from public.todos where passage_id = v.id and done and (p_open is null or id = any(p_open))) then
    u := u || jsonb_build_object('tasks', (select jsonb_agg(id) from public.todos where passage_id = v.id and done and (p_open is null or id = any(p_open))));
    update public.todos set done = false, done_at = null, done_by = null where passage_id = v.id and done and (p_open is null or id = any(p_open));   -- le passage et sa ligne suivent
    update public.passages set undo = u where id = v.id;

  elsif p_action = 'annuler' and v.undo is not null then
    u := v.undo;
    if u ->> 'action' = 'ok' then
      update public.project_steps x set percent = (e ->> 'percent')::numeric, set_at = (e ->> 'set_at')::timestamptz
        from jsonb_array_elements(u -> 'steps') e where x.id = (e ->> 'id')::uuid and x.percent = 100 and x.set_at = (e ->> 'now')::timestamptz;
      update public.todos set done = false, done_at = null, done_by = null
       where passage_id = v.id and done and done_at = (u ->> 'at')::timestamptz and u -> 'tasks' ? id::text;
    else
      update public.todos set done = true, done_at = now(), done_by = (u ->> 'reported_by')::uuid where passage_id = v.id and not done and u -> 'tasks' ? id::text;
    end if;
    update public.project_contractors set status = u ->> 'line' where id = l.id and status <> 'paye' and l.status <> 'paye';
    update public.passages set state = u ->> 'state', reported_by = (u ->> 'reported_by')::uuid, reported_at = (u ->> 'reported_at')::timestamptz, undo = null where id = v.id;
    update public.project_progress set floor = greatest(floor, (u ->> 'floor')::int), kept_at = percent       -- les étages gardés reviennent aussi
     where project_id = v.project_id and abs(percent - (u ->> 'total')::numeric) < 0.01 and floor < (u ->> 'floor')::int;
  else v_ok := false; end if;

  if v_ok then update public.passages set rev = nextval('public.passages_rev') where id = v.id; end if;
  select jsonb_build_object('ok', v_ok, 'rev', n.rev, 'state', n.state, 'line', (select status from public.project_contractors where id = l.id),
            'others', (select count(*) from public.passages o where o.line_id = l.id and o.state <> 'verifie')) into u from public.passages n where n.id = v.id;
  insert into public.passage_sends (key, company_id, answer) values (p_key, v_co, u);
  return u;
end $$;

-- ============================================================
-- 7. LIRE LE PLANNING : toute l'équipe. Nom et métier de l'intervenant, jamais son rôle écrit à côté du prix, ni le prix.
-- ============================================================
-- Les passages de la période, avec TOUS leurs jours ; plus, sur les chantiers ouverts, ceux sans date et ceux d'intervenants pas encore validés.
-- p_project / p_who : tous les passages d'un chantier, ou d'une personne.
create or replace function public.planning(p_from date, p_to date, p_project uuid default null, p_who uuid default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_co uuid := public.get_my_company_id();
begin
  if v_co is null or not public.is_company_member(v_co) then raise exception 'Accès refusé'; end if;
  return (select coalesce(json_agg(x order by x.created_at, x.id), '[]') from (
    select p.id, p.rev, p.project_id, p.user_id, p.contractor_id, p.state, p.created_at, p.created_by, c.name, c.trade, case when public.is_company_manager(v_co) then p.line_id end as line_id,
           coalesce((select json_agg(json_build_object('d', a.day, 's', a.slot, 'at', a.created_at, 'by', a.created_by) order by a.day) from public.assignments a where a.passage_id = p.id), '[]') as days
    from public.passages p join public.projects pr on pr.id = p.project_id left join public.contractors c on c.id = p.contractor_id
    left join lateral (select max(day) as b from public.assignments where passage_id = p.id) k on true
    where p.company_id = v_co
      and (case when p_project is not null then p.project_id = p_project when p_who is not null then p_who in (p.user_id, p.contractor_id)
           else exists (select 1 from public.assignments a where a.passage_id = p.id and a.day between p_from and p_to)
             or (pr.status not in ('termine', 'archive') and case
                   when k.b is null then case when p.contractor_id is not null then p.state <> 'verifie' else exists (select 1 from public.todos o where o.passage_id = p.id and not o.done) end
                   else p.contractor_id is not null and (p.state = 'fini' or (p.state = 'prevu' and k.b < p_to)) end) end)
    limit 2000) x);
end $$;

-- ============================================================
-- 8. LE POULS : l'appli ouverte sait qu'un collègue a changé quelque chose
-- ============================================================
create table public.company_pulse (
  company_id uuid primary key references public.companies(id) on delete cascade,
  n bigint not null default 1
);
alter table public.company_pulse enable row level security;
revoke all on public.company_pulse from public, anon, authenticated;
grant select on public.company_pulse to authenticated;
create policy "company_pulse_select" on public.company_pulse for select to authenticated using (public.is_company_member(company_id));

-- Compté une fois par enregistrement, tout à la fin : personne n'attend personne
create or replace function public.pulse()
returns trigger language plpgsql security definer set search_path = public as $$
declare v uuid := coalesce(case when tg_op <> 'DELETE' then new.company_id end, case when tg_op <> 'INSERT' then old.company_id end);
        v_mark text := v::text || ':' || pg_current_xact_id()::text;
begin
  if v is null or current_setting('gc.pulse', true) = v_mark then return null; end if;
  perform set_config('gc.pulse', v_mark, true);
  insert into public.company_pulse (company_id) select id from public.companies where id = v
    on conflict (company_id) do update set n = company_pulse.n + 1;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['todos', 'projects', 'passages', 'project_steps', 'contractors', 'project_contractors', 'materials', 'announcements'] loop
    execute format('create constraint trigger %I after insert or update or delete on public.%I deferrable initially deferred for each row execute function public.pulse()', t || '_pulse', t);
  end loop;
end $$;
insert into public.company_pulse (company_id) select id from public.companies on conflict do nothing;

-- ============================================================
-- 9. RAPPELS : la même fonction qu'avant (021), qui sait dire deux chantiers et les tâches du passage du jour
-- ============================================================
create or replace function public.reminder_compose(p_user uuid, p_kind text, p_today date)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_me record; v_proj record; v_mat record;
  v_n int; v_late int; v_cnt int; v_streak int; v_deliv int; v_planned int;
  v_name text; v_body text; v_title text; v_url text;
  v_monday date := p_today - (extract(isodow from p_today)::int - 1);
begin
  select p.first_name, p.role, p.company_id into v_me from public.profiles p where p.id = p_user;
  if v_me.company_id is null then return null; end if;

  if p_kind = 'morning' then
    -- un chantier, ou deux dans la journée
    select case when count(*) = 1 then min(left(pr.name, 60)) || coalesce(case min(a.slot) when 'matin' then ' (matin)' when 'aprem' then ' (après-midi)' end, '')
                else string_agg(left(pr.name, 40) || case a.slot when 'matin' then ' le matin' when 'aprem' then ' l''après-midi' else '' end, ', ' order by a.slot desc) end as name,
           case when count(*) = 1 then min(nullif(concat_ws(', ', nullif(btrim(pr.address), ''), nullif(btrim(concat_ws(' ', pr.zip_code, pr.city)), '')), '')) end as address into v_proj
      from public.assignments a join public.projects pr on pr.id = a.project_id
      where a.user_id = p_user and a.day = p_today;
    select count(*), count(*) filter (where due_date < p_today) into v_n, v_late
      from public.todos
      where company_id = v_me.company_id and assigned_to = p_user and not done
        and (due_date is null or due_date <= p_today or passage_id in (select passage_id from public.assignments where user_id = p_user and day = p_today));   -- celles du passage du jour aussi
    if v_proj.name is null and v_n = 0 then return null; end if;
    v_title := 'Ta journée'; v_url := 'dashboard';
    v_body := case when v_n = 0 then '' when v_n = 1 then '1 tâche t''attend' else v_n || ' tâches t''attendent' end
           || case when v_n > 0 and v_late > 0 then ' (dont ' || v_late || ' en retard)' else '' end;
    if v_proj.name is not null then
      v_body := 'Aujourd''hui : ' || v_proj.name || coalesce(', ' || left(v_proj.address, 80), '') || '.'
             || case when v_n > 0 then ' ' || v_body || '.' else '' end;
    else
      v_body := v_body || ' aujourd''hui.';
    end if;

  elsif p_kind = 'evening' then
    v_title := 'Le journal du jour'; v_url := 'projects';
    -- mon chantier du jour, s'il n'a encore ni note ni photo aujourd'hui
    select pr.id, left(pr.name, 60) as name into v_proj
      from public.assignments a join public.projects pr on pr.id = a.project_id
      where a.user_id = p_user and a.day = p_today
        and not exists (select 1 from public.project_notes n where n.project_id = pr.id
                        and (n.created_at at time zone 'Europe/Paris')::date = p_today)
      order by a.slot desc limit 1;
    if v_proj.id is not null then
      v_streak := public.journal_streak(v_me.company_id, p_today);
      v_name := nullif(btrim(coalesce(v_me.first_name, '')), '');
      v_body := case when v_name is null then 'Une' else v_name || ', une' end || ' photo et deux lignes pour ' || v_proj.name
             || case when v_streak >= 2 then ', et la série continue : ' || v_streak || ' jours d''affilée.'
                     else ' : le journal du jour est encore vide.' end;
    elsif v_me.role in ('admin', 'chef') then
      -- sinon, pour un responsable : les chantiers occupés aujourd'hui dont le journal est vide
      select count(distinct pr.id), left(min(pr.name), 60) into v_cnt, v_name
        from public.assignments a join public.projects pr on pr.id = a.project_id
        where a.company_id = v_me.company_id and a.day = p_today
          and not exists (select 1 from public.project_notes n where n.project_id = pr.id
                          and (n.created_at at time zone 'Europe/Paris')::date = p_today);
      if v_cnt = 0 then return null; end if;
      v_body := 'Le journal du jour est encore vide pour '
             || case when v_cnt = 1 then v_name else v_cnt || ' chantiers, dont ' || v_name end || '.';
    else
      return null;
    end if;

  elsif p_kind = 'weekly' then
    if v_me.role not in ('admin', 'chef') then return null; end if;
    if not exists (select 1 from public.projects where company_id = v_me.company_id) then return null; end if;
    select count(*) filter (where done and (done_at at time zone 'Europe/Paris')::date >= v_monday),
           count(*) filter (where not done and due_date < p_today) into v_n, v_late
      from public.todos where company_id = v_me.company_id;
    select count(*) into v_deliv from public.materials
      where company_id = v_me.company_id and status = 'commande' and needed_by between v_monday + 7 and v_monday + 13;
    select count(*) into v_planned from public.assignments
      where company_id = v_me.company_id and user_id is not null and day between v_monday + 7 and v_monday + 11;
    v_title := 'Ta semaine en bref';
    v_url := case when v_planned = 0 then 'planning' else 'dashboard' end;
    v_body := case when v_n = 0 then 'Aucune tâche faite' when v_n = 1 then '1 tâche faite' else v_n || ' tâches faites' end
           || ' cette semaine, ' || case when v_late = 0 then 'aucune' else v_late::text end || ' en retard.'
           || case when v_deliv = 1 then ' 1 livraison attendue la semaine prochaine.'
                   when v_deliv > 1 then ' ' || v_deliv || ' livraisons attendues la semaine prochaine.' else '' end
           || case when v_planned = 0 then ' Le planning de la semaine prochaine n''est pas rempli.' else '' end;

  elsif p_kind = 'alert' then
    if v_me.role not in ('admin', 'chef') then return null; end if;
    -- matériel « à commander » : on relance à des jours espacés, pas tous les jours
    select count(*) over () as cnt, left(m.name, 60) as name, m.needed_by, left(pr.name, 50) as project,
           p_today - (m.created_at at time zone 'Europe/Paris')::date as age into v_mat
      from public.materials m left join public.projects pr on pr.id = m.project_id
      where m.company_id = v_me.company_id and m.status = 'a_commander'
        and ((p_today - (m.created_at at time zone 'Europe/Paris')::date) in (2, 5, 10)
          or (m.needed_by - p_today) in (3, 1, 0) or (p_today - m.needed_by) in (1, 3, 7))
      order by m.needed_by nulls last, m.created_at limit 1;
    if v_mat.cnt is null then return null; end if;
    v_url := 'materials';
    v_title := case when v_mat.needed_by < p_today then 'Matériel en retard' else 'Matériel à commander' end;
    v_name := v_mat.name || coalesce(' pour ' || v_mat.project, '');
    v_body := case
      when v_mat.cnt > 1 then v_mat.cnt || ' matériels à commander, dont ' || v_name || '.'
      when v_mat.needed_by < p_today then v_name || ' : il le fallait pour le ' || to_char(v_mat.needed_by, 'DD/MM') || ', pas encore commandé.'
      when v_mat.needed_by is not null then v_name || ' : à commander, il le faut pour le ' || to_char(v_mat.needed_by, 'DD/MM') || '.'
      else v_name || ' : à commander depuis ' || v_mat.age || ' jours.' end;

  else
    return null;
  end if;
  return json_build_object('title', v_title, 'body', v_body, 'url', v_url);
end $$;
revoke all on function public.reminder_compose(uuid, text, date) from public, anon, authenticated;

-- ============================================================
-- 10. DROITS
-- ============================================================
revoke all on function public.passage_last_day(uuid), public.todo_follows_passage(), public.passage_follows_todos(), public.line_dates_moved(), public.pulse() from public, anon, authenticated;
revoke all on function public.write_passages(uuid, jsonb), public.review_passage(uuid, uuid, bigint, text, uuid[], boolean), public.planning(date, date, uuid, uuid) from public, anon;
grant execute on function public.write_passages(uuid, jsonb), public.review_passage(uuid, uuid, bigint, text, uuid[], boolean), public.planning(date, date, uuid, uuid) to authenticated;
