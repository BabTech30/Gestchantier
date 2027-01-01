-- Contrôles de sql/026_lien_intervenant.sql, sur une base de test (jamais en ligne) : psql -v ON_ERROR_STOP=1 -f tests/lien.sql
\set QUIET on
\t on
begin;
create temp table r (n serial, ok boolean, quoi text); grant all on r to public; grant usage on sequence r_n_seq to public;
create function pg_temp.ok(boolean, text) returns void language sql as $$ insert into r (ok, quoi) values (coalesce($1, false), $2) $$;
create function pg_temp.moi(int) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || $1, true) $$;
create function pg_temp.refus(q text, quoi text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then insert into r (ok, quoi) values (true, quoi || ' (' || sqlerrm || ')'); return; end;
  insert into r (ok, quoi) values (false, quoi); end $$;
-- w : un geste ; j : des jours à partir d'aujourd'hui ('1,2' ou '1m,1a') ; rev : ce qu'on voit
create function pg_temp.w(variadic jsonb[]) returns jsonb language sql as $$ select public.write_passages(gen_random_uuid(), to_jsonb($1)) $$;
create function pg_temp.j(text) returns jsonb language sql as $$ select coalesce(jsonb_agg(jsonb_build_object('d', current_date + rtrim(x, 'ma')::int, 's', case right(x, 1) when 'm' then 'matin' when 'a' then 'aprem' else 'jour' end)), '[]') from unnest(string_to_array(nullif($1, ''), ',')) x $$;
create function pg_temp.rev(uuid) returns bigint language sql security definer as $$ select rev from public.passages where id = $1 $$;
create function pg_temp.etat(uuid) returns text language sql security definer as $$ select state from public.passages where id = $1 $$;
create function pg_temp.jours(uuid) returns text language sql security definer as $$ select string_agg((day - current_date) || left(replace(slot, 'jour', ''), 1), ',' order by day) from public.assignments where passage_id = $1 $$;
create function pg_temp.p(int) returns uuid language sql as $$ select ('a0000000-0000-0000-0000-0000000000' || lpad($1::text, 2, '0'))::uuid $$;
create function pg_temp.t(int) returns uuid language sql as $$ select ('b0000000-0000-0000-0000-0000000000' || lpad($1::text, 2, '0'))::uuid $$;
create function pg_temp.ch(int) returns uuid language sql as $$ select ('20000000-0000-0000-0000-00000000000' || $1)::uuid $$;
create function pg_temp.u(int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || $1)::uuid $$;
create function pg_temp.c(int) returns uuid language sql as $$ select ('c0000000-0000-0000-0000-00000000000' || $1)::uuid $$;
create function pg_temp.dit(p int, a text, o uuid[] default null, l boolean default false) returns jsonb language sql as $$ select public.review_passage(gen_random_uuid(), pg_temp.p(p), pg_temp.rev(pg_temp.p(p)), a, o, l) $$;
create function pg_temp.neuf(p int, ch int, qui jsonb, jours text, plus jsonb default '{}') returns jsonb language sql as $$ select jsonb_build_object('id', pg_temp.p(p), 'seen', null, 'project_id', pg_temp.ch(ch), 'days', pg_temp.j(jours)) || qui || plus $$;
create function pg_temp.maj(p int, jours text, plus jsonb default '{}') returns jsonb language sql as $$ select jsonb_build_object('id', pg_temp.p(p), 'seen', pg_temp.rev(pg_temp.p(p)), 'days', pg_temp.j(jours)) || plus $$;
create function pg_temp.gars(int) returns jsonb language sql as $$ select jsonb_build_object('user_id', pg_temp.u($1)) $$;
create function pg_temp.st(int) returns jsonb language sql as $$ select jsonb_build_object('contractor_id', pg_temp.c($1)) $$;

insert into auth.users (id, email) select pg_temp.u(i), 'u' || i || '@test.example' from generate_series(1, 5) i;
insert into public.companies (id, name, status, plan) values ('10000000-0000-0000-0000-000000000001', 'A', 'active', 'equipe'), ('10000000-0000-0000-0000-000000000002', 'B', 'active', 'equipe');
insert into public.profiles (id, email, company_id, role, status)
  select pg_temp.u(i), 'u' || i || '@test.example', ('10000000-0000-0000-0000-00000000000' || c)::uuid, ro, 'active'
  from (values (1, 1, 'admin'), (2, 1, 'chef'), (3, 1, 'ouvrier'), (4, 2, 'admin'), (5, 1, 'ouvrier')) x(i, c, ro)
  on conflict (id) do update set company_id = excluded.company_id, role = excluded.role, status = excluded.status;
insert into public.projects (id, company_id, name, status) select pg_temp.ch(i), ('10000000-0000-0000-0000-00000000000' || c)::uuid, 'P' || i, st
  from (values (1, 1, 'en_cours'), (2, 1, 'en_cours'), (3, 2, 'en_cours'), (4, 1, 'termine')) x(i, c, st);
insert into public.contractors (id, company_id, name, trade) values (pg_temp.c(1), '10000000-0000-0000-0000-000000000001', 'Martin Élec', 'Électricité'), (pg_temp.c(2), '10000000-0000-0000-0000-000000000001', 'Plomb', null), (pg_temp.c(3), '10000000-0000-0000-0000-000000000002', 'Autre', null);
set local role authenticated; select pg_temp.moi(1);

-- lui : la fonction serveur, sans personne de connecté
create function pg_temp.lui() returns void language sql as $$ select set_config('request.jwt.claim.sub', '', true) $$;
create function pg_temp.ph(int) returns uuid language sql as $$ select ('d0000000-0000-0000-0000-0000000000' || lpad($1::text, 2, '0'))::uuid $$;
insert into public.todos (id, company_id, project_id, title) select pg_temp.t(i), '10000000-0000-0000-0000-000000000001', pg_temp.ch(1), 'T' || i from generate_series(1, 6) i;
select pg_temp.ok((pg_temp.w(pg_temp.neuf(1, 1, pg_temp.st(1), '-1,0', jsonb_build_object('take', jsonb_build_array(pg_temp.t(1), pg_temp.t(2)))),
                             pg_temp.neuf(2, 2, pg_temp.st(1), ''), pg_temp.neuf(3, 1, pg_temp.st(2), '1'), pg_temp.neuf(4, 1, pg_temp.gars(3), '1')) ->> 'ok')::boolean, 'quatre passages posés');
update public.projects set address = '12 rue des Lilas', zip_code = '34000', city = 'Montpellier' where id = pg_temp.ch(1);
update public.project_contractors set price_ht = 4321, notes = 'SECRET-NOTE', role = 'SECRET-ROLE' where contractor_id = pg_temp.c(1);

select (public.add_steps(pg_temp.ch(1), '[{"name": "Électricité", "weight": 2}]'))[1] as partie \gset
update public.todos set step_id = :'partie' where id in (pg_temp.t(1), pg_temp.t(2));
-- créer, relire, régler le numéro
select pg_temp.ok(public.contractor_link(pg_temp.c(1)) is null, 'pas encore de lien');
select public.contractor_link(pg_temp.c(1), true, '06 12 34 56 78') ->> 'token' as k1 \gset
select pg_temp.ok(:'k1' ~ '^[0-9a-f]{40}$' and public.contractor_link(pg_temp.c(1)) ->> 'token' = :'k1', 'un lien, toujours le même');
select pg_temp.ok(public.contractor_link(pg_temp.c(1), true, '') ->> 'token' = :'k1' and public.contractor_link(pg_temp.c(1)) ->> 'phone' is null, 'renvoyer garde le lien, le numéro peut être vidé');
select public.contractor_link(pg_temp.c(1), true, '06 12 34 56 78') is not null as x \gset
select pg_temp.refus($$select public.contractor_link('c0000000-0000-0000-0000-000000000001', true, 'javascript:alert(1)')$$, 'numéro farfelu refusé');
select pg_temp.refus($$select public.contractor_link('c0000000-0000-0000-0000-000000000003', true)$$, 'intervenant d''une autre entreprise refusé');
select pg_temp.moi(2); select pg_temp.ok(public.contractor_link(pg_temp.c(2), true) is not null, 'un chef peut aussi');
select pg_temp.moi(3); select pg_temp.refus($$select public.contractor_link('c0000000-0000-0000-0000-000000000001')$$, 'un compagnon ne lit pas le lien');
select pg_temp.refus($$select public.cut_contractor_link('c0000000-0000-0000-0000-000000000001')$$, 'un compagnon ne coupe pas le lien');
select pg_temp.moi(4); select pg_temp.refus($$select public.contractor_link('c0000000-0000-0000-0000-000000000001')$$, 'une autre entreprise ne lit pas le lien');
select pg_temp.refus($$select public.cut_contractor_link('c0000000-0000-0000-0000-000000000001')$$, 'une autre entreprise ne le coupe pas');
select public.contractor_link(pg_temp.c(3), true) ->> 'token' as k3 \gset
select pg_temp.moi(1);
select pg_temp.refus('select * from private.contractor_links', 'la table des liens est fermée');
select pg_temp.refus('select * from private.contractor_events', 'la table des envois est fermée');
select pg_temp.refus(format('select public.ext_open(%L)', :'k1'), 'un compte ne peut pas appeler la page');
select pg_temp.refus(format('select public.ext_report(%L, %L, %L)', :'k1', pg_temp.p(1), 'fini'), 'ni répondre à sa place');
reset role; set local role anon; select pg_temp.lui();
select pg_temp.refus(format('select public.ext_open(%L)', :'k1'), 'un visiteur sans compte non plus');
select pg_temp.refus($$select public.contractor_link('c0000000-0000-0000-0000-000000000001')$$, 'un visiteur ne lit pas le lien');

-- ce qu'il voit
reset role; set local role service_role; select pg_temp.lui();
select public.ext_open(:'k1') as x \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and jsonb_array_length(:'x'::jsonb -> 'passages') = 2, 'il voit ses deux passages, pas ceux des autres');
select pg_temp.ok(:'x'::jsonb #>> '{passages,0,address}' = '12 rue des Lilas, 34000 Montpellier' and jsonb_array_length(:'x'::jsonb #> '{passages,0,tasks}') = 2 and jsonb_array_length(:'x'::jsonb #> '{passages,0,days}') = 2, 'adresse, tâches, jours');
select pg_temp.ok(:'x' !~ '4321|SECRET|price|rate|email|client', 'ni prix, ni notes, ni rôle, ni client');
select pg_temp.ok(:'x'::jsonb ->> 'phone' = '06 12 34 56 78' and :'x'::jsonb ->> 'name' = 'Martin Élec' and :'x'::jsonb ->> 'company' = 'A', 'le numéro, son nom, l''entreprise');
select pg_temp.ok(public.ext_open(repeat('0', 40)) ->> 'why' = 'lien' and public.ext_open(null) ->> 'why' = 'lien' and public.ext_open('') ->> 'why' = 'lien', 'lien inconnu : rien');
select pg_temp.ok(jsonb_array_length(public.ext_open(:'k3') -> 'passages') = 0, 'un autre lien : rien de cette entreprise');

-- photos
select public.ext_photo_start(:'k1', pg_temp.p(1), pg_temp.ph(1)) as x \gset
select pg_temp.ok(:'x'::jsonb ->> 'path' = '10000000-0000-0000-0000-000000000001/' || pg_temp.ch(1) || '/' || pg_temp.ph(1) || '.jpg' and not (:'x'::jsonb ->> 'saved')::boolean, 'photo : place réservée dans le dossier du chantier');
select pg_temp.ok((public.ext_open(:'k1') #>> '{passages,0,photos}')::int = 0, 'pas comptée tant qu''elle n''est pas arrivée');
select pg_temp.ok(public.ext_photo_start(:'k1', pg_temp.p(1), pg_temp.ph(1)) = :'x'::jsonb, 'même photo renvoyée : même place');
select pg_temp.ok((public.ext_photo_save(:'k1', pg_temp.p(1), pg_temp.ph(1), :'x'::jsonb ->> 'path', ' Tableau posé ') ->> 'ok')::boolean and (public.ext_photo_save(:'k1', pg_temp.p(1), pg_temp.ph(1), :'x'::jsonb ->> 'path') ->> 'ok')::boolean, 'photo enregistrée, même deux fois');
select pg_temp.ok((public.ext_photo_start(:'k1', pg_temp.p(1), pg_temp.ph(1)) ->> 'saved')::boolean, 'déjà là : rien à renvoyer');
select pg_temp.ok(public.ext_photo_save(:'k1', pg_temp.p(1), pg_temp.ph(2), 'x') ->> 'why' = 'passage', 'pas de photo sans réservation');
select pg_temp.ok(public.ext_photo_start(:'k1', pg_temp.p(3), pg_temp.ph(3)) ->> 'why' = 'passage' and public.ext_photo_start(:'k1', pg_temp.p(4), pg_temp.ph(3)) ->> 'why' = 'passage', 'pas de photo sur le passage d''un autre, ni de l''équipe');
select pg_temp.ok(public.ext_photo_start(:'k3', pg_temp.p(1), pg_temp.ph(1)) ->> 'why' = 'passage' and public.ext_photo_start(:'k1', pg_temp.p(2), pg_temp.ph(1)) ->> 'why' = 'passage', 'un numéro de photo déjà pris ne se détourne pas');
select pg_temp.ok(public.ext_photo_start(:'k1', pg_temp.p(1), pg_temp.ph(1)) ->> 'path' = :'x'::jsonb ->> 'path' and (public.ext_photo_save(:'k1', pg_temp.p(1), pg_temp.ph(1), :'x'::jsonb ->> 'path', 'Tableau posé, fuite ici') ->> 'ok')::boolean, 'renvoyée avec un mot en plus');
select pg_temp.ok((select content = 'Tableau posé, fuite ici' from public.project_notes where photo_path = :'x'::jsonb ->> 'path'), 'le dernier mot est gardé');
select public.ext_photo_save(:'k1', pg_temp.p(1), pg_temp.ph(1), :'x'::jsonb ->> 'path', 'Tableau posé') as y \gset
-- la photo d'un autre, du même nom : jamais écrasée, jamais réécrite
reset role; insert into public.project_notes (company_id, project_id, content, photo_path, author_id) values ('10000000-0000-0000-0000-000000000001', pg_temp.ch(2), 'AU PATRON', '10000000-0000-0000-0000-000000000001/' || pg_temp.ch(2) || '/' || pg_temp.ph(5) || '.jpg', pg_temp.u(1));
set local role service_role; select pg_temp.lui();
select pg_temp.ok(public.ext_photo_start(:'k1', pg_temp.p(2), pg_temp.ph(5)) ->> 'why' = 'passage', 'le nom d''une photo de l''équipe est refusé');
select public.ext_photo_save(:'k1', pg_temp.p(2), pg_temp.ph(5), '10000000-0000-0000-0000-000000000001/' || pg_temp.ch(2) || '/' || pg_temp.ph(5) || '.jpg', 'PIRATE') as y \gset
select pg_temp.ok(exists (select 1 from public.project_notes where content = 'AU PATRON') and not exists (select 1 from public.project_notes where content = 'PIRATE'), 'et son texte ne change pas');
-- le passage retiré puis remis : la photo déjà arrivée est reconnue, et un refus ne fait jamais effacer son fichier
savepoint a; reset role; delete from private.contractor_events where photo = pg_temp.ph(1); set local role service_role;
select pg_temp.ok((public.ext_photo_start(:'k1', pg_temp.p(1), pg_temp.ph(1)) ->> 'saved')::boolean, 'passage retiré puis remis : la photo est reconnue');
select pg_temp.ok((public.ext_photo_save('0000000000000000000000000000000000000000', pg_temp.p(1), pg_temp.ph(1), :'x'::jsonb ->> 'path', 'x') ->> 'ok')::boolean, 'lien coupé pendant le renvoi : son fichier reste');
rollback to a;
select pg_temp.ok((select count(*) = 1 and bool_and(content = 'Tableau posé' and author_id is null and author_label = 'Martin Élec · intervenant') from public.project_notes where project_id = pg_temp.ch(1)), 'le journal a la photo, une fois, signée');

-- j'ai fini
reset role; set local role authenticated; select pg_temp.moi(1); select pg_temp.rev(pg_temp.p(1)) as vu \gset
select coalesce((select percent from public.project_progress where project_id = pg_temp.ch(1)), 0) as avant \gset
reset role; set local role service_role; select pg_temp.lui();
select pg_temp.ok((public.ext_report(:'k1', pg_temp.p(1), 'fini', 'Reste le disjoncteur à étiqueter') ->> 'ok')::boolean and (public.ext_report(:'k1', pg_temp.p(1), 'fini') ->> 'ok')::boolean and pg_temp.etat(pg_temp.p(1)) = 'fini', 'j''ai fini, même touché deux fois');
select pg_temp.ok((select count(*) = 1 from public.project_notes where content = 'J''ai fini. Reste le disjoncteur à étiqueter'), 'son mot est au journal, une fois');
select public.ext_report(:'k1', pg_temp.p(1), 'fini', 'Couper l''eau') as y \gset
select pg_temp.ok((select count(*) = 1 and bool_and(content = 'J''ai fini. Couper l''eau') from public.project_notes where content like 'J''ai fini%'), 'un mot changé après une coupure : le dernier est gardé');
-- une tâche cochée puis décochée par l'équipe ne perd pas sa réponse
reset role; set local role authenticated; select pg_temp.moi(1);
select public.set_todo_done(pg_temp.t(1), true), public.set_todo_done(pg_temp.t(1), false) \gset y_
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'fini', 'cocher puis décocher : toujours à vérifier');
select public.set_todo_done(pg_temp.t(1), true), public.set_todo_done(pg_temp.t(2), true) \gset y_
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'verifie', 'tout coché par le patron : vérifié');
select public.set_todo_done(pg_temp.t(2), false), public.set_todo_done(pg_temp.t(1), false) \gset y_
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'fini', 'il se ravise : de nouveau à vérifier');
reset role; set local role service_role; select pg_temp.lui();
select pg_temp.ok((select bool_and(not done) from public.todos where passage_id = pg_temp.p(1)) and coalesce((select percent from public.project_progress where project_id = pg_temp.ch(1)), 0) = :avant, 'rien n''est coché, le chantier n''a pas bougé');
select pg_temp.ok((public.ext_open(:'k1') #>> '{passages,0,mine}')::boolean, 'il peut se reprendre');
select pg_temp.ok(pg_temp.rev(pg_temp.p(1)) <> :vu, 'le planning ouvert chez le patron sait que ça a changé');
select pg_temp.ok((public.ext_report(:'k1', pg_temp.p(1), 'annuler') ->> 'ok')::boolean and (public.ext_report(:'k1', pg_temp.p(1), 'annuler') ->> 'ok')::boolean and pg_temp.etat(pg_temp.p(1)) = 'prevu', 'je me suis trompé : tout revient');
select pg_temp.ok(not exists (select 1 from public.project_notes where content like 'J''ai fini%'), 'et sa ligne quitte le journal');
select pg_temp.ok(public.ext_report(:'k1', pg_temp.p(3), 'fini') ->> 'why' = 'passage' and public.ext_report(:'k3', pg_temp.p(1), 'fini') ->> 'why' = 'passage', 'pas de réponse pour un autre');
select public.ext_report(:'k1', pg_temp.p(1), 'fini') as x \gset
-- le patron : décaler garde son « J'ai fini » ; donner du travail en plus le remet prévu
reset role; set local role authenticated; select pg_temp.moi(1);
select pg_temp.w(pg_temp.maj(1, '-1,0,2')) as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'fini', 'changer ses jours ne perd pas son « J''ai fini »');
select pg_temp.w(pg_temp.maj(1, '-1,0', jsonb_build_object('take', jsonb_build_array(pg_temp.t(3))))) as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'prevu', 'une tâche en plus : il n''a pas fini');
select pg_temp.w(pg_temp.maj(1, '-1,0', jsonb_build_object('free', jsonb_build_array(jsonb_build_object('id', pg_temp.t(3))), 'state', 'fini'))) as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'fini', 'annuler cet ajout : il a de nouveau fini');
reset role; set local role service_role; select pg_temp.lui();
select pg_temp.ok((public.ext_open(:'k1') #>> '{passages,0,mine}')::boolean, 'et c''est toujours sa réponse : il peut se reprendre');
reset role; set local role authenticated; select pg_temp.moi(1);
select pg_temp.w(pg_temp.maj(1, '-1,0', '{"state": "prevu"}')) as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'prevu', 'il en reste : prévu');
reset role; set local role service_role; select pg_temp.lui(); select public.ext_report(:'k1', pg_temp.p(1), 'fini') as x \gset
-- valider, se raviser
reset role; set local role authenticated; select pg_temp.moi(1);
select pg_temp.dit(1, 'ok') as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'verifie' and (select bool_and(done) from public.todos where passage_id = pg_temp.p(1)) and (select percent from public.project_progress where project_id = pg_temp.ch(1)) > :avant, 'C''est bon : tout est coché et le chantier avance');
select pg_temp.dit(1, 'annuler') as x \gset
reset role; set local role service_role; select pg_temp.lui();
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'fini' and (public.ext_open(:'k1') #>> '{passages,0,mine}')::boolean, 'annulé : de nouveau à vérifier, et c''est toujours le sien');
-- « Il en reste » sur un passage vérifié : prévu, même s'il avait dit « J'ai fini » ; annuler revient
savepoint b; reset role; set local role authenticated; select pg_temp.moi(1);
select pg_temp.dit(1, 'ok') as x \gset
select pg_temp.dit(1, 'reprendre', array[pg_temp.t(1)]) as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'prevu', 'il en reste : prévu, pas « à vérifier »');
select pg_temp.dit(1, 'annuler') as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'verifie', 'annulé : vérifié');
rollback to b;
-- le patron coche tout à la main
reset role; set local role authenticated; select pg_temp.moi(1);
select public.set_todo_done(pg_temp.t(1), true), public.set_todo_done(pg_temp.t(2), true) \gset y_
select pg_temp.ok(pg_temp.etat(pg_temp.p(1)) = 'verifie', 'le patron coche la dernière tâche : vérifié');
reset role; set local role service_role; select pg_temp.lui();
select public.ext_open(:'k1') as x \gset
select pg_temp.ok(:'x'::jsonb #>> '{passages,0,state}' = 'verifie' and not (:'x'::jsonb #> '{passages,0}') ? 'address' and not (:'x'::jsonb #> '{passages,0}') ? 'tasks', 'vérifié : affiché, sans adresse ni tâches');
select pg_temp.ok(public.ext_report(:'k1', pg_temp.p(1), 'annuler') ->> 'why' = 'passage' and public.ext_photo_start(:'k1', pg_temp.p(1), pg_temp.ph(9)) ->> 'why' = 'passage', 'vérifié : plus rien à envoyer');
-- un compagnon dit fini : l'intervenant ne peut pas l'annuler
reset role; set local role authenticated; select pg_temp.moi(1);
select pg_temp.w(pg_temp.maj(2, '0', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(20), 'title', 'Prises'))))) as x \gset
update public.todos set assigned_to = null where id = pg_temp.t(20);
select pg_temp.ok((select passage_id = pg_temp.p(2) from public.todos where id = pg_temp.t(20)), 'une tâche sur le deuxième passage');
reset role; update public.passages set state = 'fini', reported_at = now() - interval '1 hour', reported_by = pg_temp.u(3) where id = pg_temp.p(2);
set local role service_role; select pg_temp.lui();
select pg_temp.ok(public.ext_report(:'k1', pg_temp.p(2), 'annuler') ->> 'why' = 'passage' and pg_temp.etat(pg_temp.p(2)) = 'fini', 'noté par l''équipe : pas à lui de l''annuler');

