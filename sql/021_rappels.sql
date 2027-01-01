-- ============================================================
-- 021 — Rappels : notifications sur le téléphone, au bon moment
-- ============================================================
-- À exécuter après 020. Va avec la fonction Supabase « rappels » (supabase/functions/rappels).
--
-- Comment ça marche :
--   1. Chaque appareil qui accepte les notifications est enregistré (push_subscriptions).
--   2. Toutes les 5 minutes, reminders_tick() regarde qui doit recevoir quoi
--      (heure de Paris, réglages de chacun) et prépare les messages (reminder_log).
--   3. La fonction « rappels » les chiffre et les remet au service de notification
--      du téléphone (Apple, Google, Mozilla, Microsoft).
-- Règles : 3 messages au plus par jour et par personne, rien le dimanche.
-- Aucune de ces tables n'est accessible directement depuis l'appli : tout passe
-- par les fonctions ci-dessous.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- ------------------------------------------------------------
-- 1. Réglages privés (clés de signature des notifications, secret du minuteur)
-- ------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.push_config (key text primary key, value text not null);
alter table private.push_config enable row level security;
revoke all on private.push_config from public, anon, authenticated;

insert into private.push_config (key, value)
values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict do nothing;
-- À ADAPTER : l'adresse de la fonction « rappels » de TON projet Supabase.
insert into private.push_config (key, value)
values ('function_url', 'https://TON-PROJET.supabase.co/functions/v1/rappels')
on conflict do nothing;

-- ------------------------------------------------------------
-- 2. Tables
-- ------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  -- uniquement les services de notification connus : la fonction n'appellera jamais une autre adresse
  constraint push_endpoint_ok check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  constraint push_keys_ok check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$' and auth ~ '^[A-Za-z0-9_-]{16,40}=*$')
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Réglages de chacun. Une case vide = le réglage par défaut de son rôle.
create table if not exists public.reminder_prefs (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  morning      boolean, morning_at time,
  evening      boolean, evening_at time,
  weekly       boolean, weekly_at  time,
  alerts       boolean,
  last_test_at timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.reminder_prefs enable row level security;
revoke all on public.reminder_prefs from anon, authenticated;

create table if not exists public.reminder_log (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('morning', 'evening', 'weekly', 'alert')),
  day        date not null,
  title      text not null,
  body       text not null,
  url        text not null,
  status     text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  unique (user_id, kind, day)
);
create index if not exists reminder_log_status_idx on public.reminder_log (status) where status = 'pending';
create index if not exists reminder_log_day_idx on public.reminder_log (day);
alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from anon, authenticated;

-- ------------------------------------------------------------
-- 3. Réglages effectifs d'une personne (ses choix, sinon ceux de son rôle)
-- ------------------------------------------------------------
--   patron    : matin, soir, bilan du vendredi, alertes matériel
--   chef      : matin, soir, alertes matériel
--   compagnon : matin
create or replace function public.reminder_settings(p_user uuid)
returns table (morning boolean, morning_at time, evening boolean, evening_at time, weekly boolean, weekly_at time, alerts boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(r.morning, true), coalesce(r.morning_at, time '07:00'),
         coalesce(r.evening, p.role in ('admin', 'chef')), coalesce(r.evening_at, time '17:30'),
         p.role in ('admin', 'chef') and coalesce(r.weekly, p.role = 'admin'), coalesce(r.weekly_at, time '16:00'),
         p.role in ('admin', 'chef') and coalesce(r.alerts, true)
  from public.profiles p left join public.reminder_prefs r on r.user_id = p.id
  where p.id = p_user;
$$;
revoke all on function public.reminder_settings(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 4. Le texte d'un rappel (ou rien s'il n'y a rien d'utile à dire)
-- ------------------------------------------------------------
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
    select left(pr.name, 60) as name, nullif(concat_ws(', ', nullif(btrim(pr.address), ''), nullif(btrim(concat_ws(' ', pr.zip_code, pr.city)), '')), '') as address into v_proj
      from public.assignments a join public.projects pr on pr.id = a.project_id
      where a.user_id = p_user and a.day = p_today limit 1;
    select count(*), count(*) filter (where due_date < p_today) into v_n, v_late
      from public.todos
      where company_id = v_me.company_id and assigned_to = p_user and not done and (due_date is null or due_date <= p_today);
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
      limit 1;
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
      where company_id = v_me.company_id and day between v_monday + 7 and v_monday + 11;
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

-- ------------------------------------------------------------
-- 5. Le minuteur : prépare les rappels dus, puis réveille la fonction d'envoi
-- ------------------------------------------------------------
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
-- 6. Fonctions réservées à la fonction d'envoi (clé de service uniquement)
-- ------------------------------------------------------------
create or replace function public.push_config_get()
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_object_agg(key, value), '{}'::json) from private.push_config
  where key in ('vapid_public', 'vapid_private', 'cron_secret');
$$;

-- Première mise en route : la fonction crée sa paire de clés et la range ici. Sans effet ensuite.
create or replace function public.push_config_init(p_public text, p_private text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from private.push_config where key in ('vapid_public', 'vapid_private')) then
    insert into private.push_config (key, value) values ('vapid_public', p_public), ('vapid_private', p_private)
    on conflict do nothing;
  end if;
  return public.push_config_get();
end $$;

