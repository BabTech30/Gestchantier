-- Contrôles de sql/027_alerte_inscription.sql, sur une base de test (jamais en ligne) : psql -v ON_ERROR_STOP=1 -f tests/inscriptions.sql
\set QUIET on
\t on
begin;
create temp table r (n serial, ok boolean, quoi text); grant all on r to public; grant usage on sequence r_n_seq to public;
create temp table appels (n serial, corps jsonb); grant all on appels to public; grant usage on sequence appels_n_seq to public;
create function pg_temp.ok(boolean, text) returns void language sql as $$ insert into r (ok, quoi) values (coalesce($1, false), $2) $$;
create function pg_temp.u(int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || $1)::uuid $$;
create function pg_temp.moi(int) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.u($1)::text, true) $$;
create function pg_temp.refus(q text, quoi text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then insert into r (ok, quoi) values (true, quoi || ' (' || sqlerrm || ')'); return; end;
  insert into r (ok, quoi) values (false, quoi); end $$;
create function pg_temp.alertes(int) returns setof public.reminder_log language sql security definer as $$ select * from public.reminder_log where user_id = pg_temp.u($1) and kind = 'signup' order by created_at, body $$;
-- l'envoi vers le téléphone : ici on note seulement qu'il a été demandé
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 1000) returns bigint language plpgsql as $$
begin if current_setting('essai.panne', true) = 'oui' then raise exception 'réseau coupé'; end if; insert into appels (corps) values (body || jsonb_build_object('secret', headers->>'x-cron-secret', 'url', url)); return 1; end $$;
insert into private.push_config (key, value) values ('function_url', 'https://essai.example/rappels'), ('cron_secret', 'secret-essai') on conflict (key) do update set value = excluded.value;

-- 1 : super-admin, 2 : super-admin suspendu, 3 à 6 : des artisans qui s'inscrivent, 7 : patron d'une entreprise active
insert into auth.users (id, email) select pg_temp.u(i), 'u' || i || '@test.example' from generate_series(1, 8) i;
insert into public.companies (id, name, status) values ('10000000-0000-0000-0000-000000000001', 'Ancienne', 'active');
insert into public.profiles (id, email, company_id, role, status)
  select pg_temp.u(i), 'u' || i || '@test.example', c::uuid, ro, st
  from (values (1, null, 'super_admin', 'active'), (2, null, 'super_admin', 'suspended'), (3, null, null, 'pending'), (4, null, null, 'pending'), (5, null, null, 'pending'), (6, null, null, 'pending'), (8, null, null, 'pending'),
               (7, '10000000-0000-0000-0000-000000000001', 'admin', 'active')) x(i, c, ro, st)
  on conflict (id) do update set company_id = excluded.company_id, role = excluded.role, status = excluded.status;
select pg_temp.ok(not exists (select 1 from public.reminder_log), 'une entreprise créée active (par le super-admin) ne prévient personne');

-- une inscription : le super-admin est prévenu tout de suite
set local role authenticated; select pg_temp.moi(3);
select public.create_company_and_become_admin('  Dupont Plâtrerie ', 'Plaquiste');
reset role;
select pg_temp.ok((select count(*) = 1 from pg_temp.alertes(1)), 'une inscription = une alerte pour le super-admin');
select pg_temp.ok((select title = 'Nouvelle inscription' and body = 'Dupont Plâtrerie (Plaquiste) attend ta validation.' and url = 'dashboard' and status = 'pending' from pg_temp.alertes(1)), 'elle dit qui attend : ' || (select body from pg_temp.alertes(1)));
select pg_temp.ok((select count(*) = 1 and bool_and(corps->>'action' = 'flush' and corps->>'secret' = 'secret-essai' and corps->>'url' = 'https://essai.example/rappels') from appels), 'l''envoi part aussitôt, sans attendre le passage des 5 minutes');
select pg_temp.ok(not exists (select 1 from public.reminder_log where user_id <> pg_temp.u(1)), 'personne d''autre n''est prévenu (ni un super-admin suspendu, ni un patron)');
select pg_temp.ok((select position('@' in title || body) = 0 from pg_temp.alertes(1)), 'aucune adresse e-mail dans la notification');

-- une deuxième le même jour : une deuxième alerte, qui compte celles qui attendent
set local role authenticated; select pg_temp.moi(4);
select public.create_company_and_become_admin('Toitures Roux', null);
reset role;
select pg_temp.ok((select count(*) = 2 from pg_temp.alertes(1)), 'deux inscriptions le même jour = deux alertes');
select pg_temp.ok(exists (select 1 from pg_temp.alertes(1) where body = 'Toitures Roux attend ta validation. 2 entreprises à valider.'), 'sans métier, et avec le compte : ' || (select string_agg(body, ' | ') from pg_temp.alertes(1)));
select pg_temp.ok((select count(*) = 2 from appels), 'deuxième envoi');