-- ... mais son mot n'est jamais perdu, et il peut alors se reprendre
select public.ext_report(:'k1', pg_temp.p(2), 'fini', 'Fuite sous l''évier') as x \gset
select pg_temp.ok(exists (select 1 from public.project_notes where content = 'J''ai fini. Fuite sous l''évier') and pg_temp.etat(pg_temp.p(2)) = 'fini', 'déjà noté fini : son mot arrive quand même');
reset role; update public.todos set done = true where id = pg_temp.t(20); update public.passages set state = 'fini' where id = pg_temp.p(2); set local role service_role; select pg_temp.lui();
select pg_temp.ok((public.ext_report(:'k1', pg_temp.p(2), 'annuler') ->> 'ok')::boolean and pg_temp.etat(pg_temp.p(2)) = 'fini' and not (select x -> 'mine' = 'true' from jsonb_array_elements(public.ext_open(:'k1') -> 'passages') x where x ->> 'id' = pg_temp.p(2)::text), 'il se reprend, mais l''équipe a tout coché : toujours à vérifier');

-- la fiche ouverte du patron doit savoir qu'on a décoché, et la ligne n'est plus « terminée »
reset role; select pg_temp.lui(); update public.todos set done = true where id = pg_temp.t(20); update public.passages set state = 'prevu', reported_at = null, reported_by = null where id = pg_temp.p(2); delete from private.contractor_events where passage_id = pg_temp.p(2) and kind <> 'photo';
update public.project_contractors set status = 'termine' where id = (select line_id from public.passages where id = pg_temp.p(2));
set local role service_role; select public.ext_report(:'k1', pg_temp.p(2), 'fini') as x \gset
select pg_temp.rev(pg_temp.p(2)) as vu \gset
reset role; set local role authenticated; select pg_temp.moi(1); select public.set_todo_done(pg_temp.t(20), false) \gset y_
select pg_temp.ok(pg_temp.rev(pg_temp.p(2)) <> :vu and pg_temp.etat(pg_temp.p(2)) = 'fini', 'décoché : la fiche ouverte du patron n''est plus à jour');
reset role; select pg_temp.ok((select status from public.project_contractors where id = (select line_id from public.passages where id = pg_temp.p(2))) = 'en_cours', 'et sa ligne n''est plus terminée');
-- refusé, puis fini par l'équipe : son vieux « J'ai fini » ne ressort pas en annulant autre chose
set local role authenticated; select pg_temp.moi(1); select pg_temp.w(pg_temp.maj(2, '0', '{"state": "prevu"}')) as x \gset
select pg_temp.moi(3); select public.set_todo_done(pg_temp.t(20), true) \gset y_
select pg_temp.moi(1); select pg_temp.w(pg_temp.maj(2, '0', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(21), 'title', 'En plus'))))) as x \gset
select pg_temp.w(pg_temp.maj(2, '0', jsonb_build_object('state', 'fini', 'drop', jsonb_build_array(jsonb_build_object('id', pg_temp.t(21), 'at', now() + interval '1 hour'))))) as x \gset
reset role; select pg_temp.ok(pg_temp.etat(pg_temp.p(2)) = 'fini' and (select reported_at is null from public.passages where id = pg_temp.p(2)), 'un vieux « J''ai fini » refusé ne ressort pas');
-- déjà noté fini par l'équipe : sa réponse est retenue même sans mot, une seule fois
set local role service_role; select pg_temp.lui(); select public.ext_report(:'k1', pg_temp.p(2), 'fini') as x, public.ext_report(:'k1', pg_temp.p(2), 'fini') as y \gset
reset role; select pg_temp.ok((select count(*) from private.contractor_events e join public.passages v on v.id = e.passage_id and v.reported_at = e.at where v.id = pg_temp.p(2) and e.kind = 'fini') >= 1, 'sa réponse sans mot est retenue');

