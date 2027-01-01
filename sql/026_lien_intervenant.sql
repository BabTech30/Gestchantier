-- ============================================================
-- Migration 026 : le lien de l'intervenant
-- ============================================================
-- Un intervenant (sous-traitant, indépendant...) reçoit UN lien privé. Il l'ouvre sans compte et voit
-- ses passages : chantier, adresse, jours, tâches. Jamais un prix, ni rien d'autre.
-- Il envoie ses photos (elles vont dans le journal du chantier) et touche « J'ai fini » :
-- le patron ou un chef vérifie, et c'est seulement là que le chantier avance.
--
-- La page n'a aucun accès à la base. Elle parle à la fonction serveur « intervention »
-- (supabase/functions/intervention), seule à pouvoir appeler les fonctions ext_*.
-- À exécuter après 025.

-- ============================================================
-- 1. LE LIEN
-- ============================================================
-- Un par intervenant, toujours le même tant qu'on ne le coupe pas : le renvoyer ne casse pas l'ancien message.
-- Dans le schéma privé : aucune lecture possible par l'appli, seulement par les fonctions ci-dessous.
create table private.contractor_links (
  contractor_id uuid primary key references public.contractors(id) on delete cascade,
  company_id    uuid not null references public.companies(id) on delete cascade,
  token         text not null unique check (token ~ '^[0-9a-f]{40}$'),
  phone         text check (phone ~ '^[+0-9 .()-]{6,25}$'),                          -- le numéro qu'il peut appeler, s'il y en a un
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  seen_at       timestamptz                                                          -- dernière ouverture
);
create index idx_contractor_links_company on private.contractor_links (company_id);
create index idx_contractor_links_author  on private.contractor_links (created_by);

-- Ce qui a été envoyé par un lien : pour les limites, et pour qu'un envoi rejoué ne compte qu'une fois
create table private.contractor_events (
  id            bigint generated always as identity primary key,
  company_id    uuid not null references public.companies(id) on delete cascade,
  contractor_id uuid not null references public.contractors(id) on delete cascade,
  passage_id    uuid not null references public.passages(id) on delete cascade,
  kind          text not null check (kind in ('photo', 'fini', 'annuler')),
  photo         uuid unique,                                                         -- numéro donné par le téléphone
  saved         boolean not null default false,                                      -- la photo est dans le journal
  note_id       uuid references public.project_notes(id) on delete set null,
  at            timestamptz not null default now()
);
create index idx_contractor_events_contractor on private.contractor_events (contractor_id, at);
create index idx_contractor_events_company    on private.contractor_events (company_id, at);
create index idx_contractor_events_passage    on private.contractor_events (passage_id);
create index idx_contractor_events_note       on private.contractor_events (note_id) where note_id is not null;

alter table private.contractor_links  enable row level security;
alter table private.contractor_events enable row level security;
revoke all on private.contractor_links, private.contractor_events from public, anon, authenticated, service_role;

