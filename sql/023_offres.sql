-- ============================================================
-- 023 : OFFRES (abonnements simulés), PARTENAIRES, CONSEILS PAR E-MAIL
-- ============================================================
-- 1. Trois offres (Gratuit, Pro, Équipe) avec leurs limites, réglables
--    par le super-admin. Aucun paiement : le patron DEMANDE une offre,
--    le super-admin l'active à la main.
-- 2. Les limites sont vérifiées par la base (jamais seulement par l'écran).
-- 3. Encart « partenaire » affiché aux entreprises dont l'offre a de la pub.
-- 4. Accord pour recevoir les conseils par e-mail, avec preuve (date,
--    origine) et désinscription en un clic.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Les offres
-- ------------------------------------------------------------
create table public.plans (
  key               text primary key check (key in ('gratuit', 'pro', 'equipe')),
  position          int  not null,
  name              text not null check (char_length(btrim(name)) between 1 and 40),
  tagline           text not null default '' check (char_length(tagline) <= 160),
  price_month       numeric(7,2) not null default 0 check (price_month between 0 and 9999),
  max_members       int check (max_members between 1 and 10000),         -- vide = illimité
  max_open_projects int check (max_open_projects between 1 and 100000),  -- vide = illimité
  max_chefs         int check (max_chefs between 0 and 10000),           -- vide = illimité
  contractors       boolean not null default false,   -- intervenants et sous-traitants
  reminders         boolean not null default false,   -- rappels sur le téléphone
  ads               boolean not null default false,   -- encart partenaire affiché
  ai                boolean not null default false,   -- assistant (à venir)
  updated_at        timestamptz not null default now(),
  check (key <> 'gratuit' or price_month = 0)
);
comment on table public.plans is 'Les trois offres et leurs limites (réglables par le super-admin)';

insert into public.plans (key, position, name, tagline, price_month, max_members, max_open_projects, max_chefs, contractors, reminders, ads, ai) values
  ('gratuit', 1, 'Gratuit', 'Pour essayer, seul, sur un ou deux chantiers.',        0,  1,    2,    0,    false, false, true,  false),
  ('pro',     2, 'Pro',     'Pour l''artisan et sa petite équipe.',                19,  5,    null, 1,    true,  true,  false, false),
  ('equipe',  3, 'Équipe',  'Pour les entreprises avec plusieurs chefs d''équipe.', 39, 15,   null, null, true,  true,  false, true);

alter table public.plans enable row level security;
revoke all on public.plans from public, anon, authenticated;
grant select on public.plans to authenticated;
create policy "plans_select" on public.plans for select to authenticated using (true);

-- L'offre de chaque entreprise. plan_until : date de fin (essai, offre offerte) ;
-- passé cette date, l'entreprise est traitée comme « Gratuit » sans rien perdre.
alter table public.companies
  add column plan       text not null default 'gratuit' references public.plans(key),
  add column plan_until date,
  add column plan_since timestamptz not null default now();

-- Les entreprises déjà inscrites gardent tout : on ne retire rien à personne.
update public.companies set plan = 'equipe';

-- L'offre réellement appliquée aujourd'hui
create or replace function public.company_plan_key(p_company_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when c.plan_until is not null and c.plan_until < (now() at time zone 'Europe/Paris')::date
              then 'gratuit' else c.plan end
  from public.companies c where c.id = p_company_id;
$$;
revoke all on function public.company_plan_key(uuid) from public, anon, authenticated;

-- « Mon entreprise a-t-elle droit à ceci ? » (utilisé par les règles d'accès)
create or replace function public.company_can(p_company_id uuid, p_feature text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case p_feature when 'contractors' then pl.contractors when 'reminders' then pl.reminders
                          when 'ads' then pl.ads when 'ai' then pl.ai else false end
    from public.plans pl
    where pl.key = public.company_plan_key(p_company_id)
      and (public.is_company_member(p_company_id) or public.is_super_admin())), false);
$$;
revoke all on function public.company_can(uuid, text) from public, anon;
grant execute on function public.company_can(uuid, text) to authenticated;

-- Le patron peut modifier le nom de son entreprise, jamais son offre.
create or replace function public.protect_company_plan()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.plan is distinct from old.plan or new.plan_until is distinct from old.plan_until
          or new.plan_since is distinct from old.plan_since)
     and not public.is_super_admin() then
    raise exception 'L''offre se change depuis « Mon offre »';
  end if;
  return new;
end $$;
drop trigger if exists protect_company_plan on public.companies;
create trigger protect_company_plan before update on public.companies
  for each row execute function public.protect_company_plan();

-- ------------------------------------------------------------
-- 2. Les limites, vérifiées par la base
--    Rien n'est jamais supprimé : on empêche seulement d'ajouter au-delà.
-- ------------------------------------------------------------
-- 2a. Nombre de personnes et de chefs d'équipe
create or replace function public.enforce_plan_members()
returns trigger language plpgsql security definer set search_path = public as $$
declare pl public.plans; n int; joins boolean; becomes_chef boolean;
begin
  if new.company_id is null or new.status = 'suspended' then return new; end if;
  if tg_op = 'INSERT' then
    joins := true; becomes_chef := new.role = 'chef';
  else
    joins := new.company_id is distinct from old.company_id or old.status = 'suspended';
    becomes_chef := new.role = 'chef' and (joins or new.role is distinct from old.role);
  end if;
  if not joins and not becomes_chef then return new; end if;

  perform 1 from public.companies where id = new.company_id for update;   -- deux arrivées en même temps
  select * into pl from public.plans where key = public.company_plan_key(new.company_id);
  if not found then return new; end if;

  if joins and pl.max_members is not null then
    select count(*) into n from public.profiles
    where company_id = new.company_id and id <> new.id and status <> 'suspended';
    if n >= pl.max_members then
      raise exception 'L''offre % est limitée à % %. Le patron peut changer d''offre dans « Mon offre ».',
        pl.name, pl.max_members, case when pl.max_members = 1 then 'personne' else 'personnes' end;
    end if;
  end if;
  if becomes_chef and pl.max_chefs is not null then
    select count(*) into n from public.profiles
    where company_id = new.company_id and id <> new.id and role = 'chef' and status <> 'suspended';
    if n >= pl.max_chefs then
      if pl.max_chefs = 0 then
        raise exception 'L''offre % ne comprend pas de chef d''équipe. Le patron peut changer d''offre dans « Mon offre ».', pl.name;
      end if;
      raise exception 'L''offre % est limitée à % %. Le patron peut changer d''offre dans « Mon offre ».',
        pl.name, pl.max_chefs, case when pl.max_chefs = 1 then 'chef d''équipe' else 'chefs d''équipe' end;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.enforce_plan_members() from public, anon, authenticated;
drop trigger if exists enforce_plan_members on public.profiles;
create trigger enforce_plan_members before insert or update of company_id, role, status on public.profiles
  for each row execute function public.enforce_plan_members();

-- 2b. Invitations : une invitation en cours réserve une place
create or replace function public.enforce_plan_invitations()
returns trigger language plpgsql security definer set search_path = public as $$
declare pl public.plans; n int;
begin
  perform 1 from public.companies where id = new.company_id for update;
  select * into pl from public.plans where key = public.company_plan_key(new.company_id);
  if not found then return new; end if;

  if pl.max_members is not null then
    select (select count(*) from public.profiles where company_id = new.company_id and status <> 'suspended')
         + (select count(*) from public.invitations where company_id = new.company_id and accepted_at is null and expires_at > now())
      into n;
    if n >= pl.max_members then
      raise exception 'L''offre % est limitée à % %, invitations en cours comprises. Change d''offre dans « Mon offre » pour agrandir l''équipe.',
        pl.name, pl.max_members, case when pl.max_members = 1 then 'personne' else 'personnes' end;
    end if;
  end if;
  if new.role = 'chef' and pl.max_chefs is not null then
    select (select count(*) from public.profiles where company_id = new.company_id and role = 'chef' and status <> 'suspended')
         + (select count(*) from public.invitations where company_id = new.company_id and role = 'chef' and accepted_at is null and expires_at > now())
      into n;
    if n >= pl.max_chefs then
      if pl.max_chefs = 0 then
        raise exception 'L''offre % ne comprend pas de chef d''équipe. Invite un compagnon, ou change d''offre dans « Mon offre ».', pl.name;
      end if;
      raise exception 'L''offre % est limitée à % %. Invite un compagnon, ou change d''offre dans « Mon offre ».',
        pl.name, pl.max_chefs, case when pl.max_chefs = 1 then 'chef d''équipe' else 'chefs d''équipe' end;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.enforce_plan_invitations() from public, anon, authenticated;
drop trigger if exists enforce_plan_invitations on public.invitations;
create trigger enforce_plan_invitations before insert on public.invitations
  for each row execute function public.enforce_plan_invitations();

-- 2c. Chantiers actifs (planifiés ou en cours). Les devis, terminés et archivés ne comptent pas.
create or replace function public.enforce_plan_projects()
returns trigger language plpgsql security definer set search_path = public as $$
declare pl public.plans; n int;
begin
  if new.status not in ('planifie', 'en_cours') then return new; end if;
  if tg_op = 'UPDATE' and old.status in ('planifie', 'en_cours') and new.company_id = old.company_id then return new; end if;

  perform 1 from public.companies where id = new.company_id for update;
  select * into pl from public.plans where key = public.company_plan_key(new.company_id);
  if not found or pl.max_open_projects is null then return new; end if;

  select count(*) into n from public.projects
  where company_id = new.company_id and id <> new.id and status in ('planifie', 'en_cours');
  if n >= pl.max_open_projects then
    raise exception 'L''offre % est limitée à % % (planifiés ou en cours). Termine un chantier, ou change d''offre dans « Mon offre ».',
      pl.name, pl.max_open_projects, case when pl.max_open_projects = 1 then 'chantier actif' else 'chantiers actifs' end;
  end if;
  return new;
end $$;
revoke all on function public.enforce_plan_projects() from public, anon, authenticated;
drop trigger if exists enforce_plan_projects on public.projects;
create trigger enforce_plan_projects before insert or update of status, company_id on public.projects
  for each row execute function public.enforce_plan_projects();

-- 2d. Intervenants : ajouter demande une offre qui les comprend.
--     Lire, corriger et supprimer restent possibles (les données ne sont jamais prises en otage).
drop policy if exists "contractors_insert" on public.contractors;
create policy "contractors_insert" on public.contractors for insert to authenticated
  with check (public.is_company_manager(company_id) and public.company_can(company_id, 'contractors'));
drop policy if exists "project_contractors_insert" on public.project_contractors;
create policy "project_contractors_insert" on public.project_contractors for insert to authenticated
  with check (public.is_company_manager(company_id) and public.company_can(company_id, 'contractors'));

-- 2e. Rappels : envoyés seulement aux entreprises dont l'offre les comprend.
--     (même fonction qu'en 021, avec une condition de plus sur l'offre)
create or replace function public.reminders_tick(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := p_now at time zone 'Europe/Paris';
  v_today date := v_local::date;
  v_time  time := v_local::time;
  v_dow   int  := extract(isodow from v_local);
  u record; k record; v_msg json; v_count int := 0; v_url text; v_secret text;
begin
  if v_dow = 7 then return 0; end if;                     -- rien le dimanche
  delete from public.reminder_log where day < v_today - 60;

  for u in
    select p.id, s.*
    from public.profiles p
    join public.companies c on c.id = p.company_id
    cross join lateral public.reminder_settings(p.id) s
    where p.status = 'active' and c.status = 'active' and p.role in ('admin', 'chef', 'ouvrier')
      and exists (select 1 from public.plans pl where pl.key = public.company_plan_key(c.id) and pl.reminders)
      and exists (select 1 from public.push_subscriptions ps where ps.user_id = p.id)
  loop
    for k in
      select * from (values ('morning', u.morning, u.morning_at),
                            ('alert',   u.alerts and v_dow <= 5, time '11:30'),
                            ('evening', u.evening, u.evening_at),
                            ('weekly',  u.weekly and v_dow = 5, u.weekly_at)) as x(kind, enabled, due)
    loop
      continue when not k.enabled or v_time < k.due or v_time >= k.due + interval '45 minutes';
      continue when exists (select 1 from public.reminder_log l where l.user_id = u.id and l.kind = k.kind and l.day = v_today);
      continue when (select count(*) from public.reminder_log l where l.user_id = u.id and l.day = v_today) >= 3;   -- jamais de spam
      v_msg := public.reminder_compose(u.id, k.kind, v_today);
      continue when v_msg is null;
      insert into public.reminder_log (user_id, kind, day, title, body, url)
      values (u.id, k.kind, v_today, v_msg->>'title', v_msg->>'body', v_msg->>'url')
      on conflict do nothing;
      v_count := v_count + 1;
    end loop;
  end loop;

  if exists (select 1 from public.reminder_log where status = 'pending') then
    select value into v_url from private.push_config where key = 'function_url';
    select value into v_secret from private.push_config where key = 'cron_secret';
    begin
      perform net.http_post(url := v_url, body := '{"action":"flush"}'::jsonb, timeout_milliseconds := 20000,
                            headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret));
    exception when others then
      raise warning 'rappels : appel de la fonction impossible (%)', sqlerrm;
    end;
  end if;
  return v_count;
end $$;
revoke all on function public.reminders_tick(timestamptz) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. Demandes d'offre (aucun paiement : le super-admin active à la main)
-- ------------------------------------------------------------
create table public.plan_requests (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  plan         text not null references public.plans(key),
  requested_by uuid references auth.users(id) on delete set null,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'refused', 'cancelled')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references auth.users(id) on delete set null
);
create unique index plan_requests_one_pending on public.plan_requests(company_id) where status = 'pending';
create index plan_requests_company on public.plan_requests(company_id, created_at desc);
alter table public.plan_requests enable row level security;
revoke all on public.plan_requests from public, anon, authenticated;
grant select on public.plan_requests to authenticated;
create policy "plan_requests_select" on public.plan_requests for select to authenticated
  using (public.is_super_admin()
         or (public.get_my_role() = 'admin' and company_id = public.get_my_company_id() and public.is_company_member(company_id)));