-- signer à la place d'un intervenant
reset role; set local role authenticated; select pg_temp.moi(3);
insert into public.project_notes (company_id, project_id, content, author_label) values ('10000000-0000-0000-0000-000000000001', pg_temp.ch(1), 'FAUX', 'Martin Élec · intervenant');
select pg_temp.ok((select author_label is null and author_id = pg_temp.u(3) from public.project_notes where content = 'FAUX'), 'personne ne signe à sa place');

-- les limites
reset role; update public.todos set done = false where id = pg_temp.t(20); update public.passages set state = 'prevu' where id = pg_temp.p(2);
set local role service_role; select pg_temp.lui();
select pg_temp.ok((select count(*) filter (where (x ->> 'ok')::boolean) = 59 and count(*) filter (where x ->> 'why' = 'limite') = 11 from (select public.ext_photo_start(:'k1', pg_temp.p(2), gen_random_uuid()) as x from generate_series(1, 70)) y), '60 photos par jour, pas une de plus');
reset role; update private.contractor_events set at = now() - interval '2 days' where kind = 'photo';
set local role service_role;
select pg_temp.ok((public.ext_photo_start(:'k1', pg_temp.p(2), gen_random_uuid()) ->> 'ok')::boolean and public.ext_photo_start(:'k1', pg_temp.p(2), gen_random_uuid()) ->> 'why' = 'plein', '60 par passage en tout');
select pg_temp.ok((select count(*) filter (where x ->> 'why' = 'limite') > 0 from (select public.ext_report(:'k1', pg_temp.p(2), case when i % 2 = 1 then 'fini' else 'annuler' end) as x from generate_series(1, 40) i) y), 'les allers-retours ont une limite');

