-- Contrôles de sql/024_avancement.sql, sur une base de test (jamais en ligne) : psql -v ON_ERROR_STOP=1 -f tests/avancement.sql
\set QUIET on
\t on
begin;
create temp table r (n serial, ok boolean, quoi text); grant all on r to public; grant usage on sequence r_n_seq to public;
create function pg_temp.ok(boolean, text) returns void language sql as $$ insert into r (ok, quoi) values (coalesce($1, false), $2) $$;
create function pg_temp.moi(text) returns void language sql as $$ select set_config('request.jwt.claim.sub', $1, true) $$;
create function pg_temp.refus(q text, quoi text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then insert into r (ok, quoi) values (true, quoi || ' (' || sqlerrm || ')'); return; end;
  insert into r (ok, quoi) values (false, quoi); end $$;
create function pg_temp.pct(uuid) returns numeric language sql as $$ select round(percent, 1) from public.project_steps where id = $1 $$;
create function pg_temp.etage(uuid) returns int language sql as $$ select floor::int from public.project_progress where project_id = $1 $$;

insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || i)::uuid, 'u' || i || '@test.example' from generate_series(1, 4) i;
insert into public.companies (id, name, status, plan) values ('10000000-0000-0000-0000-000000000001', 'A', 'active', 'equipe'), ('10000000-0000-0000-0000-000000000002', 'B', 'active', 'equipe');
insert into public.profiles (id, email, company_id, role, status)
  select ('00000000-0000-0000-0000-00000000000' || i)::uuid, 'u' || i || '@test.example', ('10000000-0000-0000-0000-00000000000' || c)::uuid, ro, 'active'
  from (values (1, 1, 'admin'), (2, 1, 'chef'), (3, 1, 'ouvrier'), (4, 2, 'admin')) x(i, c, ro)
  on conflict (id) do update set company_id = excluded.company_id, role = excluded.role, status = excluded.status;
insert into public.projects (id, company_id, name, status) select ('20000000-0000-0000-0000-00000000000' || i)::uuid, ('10000000-0000-0000-0000-00000000000' || c)::uuid, 'P' || i, st
  from (values (1, 1, 'en_cours'), (2, 1, 'en_cours'), (3, 2, 'en_cours'), (4, 1, 'termine'), (5, 1, 'planifie')) x(i, c, st);
\set p1 '''20000000-0000-0000-0000-000000000001'''
\set p2 '''20000000-0000-0000-0000-000000000002'''
\set p5 '''20000000-0000-0000-0000-000000000005'''
set local role authenticated; select pg_temp.moi('00000000-0000-0000-0000-000000000001');