-- Prend les messages en attente (une seule fois chacun) avec les appareils de leur destinataire
create or replace function public.push_outbox()
returns json language plpgsql security definer set search_path = public as $$
declare v_rows json;
begin
  update public.reminder_log set status = 'failed' where status = 'pending' and created_at < now() - interval '90 minutes';
  with claimed as (
    update public.reminder_log set status = 'sent', sent_at = now() where status = 'pending'
    returning user_id, kind, title, body, url)
  select coalesce(json_agg(json_build_object('kind', c.kind, 'title', c.title, 'body', c.body, 'url', c.url,
           'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::json) into v_rows
  from claimed c join public.push_subscriptions s on s.user_id = c.user_id;
  return v_rows;
end $$;

-- Compte rendu d'envoi : appareils joints, appareils qui n'existent plus
create or replace function public.push_report(p_ok text[], p_dead text[])
returns void language sql security definer set search_path = public as $$
  update public.push_subscriptions set last_ok_at = now() where endpoint = any(p_ok);
  delete from public.push_subscriptions where endpoint = any(p_dead);
$$;

-- Notification d'essai : les appareils de la personne (une demande toutes les 20 secondes au plus)
create or replace function public.push_test_targets(p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles p join public.companies c on c.id = p.company_id
                 where p.id = p_user and p.status = 'active' and c.status = 'active') then
    raise exception 'Accès refusé';
  end if;
  if exists (select 1 from public.reminder_prefs where user_id = p_user and last_test_at > now() - interval '20 seconds') then
    raise exception 'Attends quelques secondes avant de redemander un essai.';
  end if;
  insert into public.reminder_prefs (user_id, last_test_at) values (p_user, now())
  on conflict (user_id) do update set last_test_at = now();
  return (select coalesce(json_agg(json_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::json)
          from public.push_subscriptions where user_id = p_user);
end $$;

do $$
declare f text;
begin
  foreach f in array array['push_config_get()', 'push_config_init(text, text)', 'push_outbox()',
                           'push_report(text[], text[])', 'push_test_targets(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ------------------------------------------------------------
-- 7. Fonctions appelées par l'appli (personne connectée, membre actif d'une entreprise active)
-- ------------------------------------------------------------
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_company_member(public.get_my_company_id()) then raise exception 'Accès refusé'; end if;
  -- un appareil = une personne : s'il servait à quelqu'un d'autre, il change de propriétaire
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 200))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, created_at = now();
  -- 5 appareils au plus par personne : ceux qu'on n'a pas revus depuis le plus longtemps sont oubliés
  delete from public.push_subscriptions where user_id = auth.uid() and id not in (
    select id from public.push_subscriptions where user_id = auth.uid() order by created_at desc limit 5);
exception when check_violation then
  raise exception 'Cet appareil ne peut pas recevoir les notifications.';
end $$;

create or replace function public.push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Mes réglages, mes appareils, mes derniers rappels
create or replace function public.my_reminders(p_endpoint text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_role text;
begin
  if not public.is_company_member(public.get_my_company_id()) then raise exception 'Accès refusé'; end if;
  select role into v_role from public.profiles where id = auth.uid();
  return json_build_object(
    'role', v_role,
    'settings', (select row_to_json(s) from public.reminder_settings(auth.uid()) s),
    'devices', (select count(*) from public.push_subscriptions where user_id = auth.uid()),
    'this_device', exists (select 1 from public.push_subscriptions where user_id = auth.uid() and endpoint = p_endpoint),
    'key', (select value from private.push_config where key = 'vapid_public'),
    'recent', (select coalesce(json_agg(x), '[]'::json) from (
                 select kind, title, body, url, created_at, status from public.reminder_log
                 where user_id = auth.uid() order by created_at desc limit 5) x));
end $$;

create or replace function public.save_reminder_prefs(p_morning boolean, p_morning_at time, p_evening boolean, p_evening_at time,
                                                      p_weekly boolean, p_weekly_at time, p_alerts boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t time;
begin
  if not public.is_company_member(public.get_my_company_id()) then raise exception 'Accès refusé'; end if;
  foreach t in array array[p_morning_at, p_evening_at, p_weekly_at] loop
    if t is null or t < time '05:00' or t > time '21:30' then raise exception 'Choisis une heure entre 5 h et 21 h 30.'; end if;
  end loop;
  insert into public.reminder_prefs (user_id, morning, morning_at, evening, evening_at, weekly, weekly_at, alerts, updated_at)
  values (auth.uid(), coalesce(p_morning, false), p_morning_at, coalesce(p_evening, false), p_evening_at,
          coalesce(p_weekly, false), p_weekly_at, coalesce(p_alerts, false), now())
  on conflict (user_id) do update
    set morning = excluded.morning, morning_at = excluded.morning_at, evening = excluded.evening, evening_at = excluded.evening_at,
        weekly = excluded.weekly, weekly_at = excluded.weekly_at, alerts = excluded.alerts, updated_at = now();
end $$;

do $$
declare f text;
begin
  foreach f in array array['push_subscribe(text, text, text, text)', 'push_unsubscribe(text)', 'my_reminders(text)',
                           'save_reminder_prefs(boolean, time, boolean, time, boolean, time, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ------------------------------------------------------------
-- 8. Le minuteur (toutes les 5 minutes) et le ménage de son historique (chaque nuit)
-- ------------------------------------------------------------
select cron.schedule('gestchantier-rappels', '*/5 * * * *', $$select public.reminders_tick()$$);
select cron.schedule('gestchantier-rappels-menage', '17 3 * * *',
                     $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