-- quand ça s'arrête
reset role; select pg_temp.lui(); update public.passages set state = 'prevu', reported_at = null where id = pg_temp.p(2);
update public.assignments set day = current_date - 29 where passage_id = pg_temp.p(2);
select pg_temp.ok((public.ext_open(:'k1') -> 'passages') @> jsonb_build_array(jsonb_build_object('id', pg_temp.p(2), 'site', 'P2')), 'dernier jour il y a 29 jours : encore là');
update public.assignments set day = current_date - 32 where passage_id = pg_temp.p(2);
select pg_temp.ok(not (public.ext_open(:'k1') -> 'passages') @> jsonb_build_array(jsonb_build_object('id', pg_temp.p(2))) and public.ext_report(:'k1', pg_temp.p(2), 'fini') ->> 'why' = 'passage', 'au-delà de 30 jours : fini');
update public.assignments set day = current_date where passage_id = pg_temp.p(2); update public.projects set status = 'termine' where id = pg_temp.ch(2);
select pg_temp.ok(not (public.ext_open(:'k1') -> 'passages') @> jsonb_build_array(jsonb_build_object('id', pg_temp.p(2))), 'chantier terminé : plus rien');
update public.companies set status = 'suspended' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.ok(public.ext_open(:'k1') ->> 'why' = 'lien', 'entreprise suspendue : plus rien');
update public.companies set status = 'active', plan = 'gratuit' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.ok((public.ext_open(:'k1') ->> 'ok')::boolean, 'offre finie : son lien tient, pour finir ce qui est posé');
set local role authenticated; select pg_temp.moi(1);
select pg_temp.ok(public.contractor_link(pg_temp.c(1), true) ->> 'token' = :'k1', 'on peut le renvoyer');
select public.cut_contractor_link(pg_temp.c(1));
select pg_temp.refus($$select public.contractor_link('c0000000-0000-0000-0000-000000000001', true)$$, 'mais pas en refaire un sans l''offre');
reset role; select pg_temp.lui();
select pg_temp.ok(public.ext_open(:'k1') ->> 'why' = 'lien' and public.ext_report(:'k1', pg_temp.p(2), 'fini') ->> 'why' = 'lien' and public.ext_photo_start(:'k1', pg_temp.p(2), pg_temp.ph(8)) ->> 'why' = 'lien', 'coupé : plus rien ne passe');
update public.companies set plan = 'equipe' where id = '10000000-0000-0000-0000-000000000001';
set local role authenticated; select pg_temp.moi(1);
select pg_temp.ok(public.contractor_link(pg_temp.c(1), true) ->> 'token' <> :'k1', 'en refaire un donne une autre adresse');
delete from public.contractors where id = pg_temp.c(1);
reset role; select pg_temp.ok(not exists (select 1 from private.contractor_links where contractor_id = pg_temp.c(1)) and not exists (select 1 from private.contractor_events where contractor_id = pg_temp.c(1)) and exists (select 1 from public.project_notes where content = 'Tableau posé'), 'intervenant supprimé : son lien part, ses photos restent au journal');

select case when ok then 'ok   ' else 'RATÉ ' end || quoi from r where not ok order by n;
select count(*) || ' contrôles, ' || count(*) filter (where not ok) || ' raté(s)' from r;
rollback;