-- Tout ce qu'un membre doit savoir sur l'offre de son entreprise
create or replace function public.my_plan()
returns json language plpgsql stable security definer set search_path = public as $$
declare v_company uuid; v_role text; c public.companies; k text;
begin
  select p.company_id, p.role into v_company, v_role from public.profiles p where p.id = auth.uid();
  if v_company is null or not public.is_company_member(v_company) then return null; end if;
  select * into c from public.companies where id = v_company;
  k := public.company_plan_key(v_company);
  return json_build_object(
    'key', k, 'chosen', c.plan, 'until', c.plan_until, 'expired', (k <> c.plan),
    'plan',  (select row_to_json(pl) from public.plans pl where pl.key = k),
    'plans', (select json_agg(row_to_json(pl) order by pl.position) from public.plans pl),
    'usage', json_build_object(
      'members',       (select count(*) from public.profiles where company_id = v_company and status <> 'suspended'),
      'chefs',         (select count(*) from public.profiles where company_id = v_company and role = 'chef' and status <> 'suspended'),
      'invitations',   (select count(*) from public.invitations where company_id = v_company and accepted_at is null and expires_at > now()),
      'open_projects', (select count(*) from public.projects where company_id = v_company and status in ('planifie', 'en_cours'))),
    'request', case when v_role = 'admin' then (
      select json_build_object('id', r.id, 'plan', r.plan, 'created_at', r.created_at)
      from public.plan_requests r where r.company_id = v_company and r.status = 'pending' limit 1) end);
