-- ============================================================
-- 027 : une alerte au super-admin dès qu'une entreprise s'inscrit
-- ============================================================
-- Avant : une inscription n'apparaissait que si le super-admin ouvrait son espace.
-- Maintenant : chaque entreprise qui s'inscrit (statut « en attente ») écrit une alerte pour chaque
-- super-admin actif, et l'envoi vers ses téléphones part tout de suite, dimanche compris.
-- L'alerte ne contient que le nom et le métier de l'entreprise : ni e-mail, ni téléphone.
-- Une alerte qui échoue ne bloque jamais une inscription.

-- ------------------------------------------------------------
-- 1. Le journal des notifications accepte les alertes d'inscription (plusieurs par jour, une par entreprise)
-- ------------------------------------------------------------
alter table public.reminder_log add column if not exists ref uuid;
alter table public.reminder_log drop constraint if exists reminder_log_kind_check;
alter table public.reminder_log add constraint reminder_log_kind_check check (kind in ('morning', 'evening', 'weekly', 'alert', 'signup'));
alter table public.reminder_log drop constraint if exists reminder_log_user_id_kind_day_key;
-- les rappels de chantier : toujours un par personne, par sorte et par jour
create unique index if not exists reminder_log_user_kind_day_key on public.reminder_log (user_id, kind, day) where kind <> 'signup';
create unique index if not exists reminder_log_signup_key on public.reminder_log (user_id, ref) where kind = 'signup';

-- ------------------------------------------------------------
-- 2. Demander l'envoi de ce qui attend (réservé à la base : ni compte, ni visiteur)
-- ------------------------------------------------------------
create or replace function public.push_flush()
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  select value into v_url from private.push_config where key = 'function_url';
  select value into v_secret from private.push_config where key = 'cron_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(url := v_url, body := '{"action":"flush"}'::jsonb, timeout_milliseconds := 20000,
                        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret));
exception when others then
  raise warning 'rappels : appel de la fonction impossible (%)', sqlerrm;
end $$;
revoke all on function public.push_flush() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. L'alerte, à la création de l'entreprise
-- ------------------------------------------------------------
create or replace function public.notify_signup()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_n int; v_body text;
begin
  begin
    select count(*) into v_n from public.companies where status = 'pending';
    v_body := left(trim(new.name), 80) || coalesce(' (' || nullif(left(trim(new.trade), 40), '') || ')', '') || ' attend ta validation.'
              || case when v_n > 1 then ' ' || v_n || ' entreprises à valider.' else '' end;
    insert into public.reminder_log (user_id, kind, day, title, body, url, ref)
    select p.id, 'signup', (now() at time zone 'Europe/Paris')::date, 'Nouvelle inscription', v_body, 'dashboard', new.id
    from public.profiles p where p.role = 'super_admin' and p.status = 'active'
      -- 20 alertes par heure au plus : au-delà, les inscriptions restent visibles dans Pilotage, sans faire sonner le téléphone
      and (select count(*) from public.reminder_log l where l.user_id = p.id and l.kind = 'signup' and l.created_at > now() - interval '1 hour') < 20
    on conflict do nothing;
    if found then perform public.push_flush(); end if;
  exception when others then
    raise warning 'inscription : alerte non préparée (%)', sqlerrm;   -- ne bloque jamais une inscription
  end;
  return new;
end $$;
revoke all on function public.notify_signup() from public, anon, authenticated;

drop trigger if exists notify_signup on public.companies;
create trigger notify_signup after insert on public.companies
  for each row when (new.status = 'pending') execute function public.notify_signup();

-- ------------------------------------------------------------
-- 3 bis. Une inscription = une entreprise, même si la demande part deux fois en même temps
--        (réécrit à partir de sa dernière version, sql/006 : seul le verrou est ajouté)
-- ------------------------------------------------------------
create or replace function public.create_company_and_become_admin(
  p_company_name text,
  p_trade text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_user_id uuid := auth.uid();
  v_existing record;
begin
  if v_user_id is null then
    raise exception 'Non authentifie';
  end if;

  if p_company_name is null or length(trim(p_company_name)) < 2 then
    raise exception 'Nom d''entreprise invalide';
  end if;

  -- le profil est verrouillé : deux demandes lancées en même temps ne créent pas deux entreprises
  select company_id, role into v_existing from public.profiles where id = v_user_id for update;
  if v_existing.company_id is not null or v_existing.role is not null then
    raise exception 'Cet utilisateur est deja rattache a une entreprise';
  end if;

  insert into public.companies (name, trade)
  values (trim(p_company_name), nullif(trim(coalesce(p_trade, '')), ''))
  returning id into v_company_id;

  perform set_config('app.bypass_profile_protection', 'on', true);
  update public.profiles
    set company_id = v_company_id,
        role = 'admin',
        status = 'pending'
    where id = v_user_id;
  perform set_config('app.bypass_profile_protection', 'off', true);

  return v_company_id;
end;
$$;
revoke all on function public.create_company_and_become_admin(text, text) from public, anon;
grant execute on function public.create_company_and_become_admin(text, text) to authenticated;

-- ------------------------------------------------------------
-- 4. Le minuteur : le dimanche, plus de rappels de chantier, mais ce qui attend part quand même
--    (réécrit à partir de sa dernière version, sql/023)
-- ------------------------------------------------------------
create or replace function public.reminders_tick(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := p_now at time zone 'Europe/Paris';
  v_today date := v_local::date;
  v_time  time := v_local::time;
  v_dow   int  := extract(isodow from v_local);
  u record; k record; v_msg json; v_count int := 0;
begin
  delete from public.reminder_log where day < v_today - 60;

  if v_dow <> 7 then                                      -- aucun rappel de chantier le dimanche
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
  end if;

  -- ce qui attend part, dimanche compris (une alerte d'inscription dont l'envoi direct a échoué)
  if exists (select 1 from public.reminder_log where status = 'pending') then perform public.push_flush(); end if;
  return v_count;
end $$;
revoke all on function public.reminders_tick(timestamptz) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 5. Le super-admin peut brancher son téléphone (réécrit à partir de sql/021)
-- ------------------------------------------------------------
-- le super-admin actif (et, s'il a la double authentification, seulement après son code)
create or replace function public.my_signup_alerts()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin() and exists (select 1 from public.profiles where id = auth.uid() and status = 'active');
$$;
revoke all on function public.my_signup_alerts() from public, anon;
grant execute on function public.my_signup_alerts() to authenticated;

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_company_member(public.get_my_company_id()) or public.my_signup_alerts()) then raise exception 'Accès refusé'; end if;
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

create or replace function public.my_reminders(p_endpoint text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_role text;
begin
  if not (public.is_company_member(public.get_my_company_id()) or public.my_signup_alerts()) then raise exception 'Accès refusé'; end if;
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

create or replace function public.push_test_targets(p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles p join public.companies c on c.id = p.company_id
                 where p.id = p_user and p.status = 'active' and c.status = 'active')
     and not exists (select 1 from public.profiles p where p.id = p_user and p.role = 'super_admin' and p.status = 'active') then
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

revoke all on function public.push_subscribe(text, text, text, text) from public, anon;
revoke all on function public.my_reminders(text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text), public.my_reminders(text) to authenticated;
revoke all on function public.push_test_targets(uuid) from public, anon, authenticated;
grant execute on function public.push_test_targets(uuid) to service_role;