-- Le patron ou un chef lit le lien (p_make faux), ou le crée s'il n'existe pas et règle le numéro à appeler.
create or replace function public.contractor_link(p_contractor uuid, p_make boolean default false, p_phone text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_co uuid; k private.contractor_links; v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  select company_id into v_co from public.contractors where id = p_contractor;
  if v_co is null or not public.is_company_manager(v_co) then raise exception 'Réservé au patron et aux chefs.'; end if;
  if coalesce(p_make, false) then
    if v_phone is not null and v_phone !~ '^[+0-9 .()-]{6,25}$' then raise exception 'Ce numéro de téléphone n''est pas valide.'; end if;
    if public.company_can(v_co, 'contractors') then
      insert into private.contractor_links (contractor_id, company_id, token, phone, created_by)
      values (p_contractor, v_co, left(encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'), 40), v_phone, auth.uid())
      on conflict (contractor_id) do update set phone = excluded.phone;
    else
      update private.contractor_links set phone = v_phone where contractor_id = p_contractor;
      if not found then raise exception 'Les intervenants font partie des offres Pro et Équipe. Regarde « Mon offre ».'; end if;
    end if;
  end if;
  select * into k from private.contractor_links where contractor_id = p_contractor;
  if k.contractor_id is null then return null; end if;
  return jsonb_build_object('token', k.token, 'phone', k.phone, 'at', k.created_at, 'seen', k.seen_at);
end $$;

-- Couper : l'ancien lien ne marche plus, tout de suite et pour toujours. En refaire un donne une autre adresse.
create or replace function public.cut_contractor_link(p_contractor uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.contractors where id = p_contractor and public.is_company_manager(company_id)) then
    raise exception 'Réservé au patron et aux chefs.'; end if;
  delete from private.contractor_links where contractor_id = p_contractor;
end $$;

-- ============================================================
-- 2. LE JOURNAL : ce qui vient d'un intervenant est signé à son nom
-- ============================================================
alter table public.project_notes add column author_label text check (char_length(author_label) <= 160);

-- Personne de l'équipe ne peut signer à la place d'un intervenant
create or replace function public.note_label_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.author_label := null; end if;
  return new;
end $$;
create trigger project_notes_label before insert or update on public.project_notes
  for each row when (new.author_label is not null) execute function public.note_label_guard();

-- ============================================================
-- 3. CE QUE LE LIEN PERMET
-- ============================================================
-- Il marche tant qu'on ne l'a pas coupé et que l'entreprise est active.
create or replace function public.ext_link(p_token text)
returns private.contractor_links language sql stable security definer set search_path = public as $$
  select k.* from private.contractor_links k join public.companies c on c.id = k.company_id and c.status = 'active' where k.token = p_token;
$$;

-- LA règle : le passage est à lui, sur un chantier ouvert, pas encore vérifié, et fini depuis 30 jours au plus (ou sans date).
create or replace function public.ext_passage(k private.contractor_links, p_passage uuid)
returns public.passages language sql stable security definer set search_path = public as $$
  select v.* from public.passages v join public.projects p on p.id = v.project_id
  where v.id = p_passage and v.contractor_id = k.contractor_id and v.company_id = k.company_id
    and v.state <> 'verifie' and p.status in ('planifie', 'en_cours')
    and coalesce(public.passage_last_day(v.id) >= (now() at time zone 'Europe/Paris')::date - 30, true);
$$;

-- Sa page. Les passages vérifiés depuis peu restent affichés, sans adresse ni tâches.
create or replace function public.ext_open(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k private.contractor_links; v_today date := (now() at time zone 'Europe/Paris')::date; v_list jsonb;
begin
  k := public.ext_link(p_token);
  if k.contractor_id is null then return '{"ok": false, "why": "lien"}'; end if;
  update private.contractor_links set seen_at = now() where contractor_id = k.contractor_id and (seen_at is null or seen_at < now() - interval '1 minute');
  select coalesce(jsonb_agg(
      jsonb_build_object('id', x.id, 'state', x.state, 'site', x.name, 'days', x.days)
      || case when not x.open then '{}' else jsonb_build_object(
        'address', x.address,
        'tasks',  (select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'done', t.done) order by t.created_at, t.title), '[]') from public.todos t where t.passage_id = x.id),
        'photos', (select count(*) from private.contractor_events e where e.passage_id = x.id and e.saved),
        'mine',   x.state = 'fini' and exists (select 1 from private.contractor_events e where e.passage_id = x.id and e.kind = 'fini' and e.at = x.reported_at)) end
      order by x.first nulls last, x.created_at, x.id), '[]') into v_list
  from (
    select v.id, v.state, v.reported_at, v.created_at, p.name, d.first, d.days, o.id is not null as open,
           nullif(concat_ws(', ', nullif(btrim(p.address), ''), nullif(btrim(concat_ws(' ', p.zip_code, p.city)), '')), '') as address
    from public.passages v join public.projects p on p.id = v.project_id
    cross join lateral (select min(day) as first, max(day) as last, coalesce(jsonb_agg(jsonb_build_object('d', day, 's', slot) order by day), '[]') as days from public.assignments where passage_id = v.id) d
    left join lateral public.ext_passage(k, v.id) o on true
    where v.contractor_id = k.contractor_id and v.company_id = k.company_id and p.status in ('planifie', 'en_cours')
      and (o.id is not null or (v.state = 'verifie' and d.last >= v_today - 30))
    order by d.first nulls last, v.created_at limit 60) x;
  return jsonb_build_object('ok', true, 'today', v_today, 'phone', k.phone, 'passages', v_list,
    'company', (select name from public.companies where id = k.company_id),
    'name',    (select coalesce(nullif(btrim(contact_name), ''), name) from public.contractors where id = k.contractor_id));
end $$;

-- Une photo, en deux temps : réserver sa place (limites comprises), puis l'écrire au journal une fois le fichier déposé.
-- Le numéro de la photo vient du téléphone : renvoyée après une coupure, elle n'est jamais en double.
create or replace function public.ext_photo_start(p_token text, p_passage uuid, p_photo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k private.contractor_links; v public.passages; e private.contractor_events; n public.project_notes; v_path text; v_day timestamptz := now() - interval '24 hours';
begin
  k := public.ext_link(p_token);
  if k.contractor_id is null then return '{"ok": false, "why": "lien"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || k.company_id::text, 0));      -- deux envois en même temps se comptent l'un l'autre
  select * into e from private.contractor_events where photo = p_photo;
  if e.saved and e.contractor_id = k.contractor_id and e.passage_id = p_passage then
    return jsonb_build_object('ok', true, 'saved', true, 'path', (select photo_path from public.project_notes where id = e.note_id)); end if;
  v := public.ext_passage(k, p_passage);
  if v.id is null or p_photo is null or (e.id is not null and (e.contractor_id <> k.contractor_id or e.passage_id <> v.id)) then return '{"ok": false, "why": "passage"}'; end if;
  v_path := v.company_id || '/' || v.project_id || '/' || p_photo || '.jpg';
  if e.id is null then
    -- le journal a déjà une photo de ce nom (passage retiré puis remis, ou photo de quelqu'un d'autre) : on ne l'écrase jamais
    select * into n from public.project_notes where photo_path = v_path;
    if n.id is not null then
      if n.author_id is null and n.author_label = (select name || ' · intervenant' from public.contractors where id = k.contractor_id) then return jsonb_build_object('ok', true, 'saved', true, 'path', v_path); end if;
      return '{"ok": false, "why": "passage"}';
    end if;
    if (select count(*) from private.contractor_events where passage_id = v.id and kind = 'photo') >= 60 then return '{"ok": false, "why": "plein"}'; end if;
    if (select count(*) from private.contractor_events where contractor_id = k.contractor_id and kind = 'photo' and at > v_day) >= 60
       or (select count(*) from private.contractor_events where company_id = k.company_id and kind = 'photo' and at > v_day) >= 300 then return '{"ok": false, "why": "limite"}'; end if;
    insert into private.contractor_events (company_id, contractor_id, passage_id, kind, photo) values (k.company_id, k.contractor_id, v.id, 'photo', p_photo);
  end if;
  return jsonb_build_object('ok', true, 'saved', false, 'path', v_path);
end $$;

create or replace function public.ext_photo_save(p_token text, p_passage uuid, p_photo uuid, p_path text, p_text text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k private.contractor_links; v public.passages; e private.contractor_events; n public.project_notes; v_text text := left(btrim(coalesce(p_text, '')), 500); v_label text; v_note uuid;
begin
  select * into e from private.contractor_events where photo = p_photo and passage_id = p_passage for update;
  k := public.ext_link(p_token); v := public.ext_passage(k, p_passage);
  select name || ' · intervenant' into v_label from public.contractors where id = k.contractor_id;
  -- d'abord : déjà au journal ? Après cette ligne, un refus veut dire que le fichier ne sert à rien : la fonction serveur l'efface.
  select * into n from public.project_notes where photo_path = p_path;
  if n.id is not null then
    -- renvoyée après une coupure, avec un mot ajouté ou changé : on garde le dernier tant que ce n'est pas vérifié ; après, seulement s'il n'y en avait pas
    if v_text <> '' and v_text <> n.content and ((v.id is not null and n.project_id = v.project_id) or (n.content = '' and e.note_id = n.id and e.contractor_id = k.contractor_id)) and n.author_id is null and n.author_label = v_label then
      update public.project_notes set content = v_text where id = n.id; end if;
    return '{"ok": true}';
  end if;
  if e.saved then return '{"ok": true}'; end if;                                            -- effacée du journal depuis : elle ne revient pas
  if k.contractor_id is null then return '{"ok": false, "why": "lien"}'; end if;
  if v.id is null or e.contractor_id is distinct from k.contractor_id or p_path is distinct from v.company_id || '/' || v.project_id || '/' || p_photo || '.jpg' then return '{"ok": false, "why": "passage"}'; end if;
  insert into public.project_notes (company_id, project_id, content, photo_path, author_id, author_label)
    values (v.company_id, v.project_id, v_text, p_path, null, v_label) returning id into v_note;
  update private.contractor_events set saved = true, note_id = v_note where id = e.id;
  return '{"ok": true}';
end $$;

-- « J'ai fini » (fini) et « Je me suis trompé » (annuler). Rien n'est coché, le chantier n'avance pas : le patron vérifie d'abord.
create or replace function public.ext_report(p_token text, p_passage uuid, p_action text, p_text text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k private.contractor_links; v public.passages; e private.contractor_events; v_note uuid; v_text text := nullif(btrim(p_text), ''); v_still boolean;
begin
  if p_action is null or p_action not in ('fini', 'annuler') then raise exception 'Réponse inconnue'; end if;
  k := public.ext_link(p_token);
  if k.contractor_id is null then return '{"ok": false, "why": "lien"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended('planning:' || k.company_id::text, 0));    -- le patron répond peut-être en ce moment
  perform 1 from public.passages where id = p_passage for update;
  v := public.ext_passage(k, p_passage);
  if v.id is null then return '{"ok": false, "why": "passage"}'; end if;
  if p_action = 'fini' then
    if v.state = 'fini' then                                                                -- double appui, ou l'équipe a déjà tout coché
      select * into e from private.contractor_events where passage_id = v.id and kind = 'fini' and at = v.reported_at order by id desc limit 1;
      if v_text is null and e.id is not null then return '{"ok": true}'; end if;
      update public.project_notes set content = left('J''ai fini. ' || v_text, 520) where id = e.note_id;
      if found then return '{"ok": true}'; end if;                                          -- un mot ajouté ou changé après une coupure : on garde le dernier
    end if;                                                                                 -- sinon sa réponse entre au journal, et c'est lui qui annonce
    if (select count(*) from private.contractor_events where contractor_id = k.contractor_id and kind <> 'photo' and at > now() - interval '24 hours') >= 30 then return '{"ok": false, "why": "limite"}'; end if;
    insert into public.project_notes (company_id, project_id, content, author_id, author_label)
      select v.company_id, v.project_id, left('J''ai fini.' || coalesce(' ' || v_text, ''), 520), null, c.name || ' · intervenant'
      from public.contractors c where c.id = k.contractor_id returning id into v_note;
    update public.passages set state = 'fini', reported_at = now(), reported_by = null, undo = null, rev = nextval('public.passages_rev') where id = v.id;
    insert into private.contractor_events (company_id, contractor_id, passage_id, kind, note_id) values (k.company_id, k.contractor_id, v.id, 'fini', v_note);
  else
    if v.state <> 'fini' then return '{"ok": true}'; end if;
    select * into e from private.contractor_events where passage_id = v.id and kind = 'fini' and at = v.reported_at order by id desc limit 1;
    if e.id is null then return '{"ok": false, "why": "passage"}'; end if;                  -- dit par quelqu'un de l'équipe, pas par lui
    delete from public.project_notes where id = e.note_id;
    select coalesce(bool_and(done), false) into v_still from public.todos where passage_id = v.id;      -- l'équipe a tout coché de son côté : toujours à vérifier
    update public.passages set state = case when v_still then 'fini' else 'prevu' end, reported_at = case when v_still then clock_timestamp() end, reported_by = null, undo = null, rev = nextval('public.passages_rev') where id = v.id;
    insert into private.contractor_events (company_id, contractor_id, passage_id, kind) values (k.company_id, k.contractor_id, v.id, 'annuler');
  end if;
  return '{"ok": true}';
end $$;

-- ============================================================
-- 4. UN PASSAGE PEUT MAINTENANT ÊTRE « FINI, À VÉRIFIER » AVEC DES TÂCHES PAS COCHÉES
-- ============================================================
-- La même fonction que 025, plus deux choses. Le patron ou un chef coche la dernière tâche d'un passage annoncé fini : c'est vérifié.
-- Décocher rend un passage « prévu », sauf si l'intervenant a dit « J'ai fini » : sa réponse reste à vérifier.
create or replace function public.passage_follows_todos()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_line uuid; v_said boolean;
begin
  if not exists (select 1 from public.todos where passage_id = new.passage_id and not done) then
    -- le travail avait repris : cette fois c'est l'équipe qui le dit fini, un vieux « J'ai fini » ne doit plus ressortir
    insert into private.contractor_events (company_id, contractor_id, passage_id, kind) select v.company_id, v.contractor_id, v.id, 'annuler' from public.passages v
      where v.id = new.passage_id and v.contractor_id is not null and v.state = 'prevu' and (select e.kind from private.contractor_events e where e.passage_id = v.id and e.kind <> 'photo' order by e.id desc limit 1) = 'fini';
    update public.passages set state = case when public.is_company_manager(company_id) then 'verifie' else 'fini' end,
      reported_at = case when state = 'fini' then reported_at else now() end, reported_by = case when state = 'fini' then reported_by else auth.uid() end, undo = null
     where id = new.passage_id and contractor_id is not null and (state = 'prevu' or (state = 'fini' and public.is_company_manager(company_id)));
  elsif not new.done then
    v_said := exists (select 1 from public.passages v join private.contractor_events e on e.passage_id = v.id and e.kind = 'fini' and e.at = v.reported_at where v.id = new.passage_id);
    update public.passages set state = case when v_said then 'fini' else 'prevu' end, reported_at = case when v_said then reported_at end, reported_by = null, undo = null, rev = nextval('public.passages_rev')
     where id = new.passage_id and contractor_id is not null and state <> 'prevu' returning line_id into v_line;
    update public.project_contractors set status = 'en_cours' where id = v_line and status = 'termine';
  end if;
  return null;
end $$;

-- La même fonction que 025, à une condition près (« où en est l'intervenant ») : décaler un passage annoncé fini, ou annuler
-- un geste, ne perd plus son « J'ai fini ». Lui donner du travail en plus le remet toujours « prévu ».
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
        if exists (select 1 from public.todos where passage_id = p.id and not done) and x ->> 'state' is distinct from 'fini'
           and not (p.state = 'fini' and x ->> 'state' is null and coalesce(x -> 'take', '[]') = '[]' and coalesce(x -> 'add', '[]') = '[]') then
          update public.passages set state = 'prevu', reported_at = null, reported_by = null where id = p.id and state <> 'prevu';
          update public.project_contractors set status = 'en_cours' where id = p.line_id and status = 'termine';
        -- « fini » remis par un « Annuler » : s'il venait de l'intervenant, c'est de nouveau sa réponse
        elsif x ->> 'state' is not null then update public.passages set state = x ->> 'state',
            reported_at = case x ->> 'state' when 'prevu' then null when 'fini' then coalesce(reported_at, (select e.at from (select kind, at from private.contractor_events
              where passage_id = p.id and kind <> 'photo' order by id desc limit 1) e where e.kind = 'fini')) else reported_at end where id = p.id;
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

-- La même fonction que 025, à une ligne près : « Il en reste » remet « prévu », même après un « J'ai fini » de l'intervenant.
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
    update public.todos set done = false, done_at = null, done_by = null where passage_id = v.id and done and (p_open is null or id = any(p_open));   -- sa ligne suit
    update public.passages set state = 'prevu', reported_at = null, reported_by = null, undo = u where id = v.id;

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
-- 5. DROITS
-- ============================================================
revoke all on function public.contractor_link(uuid, boolean, text), public.cut_contractor_link(uuid) from public, anon;
grant execute on function public.contractor_link(uuid, boolean, text), public.cut_contractor_link(uuid) to authenticated;

revoke all on function public.note_label_guard(), public.ext_link(text), public.ext_passage(private.contractor_links, uuid) from public, anon, authenticated, service_role;
revoke all on function public.ext_open(text), public.ext_photo_start(text, uuid, uuid), public.ext_photo_save(text, uuid, uuid, text, text), public.ext_report(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.ext_open(text), public.ext_photo_start(text, uuid, uuid), public.ext_photo_save(text, uuid, uuid, text, text), public.ext_report(text, uuid, text, text) to service_role;