-- des travaux, le total selon leur taille
select public.add_steps(:p1, '[{"name":"Démolition","weight":1,"percent":100},{"name":"Cloisons","weight":4,"percent":50},{"name":"Peinture"}]') as ids \gset
select (:'ids'::uuid[])[1] as demo, (:'ids'::uuid[])[2] as clo, (:'ids'::uuid[])[3] as pei \gset
select pg_temp.ok((select round(percent) = 43 and floor = 2 from public.project_progress where project_id = :p1), 'total 43 %, étage 2');
-- les coches
insert into public.todos (id, company_id, project_id, title, step_id, pushed) select ('30000000-0000-0000-0000-00000000000' || i)::uuid, '10000000-0000-0000-0000-000000000001', :p1, 'T' || i, :'pei', 55 from generate_series(1, 4) i;
select pg_temp.ok((select sum(pushed) = 0 from public.todos), 'un gain envoyé par l''appli est ignoré');
select public.set_todo_done('30000000-0000-0000-0000-000000000001', true); select pg_temp.ok(pg_temp.pct(:'pei') = 22.5, '1 coche sur 4 = 22,5');
select public.set_todo_done('30000000-0000-0000-0000-000000000001', false); select pg_temp.ok(pg_temp.pct(:'pei') = 0, 'décocher rend exactement le gain');
select public.set_todo_done(('30000000-0000-0000-0000-00000000000' || i)::uuid, true) from generate_series(1, 4) i; select pg_temp.ok(pg_temp.pct(:'pei') = 90, 'tout coché = 90, pas 100');
select public.set_todo_done('30000000-0000-0000-0000-000000000004', true); select pg_temp.ok(pg_temp.pct(:'pei') = 90, 'recocher ne compte pas deux fois');
-- à la main
select pg_temp.ok((public.set_progress(:p1, :'pei', 60, 90) ->> 'percent')::numeric = 60, 'réglé à 60');
reset role; update public.project_steps set set_at = clock_timestamp() + interval '1 second' where id = :'pei'; set local role authenticated;
select public.set_todo_done('30000000-0000-0000-0000-000000000004', false); select pg_temp.ok(pg_temp.pct(:'pei') = 60, 'un réglage plus récent que la coche est gardé');
select pg_temp.ok((public.set_progress(:p1, :'pei', 100, 90) ->> 'moved')::boolean and pg_temp.pct(:'pei') = 60, 'valeur changée entre-temps : rien n''est écrasé');
-- les étages
select public.set_progress(:p1, :'pei', 100, 60); select public.set_progress(:p1, :'clo', 100, 50); select pg_temp.ok(pg_temp.etage(:p1) = 6, 'tout fini = 6 étages');
select public.add_steps(:p1, '[{"name":"Sols","weight":4}]') as x \gset
select pg_temp.ok((select floor = 6 and round(percent) = 64 from public.project_progress where project_id = :p1), 'ajouter du travail ne fait pas redescendre');
select public.set_step_weight(:'clo', 1, 4) as x \gset
select pg_temp.ok(pg_temp.etage(:p1) = 6, 'changer une taille non plus');
select pg_temp.ok((public.set_step_weight(:'clo', 2, 4) ->> 'moved')::boolean, 'taille changée entre-temps : rien écrasé');
select public.set_step_weight(:'clo', 4, 1) as x \gset
select public.set_progress(:p1, :'clo', 50, 100) ->> 'floor' as f \gset
select pg_temp.ok(:f = 5, 'baisser : on perd seulement ce qui est vraiment perdu (' || :f || ')');
select pg_temp.ok((public.set_progress(:p1, :'clo', 100, 50, 6) ->> 'floor')::int = 6, 'annuler rend l''étage');
-- curseur unique
insert into public.todos (id, company_id, project_id, title, done, done_at) select ('40000000-0000-0000-0000-00000000000' || i)::uuid, '10000000-0000-0000-0000-000000000001', :p2, 'U' || i, i <= 3, case when i <= 3 then now() end from generate_series(1, 6) i;
select pg_temp.ok(not exists (select 1 from public.project_progress where project_id = :p2), 'personne n''a touché au curseur : ancienne règle');
select pg_temp.ok((public.set_progress(:p2, null, 20, null) ->> 'floor')::int = 1, 'premier réglage, même plus bas que les tâches');
select pg_temp.ok((public.set_progress(:p2, null, 20, null) ->> 'moved')::boolean, 'deux premiers réglages en même temps');
select public.set_todo_done('40000000-0000-0000-0000-000000000004', true);
select pg_temp.ok((select round(percent, 1) = 43.3 from public.project_steps where project_id = :p2 and whole), 'une coche pousse le curseur unique');
select public.add_steps(:p2, '[{"name":"Toit","percent":100}]') as x \gset
select pg_temp.ok((select floor = 6 from public.project_progress where project_id = :p2), 'découpé : tout fini');
select public.set_todo_done('40000000-0000-0000-0000-000000000005', true);
select pg_temp.ok((select round(percent, 1) = 43.3 from public.project_steps where project_id = :p2 and whole), 'tâche sans partie : ne pousse rien');
select public.drop_steps(:p2, (select array_agg(id) from public.project_steps where project_id = :p2)) as x \gset
select pg_temp.ok((:'x'::json ->> 'gone')::int = 1, 'retirer les parties laisse le curseur unique');
select pg_temp.ok((select round(percent, 1) = 43.3 and floor = 2 from public.project_progress where project_id = :p2), 'découpage annulé : le curseur unique revient');
select public.set_progress(:p2, null, null, (select percent from public.project_steps where project_id = :p2)); select pg_temp.ok(not exists (select 1 from public.project_progress where project_id = :p2), 'curseur unique annulé : retour aux tâches');
select public.add_steps(:p2, '[{"name":"Toit"}]') as x \gset
select pg_temp.ok((select floor = 5 and percent = 0 from public.project_progress where project_id = :p2), 'découper un chantier commencé garde ses étages');
-- peu de tâches : une coche ne finit pas une partie
select public.set_todo_done('40000000-0000-0000-0000-000000000006', true); -- sans partie : rien
insert into public.todos (id, company_id, project_id, title, step_id) select '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', :p2, 'Seule', id from public.project_steps where project_id = :p2 and not whole;
select public.set_todo_done('50000000-0000-0000-0000-000000000001', true); select pg_temp.ok((select percent = 30 from public.project_steps where project_id = :p2 and not whole), 'une seule tâche dans une partie : 30');
select public.set_todo_done('40000000-0000-0000-0000-000000000006', false);
insert into public.todos (id, company_id, project_id, title) values ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', :p5, 'Seule');
select public.set_progress(:p5, null, 30, null); select public.set_todo_done('50000000-0000-0000-0000-000000000002', true); select pg_temp.ok((select percent = 40 from public.project_steps where project_id = :p5), 'une seule tâche sur un chantier : un sixième');
select public.set_todo_done('50000000-0000-0000-0000-000000000002', false); select public.set_progress(:p5, null, null, 30); delete from public.todos where id::text like '5%';
-- défauts trouvés à la relecture : aller-retour sans perte d'étage, coche refaite, tâche partie ailleurs, annulation fidèle
reset role; insert into public.projects (id, company_id, name, status) select ('60000000-0000-0000-0000-00000000000' || i)::uuid, '10000000-0000-0000-0000-000000000001', 'R' || i, 'en_cours' from generate_series(1, 4) i; set local role authenticated;
\set r1 '''60000000-0000-0000-0000-000000000001'''
\set r2 '''60000000-0000-0000-0000-000000000002'''
\set r3 '''60000000-0000-0000-0000-000000000003'''
\set r4 '''60000000-0000-0000-0000-000000000004'''
select (public.add_steps(:r1, '[{"name":"A","weight":1,"percent":100}]'))[1] as x \gset
select (public.add_steps(:r1, '[{"name":"B","weight":4}]'))[1] as b \gset
insert into public.todos (id, company_id, project_id, title, step_id) values ('61000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', :r1, 'aller-retour', :'b');
select public.set_todo_done('61000000-0000-0000-0000-000000000001', i % 2 = 1) from generate_series(1, 6) i; select pg_temp.ok(pg_temp.etage(:r1) = 6, 'cocher puis décocher trois fois ne coûte aucun étage');
select public.set_step_weight(:'b', 1, 4) as x \gset
select public.set_progress(:r1, :'b', 50, 0) ->> 'was_at' as was \gset
select pg_temp.ok((public.set_progress(:r1, :'b', 0, 50, 6) ->> 'floor')::int = 6, 'régler puis annuler rend l''étage');
select (public.add_steps(:r2, '[{"name":"A","weight":1,"percent":100},{"name":"B","weight":4}]'))[1] as a \gset
select public.set_step_weight(:'a', 4, 1) as x \gset
select pg_temp.ok((:'x'::json ->> 'floor')::int = 3 and (public.set_step_weight(:'a', 1, 4, 1) ->> 'floor')::int = 1, 'annuler une taille rend l''étage d''avant');
select public.add_steps(:r2, '[{"name":"C","weight":4,"percent":100}]') as x \gset
select pg_temp.ok((public.drop_steps(:r2, (:'x'::uuid[]), 1) ->> 'floor')::int = 1, 'annuler un ajout aussi');
insert into public.todos (id, company_id, project_id, title) values ('61000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', :r3, 'une');
select public.set_progress(:r3, null, 0, null) as x \gset
select public.set_todo_done('61000000-0000-0000-0000-000000000003', true); update public.todos set project_id = null where id = '61000000-0000-0000-0000-000000000003'; select public.set_todo_done('61000000-0000-0000-0000-000000000003', false);
select pg_temp.ok((select percent = 0 from public.project_steps where project_id = :r3) and (select pushed = 0 and pushed_step is null from public.todos where id = '61000000-0000-0000-0000-000000000003'), 'décochée hors du chantier : le gain est rendu');
insert into public.todos (id, company_id, project_id, title) values ('61000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', :r4, 'une');
select public.set_progress(:r4, null, 0, null) as x \gset
reset role; update public.project_steps set set_at = now() - interval '1 hour' where project_id = :r4; set local role authenticated;
select public.set_todo_done('61000000-0000-0000-0000-000000000004', true); reset role; update public.todos set done_at = now() where id = '61000000-0000-0000-0000-000000000004'; set constraints all immediate; alter table public.todos disable trigger todos_move_progress; update public.todos set done_at = now() - interval '30 min' where id = '61000000-0000-0000-0000-000000000004'; set constraints all immediate; set constraints all deferred; alter table public.todos enable trigger todos_move_progress; set local role authenticated;
select public.set_todo_done('61000000-0000-0000-0000-000000000004', true); select pg_temp.ok((select done_at < now() - interval '20 min' from public.todos where id = '61000000-0000-0000-0000-000000000004'), 'recocher garde l''heure de la première coche');
select public.set_progress(:r4, null, 50, 15) ->> 'was_at' as was \gset
select public.set_progress(:r4, null, 15, 50, 0, :'was') as x \gset
select public.set_todo_done('61000000-0000-0000-0000-000000000004', false); select pg_temp.ok((select percent = 0 from public.project_steps where project_id = :r4), 'réglage annulé : la décoche rend son gain');
-- un tiers tombe juste
select pg_temp.ok((public.set_progress(:r4, null, 33.333, 0) ->> 'floor')::int = 2, '33,333 % = 2 étages');
-- rangement
update public.todos set step_id = :'pei' where id = '40000000-0000-0000-0000-000000000006'; select pg_temp.ok((select step_id is null from public.todos where id = '40000000-0000-0000-0000-000000000006'), 'partie d''un autre chantier ignorée');
update public.todos set project_id = :p2 where id = '30000000-0000-0000-0000-000000000002'; select pg_temp.ok((select step_id is null from public.todos where id = '30000000-0000-0000-0000-000000000002'), 'changer de chantier vide la partie');
select public.drop_steps(:p1, array[:'pei'::uuid]) as x \gset
select pg_temp.ok((select count(*) = 3 and bool_and(step_id is null and pushed_step is null) from public.todos where project_id = :p1), 'retirer une partie garde ses tâches');
-- refus
select pg_temp.refus(format('select public.add_steps(%L, %L)', :p1, '[{"name":"sols"}]'), 'même nom deux fois');
select pg_temp.refus(format('select public.add_steps(%L, %L)', :p5, (select jsonb_agg(jsonb_build_object('name', 'x' || i)) from generate_series(1, 13) i)), '13 travaux');
select pg_temp.refus(format('select public.set_progress(%L, null, 120, null)', :p5), '120 %'); select pg_temp.refus(format('select public.set_progress(%L, null, ''NaN'', null)', :p5), 'pas un nombre');
select pg_temp.refus('select public.set_progress(''20000000-0000-0000-0000-000000000004'', null, 50, null)', 'chantier terminé');
select pg_temp.refus(format('update public.project_steps set percent = 100 where id = %L', :'clo'), 'chiffre écrit directement');
select pg_temp.refus('update public.project_progress set floor = 6', 'étage écrit directement'); select pg_temp.refus(format('insert into public.project_steps (company_id, project_id, name) values (''10000000-0000-0000-0000-000000000001'', %L, ''X'')', :p1), 'ajout direct');
select pg_temp.refus(format('select public.refresh_progress(%L)', :p1), 'fonction interne');
select pg_temp.refus('select public.set_progress(''20000000-0000-0000-0000-000000000003'', null, 50, null)', 'chantier d''une autre entreprise');
select pg_temp.moi('00000000-0000-0000-0000-000000000003'); -- compagnon
select pg_temp.ok((select count(*) from public.project_steps) > 0 and (select count(*) from public.project_progress) > 0, 'le compagnon lit'); select pg_temp.refus(format('select public.set_progress(%L, null, 50, null)', :p5), 'le compagnon ne règle pas'); select pg_temp.refus(format('select public.add_steps(%L, %L)', :p5, '[{"name":"x"}]'), 'le compagnon ne découpe pas');
select pg_temp.refus(format('select public.drop_steps(%L, array[%L]::uuid[])', :p1, :'clo'), 'le compagnon ne retire rien'); select pg_temp.refus(format('select public.set_step_weight(%L, 1, 4)', :'clo'), 'le compagnon ne change rien'); select pg_temp.refus('delete from public.project_steps', 'retrait direct'); select pg_temp.refus('update public.project_steps set weight = 1', 'taille écrite directement');
update public.todos set title = title where false; select public.set_todo_done('30000000-0000-0000-0000-000000000003', false); select pg_temp.ok((select not done from public.todos where id = '30000000-0000-0000-0000-000000000003'), 'le compagnon coche et décoche');
select pg_temp.moi('00000000-0000-0000-0000-000000000004'); select pg_temp.ok((select count(*) = 0 from public.project_steps) and (select count(*) = 0 from public.project_progress), 'une autre entreprise ne voit rien');
select pg_temp.refus(format('select public.drop_steps(%L, array[%L]::uuid[])', :p1, :'clo'), 'une autre entreprise ne retire rien'); select pg_temp.refus(format('select public.set_step_weight(%L, 1, 4)', :'clo'), 'une autre entreprise ne change pas une taille');
select pg_temp.moi('00000000-0000-0000-0000-000000000002'); select pg_temp.ok((public.set_progress(:p5, null, 30, null) ->> 'floor')::int = 1, 'le chef règle'); select pg_temp.ok((select (x ->> 'floor')::int = 1 from json_array_elements(public.team_rewards() -> 'projects') x where x ->> 'id' = :p5), 'les trophées lisent le même étage');
set local role anon; select pg_temp.refus('select * from public.project_steps', 'visiteur sans compte'); select pg_temp.refus(format('select public.set_progress(%L, null, 50, null)', :p5), 'visiteur : fonction');
-- suppressions
reset role; delete from public.projects where id = :p1; select pg_temp.ok(not exists (select 1 from public.project_steps where project_id = :p1), 'chantier supprimé'); delete from public.companies where id = '10000000-0000-0000-0000-000000000001'; select pg_temp.ok(not exists (select 1 from public.project_progress), 'entreprise supprimée');
-- la règle des tâches en SQL
insert into public.todos (company_id, project_id, title, created_at, done, done_at) select '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003', 'V' || i, now() - interval '9 day', i <= 4, case when i <= 4 then now() - interval '5 day' end from generate_series(1, 6) i;
insert into public.todos (company_id, project_id, title) select '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003', 'W' || i from generate_series(1, 6) i; select pg_temp.ok(public.tasks_floor('20000000-0000-0000-0000-000000000003') = 4, 'étage des tâches : le plus haut atteint');
select case when ok then 'ok   ' else 'RATE ' end || quoi from r where not ok or current_setting('v.v', true) = '1' order by n; select count(*) || ' contrôles, ' || count(*) filter (where not ok) || ' raté(s)' from r;
rollback;