end $$;
revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;

create or replace function public.request_plan(p_plan text)
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid;
begin
  select p.company_id into v_company from public.profiles p where p.id = auth.uid() and p.role = 'admin';
  if v_company is null or not public.is_company_member(v_company) then raise exception 'Réservé au patron de l''entreprise'; end if;
  if not exists (select 1 from public.plans where key = p_plan) then raise exception 'Offre inconnue'; end if;
  if public.company_plan_key(v_company) = p_plan then raise exception 'Tu as déjà cette offre'; end if;
  if (select count(*) from public.plan_requests where company_id = v_company and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Trop de demandes aujourd''hui. Réessaie demain.';
  end if;
  update public.plan_requests set status = 'cancelled', decided_at = now() where company_id = v_company and status = 'pending';
  insert into public.plan_requests (company_id, plan, requested_by) values (v_company, p_plan, auth.uid());
end $$;
revoke all on function public.request_plan(text) from public, anon;
grant execute on function public.request_plan(text) to authenticated;

create or replace function public.cancel_plan_request()
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid;
begin
  select p.company_id into v_company from public.profiles p where p.id = auth.uid() and p.role = 'admin';
  if v_company is null or not public.is_company_member(v_company) then raise exception 'Réservé au patron de l''entreprise'; end if;
  update public.plan_requests set status = 'cancelled', decided_at = now() where company_id = v_company and status = 'pending';
end $$;
revoke all on function public.cancel_plan_request() from public, anon;
grant execute on function public.cancel_plan_request() to authenticated;

-- Super-admin : changer l'offre d'une entreprise (avec ou sans date de fin)
create or replace function public.admin_set_company_plan(p_company_id uuid, p_plan text, p_until date default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text; v_old text; v_plan_name text; v_until date := p_until;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  select name into v_plan_name from public.plans where key = p_plan;
  if v_plan_name is null then raise exception 'Offre inconnue'; end if;
  if p_plan = 'gratuit' then v_until := null; end if;
  if v_until is not null and v_until < (now() at time zone 'Europe/Paris')::date then raise exception 'La date de fin est déjà passée'; end if;
  select name, plan into v_name, v_old from public.companies where id = p_company_id;
  if v_name is null then raise exception 'Entreprise introuvable'; end if;

  update public.companies set plan = p_plan, plan_until = v_until,
         plan_since = case when plan = p_plan then plan_since else now() end
  where id = p_company_id;
  update public.plan_requests
     set status = case when plan = p_plan then 'accepted' else 'refused' end, decided_at = now(), decided_by = auth.uid()
   where company_id = p_company_id and status = 'pending';
  if v_old is distinct from p_plan then
    insert into public.platform_notices (title, body, company_id, created_by, expires_at)
    values ('Ton offre est maintenant : ' || v_plan_name,
            case when v_until is null then 'Le changement est actif tout de suite. Tu retrouves le détail dans « Mon offre ».'
                 else 'Active jusqu''au ' || to_char(v_until, 'DD/MM/YYYY') || '. Tu retrouves le détail dans « Mon offre ».' end,
            p_company_id, auth.uid(), now() + interval '7 days');
  end if;
  perform public.admin_log_add('Offre : ' || v_plan_name || coalesce(' jusqu''au ' || to_char(v_until, 'DD/MM/YYYY'), ''), v_name);
end $$;
revoke all on function public.admin_set_company_plan(uuid, text, date) from public, anon;
grant execute on function public.admin_set_company_plan(uuid, text, date) to authenticated;

create or replace function public.admin_refuse_plan_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  update public.plan_requests set status = 'refused', decided_at = now(), decided_by = auth.uid()
  where id = p_request_id and status = 'pending' returning company_id into v_company;
  if v_company is null then raise exception 'Demande introuvable, ou déjà traitée'; end if;
  perform public.admin_log_add('Demande d''offre refusée', (select name from public.companies where id = v_company));
end $$;
revoke all on function public.admin_refuse_plan_request(uuid) from public, anon;
grant execute on function public.admin_refuse_plan_request(uuid) to authenticated;

-- Super-admin : régler le prix et les limites d'une offre
create or replace function public.admin_update_plan(
  p_key text, p_price numeric, p_max_members int, p_max_open_projects int, p_max_chefs int,
  p_contractors boolean, p_reminders boolean, p_ads boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if p_price is null or p_price < 0 or p_price > 9999 then raise exception 'Prix non autorisé'; end if;
  if p_key = 'gratuit' and p_price <> 0 then raise exception 'L''offre Gratuit reste à 0 €'; end if;
  if p_max_members < 1 or p_max_open_projects < 1 or p_max_chefs < 0 then raise exception 'Limite non autorisée'; end if;
  update public.plans
     set price_month = round(p_price, 2), max_members = p_max_members, max_open_projects = p_max_open_projects, max_chefs = p_max_chefs,
         contractors = coalesce(p_contractors, false), reminders = coalesce(p_reminders, false), ads = coalesce(p_ads, false),
         updated_at = now()
   where key = p_key returning name into v_name;
  if v_name is null then raise exception 'Offre inconnue'; end if;
  perform public.admin_log_add('Offre modifiée', v_name || ' · ' || round(p_price, 2) || ' € HT/mois');
end $$;
revoke all on function public.admin_update_plan(text, numeric, int, int, int, boolean, boolean, boolean) from public, anon;
grant execute on function public.admin_update_plan(text, numeric, int, int, int, boolean, boolean, boolean) to authenticated;

-- ------------------------------------------------------------
-- 4. Partenaires (encarts affichés dans les offres avec pub)
-- ------------------------------------------------------------
create table public.sponsors (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  title      text not null check (char_length(btrim(title)) between 1 and 80),
  body       text not null default '' check (char_length(body) <= 200),
  cta        text not null default 'En savoir plus' check (char_length(btrim(cta)) between 1 and 30),
  url        text check (url ~ '^https://[^\s<>"'']+$' and char_length(url) between 12 and 500),
  phone      text check (phone ~ '^[+0-9 .()-]{6,25}$'),
  trade      text check (char_length(trade) <= 40),          -- vide = tous les métiers
  active     boolean not null default true,
  starts_on  date not null default (now() at time zone 'Europe/Paris')::date,
  ends_on    date,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  check (ends_on is null or ends_on >= starts_on),
  check (url is not null or phone is not null)
);
create table public.sponsor_stats (
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  day        date not null,
  views      int not null default 0,
  clicks     int not null default 0,
  primary key (sponsor_id, day)
);
alter table public.sponsors enable row level security;
alter table public.sponsor_stats enable row level security;
revoke all on public.sponsors, public.sponsor_stats from public, anon, authenticated;
-- Aucun accès direct : tout passe par les fonctions ci-dessous.

-- Un encart pour l'utilisateur connecté, si l'offre de son entreprise comporte de la pub
create or replace function public.get_sponsor()
returns json language plpgsql volatile security definer set search_path = public as $$
declare v_company uuid; v_trade text; s public.sponsors; today date := (now() at time zone 'Europe/Paris')::date;
begin
  select p.company_id into v_company from public.profiles p where p.id = auth.uid();
  if v_company is null or not public.company_can(v_company, 'ads') then return null; end if;
  select trade into v_trade from public.companies where id = v_company;
  select * into s from public.sponsors sp
  where sp.active and sp.starts_on <= today and (sp.ends_on is null or sp.ends_on >= today)
    and (sp.trade is null or sp.trade = v_trade)
  order by random() limit 1;
  if not found then return null; end if;
  insert into public.sponsor_stats (sponsor_id, day, views) values (s.id, today, 1)
  on conflict (sponsor_id, day) do update set views = public.sponsor_stats.views + 1;
  return json_build_object('id', s.id, 'name', s.name, 'title', s.title, 'body', s.body, 'cta', s.cta, 'url', s.url, 'phone', s.phone);
end $$;
revoke all on function public.get_sponsor() from public, anon;
grant execute on function public.get_sponsor() to authenticated;

create or replace function public.sponsor_click(p_sponsor_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid; today date := (now() at time zone 'Europe/Paris')::date;
begin
  select p.company_id into v_company from public.profiles p where p.id = auth.uid();
  if v_company is null or not public.company_can(v_company, 'ads') then return; end if;
  if not exists (select 1 from public.sponsors where id = p_sponsor_id) then return; end if;
  insert into public.sponsor_stats (sponsor_id, day, clicks) values (p_sponsor_id, today, 1)
  on conflict (sponsor_id, day) do update set clicks = public.sponsor_stats.clicks + 1;
end $$;
revoke all on function public.sponsor_click(uuid) from public, anon;
grant execute on function public.sponsor_click(uuid) to authenticated;

create or replace function public.admin_save_sponsor(
  p_id uuid, p_name text, p_title text, p_body text, p_cta text, p_url text, p_phone text,
  p_trade text, p_active boolean, p_starts_on date, p_ends_on date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id;
  v_url text := nullif(btrim(coalesce(p_url, '')), ''); v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if btrim(coalesce(p_name, '')) = '' or btrim(coalesce(p_title, '')) = '' then raise exception 'Le nom et l''accroche sont obligatoires'; end if;
  if v_url is null and v_phone is null then raise exception 'Indique un lien ou un téléphone'; end if;
  if v_url is not null and (v_url !~ '^https://[^\s<>"'']+$' or char_length(v_url) not between 12 and 500) then
    raise exception 'Le lien doit commencer par https:// et ne contenir aucun espace';
  end if;
  if v_phone is not null and v_phone !~ '^[+0-9 .()-]{6,25}$' then raise exception 'Téléphone non valide'; end if;
  if p_ends_on is not null and p_ends_on < coalesce(p_starts_on, (now() at time zone 'Europe/Paris')::date) then raise exception 'La date de fin est avant la date de début'; end if;
  if v_id is null then
    insert into public.sponsors (name, title, body, cta, url, phone, trade, active, starts_on, ends_on, created_by)
    values (btrim(p_name), btrim(p_title), btrim(coalesce(p_body, '')), coalesce(nullif(btrim(coalesce(p_cta, '')), ''), 'En savoir plus'),
            v_url, v_phone, nullif(btrim(coalesce(p_trade, '')), ''), coalesce(p_active, true),
            coalesce(p_starts_on, (now() at time zone 'Europe/Paris')::date), p_ends_on, auth.uid())
    returning id into v_id;
    perform public.admin_log_add('Partenaire ajouté', btrim(p_name));
  else
    update public.sponsors
       set name = btrim(p_name), title = btrim(p_title), body = btrim(coalesce(p_body, '')),
           cta = coalesce(nullif(btrim(coalesce(p_cta, '')), ''), 'En savoir plus'), url = v_url, phone = v_phone,
           trade = nullif(btrim(coalesce(p_trade, '')), ''), active = coalesce(p_active, true),
           starts_on = coalesce(p_starts_on, starts_on), ends_on = p_ends_on
     where id = v_id;
    if not found then raise exception 'Partenaire introuvable'; end if;
    perform public.admin_log_add('Partenaire modifié', btrim(p_name));
  end if;
  return v_id;
end $$;
revoke all on function public.admin_save_sponsor(uuid, text, text, text, text, text, text, text, boolean, date, date) from public, anon;
grant execute on function public.admin_save_sponsor(uuid, text, text, text, text, text, text, text, boolean, date, date) to authenticated;

create or replace function public.admin_delete_sponsor(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  delete from public.sponsors where id = p_id returning name into v_name;
  if v_name is null then raise exception 'Partenaire introuvable'; end if;
  perform public.admin_log_add('Partenaire supprimé', v_name);
end $$;
revoke all on function public.admin_delete_sponsor(uuid) from public, anon;
grant execute on function public.admin_delete_sponsor(uuid) to authenticated;

-- ------------------------------------------------------------
-- 5. Conseils par e-mail : accord, preuve, désinscription
--    Table à part : ni les collègues ni le patron ne voient ces réglages.
-- ------------------------------------------------------------
create table public.mail_prefs (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  opt_in     boolean not null default false,
  opt_in_at  timestamptz,
  opt_out_at timestamptz,
  source     text check (source in ('inscription', 'compte')),
  token      uuid not null unique default gen_random_uuid()
);
alter table public.mail_prefs enable row level security;
revoke all on public.mail_prefs from public, anon, authenticated;

create or replace function public.my_mail_pref()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select opt_in from public.mail_prefs where user_id = auth.uid()), false);
$$;
revoke all on function public.my_mail_pref() from public, anon;
grant execute on function public.my_mail_pref() to authenticated;

create or replace function public.set_mail_pref(p_on boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  insert into public.mail_prefs (user_id, opt_in, opt_in_at, opt_out_at, source)
  values (auth.uid(), coalesce(p_on, false), case when p_on then now() end, case when p_on then null else now() end, 'compte')
  on conflict (user_id) do update
    set opt_in = excluded.opt_in,
        opt_in_at  = case when excluded.opt_in and not public.mail_prefs.opt_in then now() else public.mail_prefs.opt_in_at end,
        opt_out_at = case when excluded.opt_in then null else now() end,
        source     = case when excluded.opt_in and not public.mail_prefs.opt_in then 'compte' else public.mail_prefs.source end;
  return coalesce(p_on, false);
end $$;
revoke all on function public.set_mail_pref(boolean) from public, anon;
grant execute on function public.set_mail_pref(boolean) to authenticated;

-- Lien de désinscription présent dans chaque e-mail : fonctionne sans être connecté.
-- Ne dit jamais si le code existe.
create or replace function public.mail_unsubscribe(p_token uuid)
returns void language sql security definer set search_path = public as $$
  update public.mail_prefs set opt_in = false, opt_out_at = now() where token = p_token and opt_in;
$$;
revoke all on function public.mail_unsubscribe(uuid) from public;
grant execute on function public.mail_unsubscribe(uuid) to anon, authenticated;

-- Création du profil à l'inscription : on note l'accord s'il a été donné (case non cochée par défaut).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, first_name, last_name)
  values (
    new.id,
    new.email,
    left(nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''), 80),
    left(nullif(trim(new.raw_user_meta_data ->> 'last_name'), ''), 80)
  );
  if new.raw_user_meta_data ->> 'conseils' = 'true' then
    begin
      insert into public.mail_prefs (user_id, opt_in, opt_in_at, source)
      values (new.id, true, now(), 'inscription') on conflict (user_id) do nothing;
    exception when others then
      raise warning 'conseils : accord non enregistré (%)', sqlerrm;   -- ne bloque jamais une inscription
    end;
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------
-- 6. Tableau du super-admin : offres, demandes, partenaires, contacts
-- ------------------------------------------------------------
create or replace function public.admin_offers()
returns json language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Europe/Paris')::date;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  return json_build_object(
    'plans', (select json_agg(row_to_json(pl) order by pl.position) from public.plans pl),
    'companies', (select coalesce(json_agg(json_build_object(
        'id', c.id, 'plan', c.plan, 'plan_until', c.plan_until, 'plan_since', c.plan_since,
        'effective', public.company_plan_key(c.id))), '[]'::json) from public.companies c),
    'requests', (select coalesce(json_agg(x order by x.created_at), '[]'::json) from (
        select r.id, r.company_id, c.name as company_name, r.plan, r.created_at, p.email as requester_email,
               public.company_plan_key(c.id) as current_plan
        from public.plan_requests r join public.companies c on c.id = r.company_id
        left join public.profiles p on p.id = r.requested_by
        where r.status = 'pending') x),
    'sponsors', (select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
        select s.*, (s.active and s.starts_on <= today and (s.ends_on is null or s.ends_on >= today)) as live,
               coalesce((select sum(views)  from public.sponsor_stats st where st.sponsor_id = s.id), 0) as views,
               coalesce((select sum(clicks) from public.sponsor_stats st where st.sponsor_id = s.id), 0) as clicks,
               coalesce((select sum(views)  from public.sponsor_stats st where st.sponsor_id = s.id and st.day > today - 30), 0) as views_30,
               coalesce((select sum(clicks) from public.sponsor_stats st where st.sponsor_id = s.id and st.day > today - 30), 0) as clicks_30
        from public.sponsors s) x),
    'contacts', (select coalesce(json_agg(x order by x.opt_in_at desc), '[]'::json) from (
        select u.email, p.first_name, p.last_name, p.role, c.name as company_name, c.trade,
               m.opt_in_at, m.source, m.token
        from public.mail_prefs m
        join auth.users u on u.id = m.user_id
        left join public.profiles p on p.id = m.user_id
        left join public.companies c on c.id = p.company_id
        where m.opt_in and u.email_confirmed_at is not null and coalesce(p.status, 'active') <> 'suspended') x));
end $$;
revoke all on function public.admin_offers() from public, anon;
grant execute on function public.admin_offers() to authenticated;