-- l'alerte en panne ne bloque jamais une inscription
set local essai.panne = 'oui';
set local role authenticated; select pg_temp.moi(5);
select public.create_company_and_become_admin('Élec Martin', 'Électricien');
reset role; set local essai.panne = 'non';
select pg_temp.ok(exists (select 1 from public.companies where name = 'Élec Martin' and status = 'pending') and (select role = 'admin' and company_id is not null from public.profiles where id = pg_temp.u(5)), 'envoi en panne : l''inscription passe quand même');
select pg_temp.ok((select count(*) = 3 and count(*) filter (where status = 'pending') = 3 from pg_temp.alertes(1)), 'et l''alerte reste en attente');
-- ... et le passage des 5 minutes la rattrape, dimanche compris
select public.reminders_tick((date_trunc('week', now() at time zone 'Europe/Paris') + interval '6 days 10 hours') at time zone 'Europe/Paris');   -- dimanche, 10 h
select pg_temp.ok((select count(*) = 3 from appels), 'un dimanche, ce qui attend part quand même');
select pg_temp.ok(not exists (select 1 from public.reminder_log where kind <> 'signup'), 'mais aucun rappel de chantier le dimanche');
-- un nom interminable ne casse rien
set local role authenticated; select pg_temp.moi(6);
select public.create_company_and_become_admin(repeat('Très longue entreprise ', 5), repeat('métier ', 8));
reset role;
select pg_temp.ok((select max(char_length(body)) <= 200 from pg_temp.alertes(1)), 'texte borné : ' || (select max(char_length(body)) from pg_temp.alertes(1)));

-- une avalanche d'inscriptions ne fait pas sonner le téléphone sans fin
insert into public.reminder_log (user_id, kind, day, title, body, url, ref) select pg_temp.u(1), 'signup', current_date, 'x', 'avalanche', 'dashboard', gen_random_uuid() from generate_series(1, 16);
set local role authenticated; select pg_temp.moi(8);
select public.create_company_and_become_admin('Vingt et unième', null);
reset role;
select pg_temp.ok(exists (select 1 from public.companies where name = 'Vingt et unième') and not exists (select 1 from pg_temp.alertes(1) where body like 'Vingt et unième%'), 'au-delà de 20 alertes dans l''heure : l''inscription passe, sans alerte de plus');
delete from public.reminder_log where body = 'avalanche';

-- le super-admin peut brancher son téléphone ; quelqu'un sans entreprise, non
set local role authenticated; select pg_temp.moi(1);
select public.push_subscribe('https://fcm.googleapis.com/fcm/send/essai-super', repeat('A', 87), repeat('B', 22), 'iPhone');
select pg_temp.ok((public.my_reminders('https://fcm.googleapis.com/fcm/send/essai-super')->>'this_device')::boolean, 'super-admin : appareil enregistré');
select pg_temp.ok((select json_array_length(public.my_reminders(null)->'recent') = 4), 'il retrouve ses dernières alertes');
select pg_temp.moi(7); select public.push_subscribe('https://fcm.googleapis.com/fcm/send/essai-patron', repeat('A', 87), repeat('B', 22), 'Android');
select pg_temp.ok((public.my_reminders(null)->>'devices')::int = 1 and json_array_length(public.my_reminders(null)->'recent') = 0, 'un patron garde ses rappels, et ne voit pas les alertes du super-admin');
select pg_temp.moi(3);
select pg_temp.refus($$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/essai-x', repeat('A', 87), repeat('B', 22), 'x')$$, 'entreprise pas encore validée : pas d''appareil');
select pg_temp.refus($$select public.my_reminders(null)$$, 'ni de rappels');
select pg_temp.refus($$select public.push_flush()$$, 'personne ne déclenche un envoi depuis l''appli');
select pg_temp.refus($$select public.notify_signup()$$, 'ni une fausse alerte');
select pg_temp.refus($$insert into public.reminder_log (user_id, kind, day, title, body, url) values ('00000000-0000-0000-0000-000000000001', 'signup', current_date, 'x', 'x', 'dashboard')$$, 'ni n''écrit dans les alertes');
reset role;
select pg_temp.ok(json_array_length(public.push_test_targets(pg_temp.u(1))) = 1, 'essai de notification : possible pour le super-admin');
select pg_temp.refus($$select public.push_test_targets('00000000-0000-0000-0000-000000000002')$$, 'pas pour un super-admin suspendu');
select pg_temp.refus($$select public.push_test_targets('00000000-0000-0000-0000-000000000003')$$, 'ni pour une entreprise en attente');
-- la remise au téléphone prend les alertes avec l'appareil du super-admin
select pg_temp.ok((select count(*) = 4 and bool_and(x->>'endpoint' like '%essai-super' and x->>'kind' = 'signup') from json_array_elements(public.push_outbox()) x), 'les 4 alertes partent vers son appareil, et seulement le sien');
-- les rappels de chantier restent : un par jour et par sorte
insert into public.reminder_log (user_id, kind, day, title, body, url) values (pg_temp.u(7), 'morning', current_date, 'a', 'b', 'dashboard');
select pg_temp.refus($$insert into public.reminder_log (user_id, kind, day, title, body, url) values ('00000000-0000-0000-0000-000000000007', 'morning', current_date, 'a', 'b', 'dashboard')$$, 'un seul rappel du matin par jour');
select pg_temp.refus($$insert into public.reminder_log (user_id, kind, day, title, body, url) values ('00000000-0000-0000-0000-000000000007', 'autre', current_date, 'a', 'b', 'dashboard')$$, 'sorte inconnue refusée');

select 'RATÉ ' || quoi from r where not ok;
select count(*) || ' contrôles, ' || count(*) filter (where not ok) || ' raté(s)' from r;
rollback;
