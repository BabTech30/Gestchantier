-- Contrôles de sql/025_passages.sql, sur une base de test (jamais en ligne) : psql -v ON_ERROR_STOP=1 -f tests/passages.sql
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
insert into public.todos (id, company_id, project_id, title) select pg_temp.t(i), '10000000-0000-0000-0000-000000000001', pg_temp.ch(1), 'T' || i from generate_series(1, 4) i;

-- placer
update public.todos set due_date = current_date + 30 where id = pg_temp.t(1);
select pg_temp.w(pg_temp.neuf(1, 1, pg_temp.gars(3), '1,2', jsonb_build_object('take', jsonb_build_array(pg_temp.t(1)), 'add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(10), 'title', 'Bandes'))))) as x \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and pg_temp.jours(pg_temp.p(1)) = '1,2', 'un gars, deux jours');
select pg_temp.ok((select count(*) = 2 from public.todos where passage_id = pg_temp.p(1) and assigned_to = pg_temp.u(3) and due_date = current_date + 2), 'ses tâches ont sa personne et son dernier jour');
select pg_temp.w(pg_temp.maj(1, '1,2,5')) as x \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and (select bool_and(due_date = current_date + 5) from public.todos where passage_id = pg_temp.p(1)), 'un jour de plus : les échéances suivent');
select pg_temp.ok((select due_date = current_date + 5 from public.todos where id = pg_temp.t(1)), 'une échéance plus lointaine ne cache pas le dernier jour');
-- déjà pris
select pg_temp.w(pg_temp.neuf(2, 2, pg_temp.gars(3), '2,3')) as x \gset
select pg_temp.ok(jsonb_array_length(:'x'::jsonb -> 'busy') = 1 and not exists (select 1 from public.passages where id = pg_temp.p(2)), 'déjà pris ce jour-là : rien n''est écrit');
select pg_temp.ok((pg_temp.w(pg_temp.maj(1, '1,2m,5'), pg_temp.neuf(2, 2, pg_temp.gars(3), '2a,3')) ->> 'ok')::boolean, 'matin ici, après-midi là-bas');
select pg_temp.ok(pg_temp.w(pg_temp.neuf(3, 2, pg_temp.gars(3), '2m')) ? 'busy' and pg_temp.w(pg_temp.neuf(3, 2, pg_temp.gars(3), '2')) ? 'busy' and pg_temp.w(pg_temp.maj(1, '1,2,5')) ? 'busy', 'la demi-journée prise est gardée, la journée entière aussi');
-- échanger deux personnes dans le même geste
select pg_temp.w(pg_temp.neuf(4, 2, pg_temp.gars(5), '1')) as x \gset
select pg_temp.w(pg_temp.maj(1, '2m,5'), pg_temp.maj(4, ''), pg_temp.neuf(5, 2, pg_temp.gars(3), '1'), pg_temp.neuf(6, 1, pg_temp.gars(5), '1')) as x \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and pg_temp.jours(pg_temp.p(4)) is null, 'échange en un seul geste ; un passage peut rester sans date');
-- deux personnes en même temps
select pg_temp.rev(pg_temp.p(1)) as vu \gset
select pg_temp.w(pg_temp.maj(1, '2m,6')) as x \gset
select pg_temp.w(jsonb_build_object('id', pg_temp.p(1), 'seen', :vu, 'days', pg_temp.j('7')), pg_temp.neuf(7, 1, pg_temp.gars(2), '7')) as x \gset
select pg_temp.ok(:'x'::jsonb ? 'moved' and pg_temp.jours(pg_temp.p(1)) = '2m,6' and not exists (select 1 from public.passages where id = pg_temp.p(7)), 'un collègue est passé avant : rien n''est écrasé, rien à moitié');
-- envoi rejoué
select jsonb_build_array(pg_temp.maj(1, '2m,6,8', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(11), 'title', 'Enduit'))))) as env \gset
select public.write_passages('e0000000-0000-0000-0000-000000000001', :'env') as x \gset
select public.write_passages('e0000000-0000-0000-0000-000000000001', :'env') as y \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and (:'y'::jsonb ->> 'again')::boolean and (select count(*) = 1 from public.todos where id = pg_temp.t(11)) and :'x'::jsonb #> '{items,0,rev}' = :'y'::jsonb #> '{items,0,rev}', 'envoi rejoué : rien en double');
-- annuler
select pg_temp.w(pg_temp.maj(1, '2m,6', jsonb_build_object('drop', jsonb_build_array(jsonb_build_object('id', pg_temp.t(11), 'at', now())), 'free', jsonb_build_array(jsonb_build_object('id', pg_temp.t(1), 'assigned_to', pg_temp.u(5)))))) as x \gset
select pg_temp.ok(not exists (select 1 from public.todos where id = pg_temp.t(11)) and (select passage_id is null and assigned_to = pg_temp.u(5) and due_date = current_date + 30 from public.todos where id = pg_temp.t(1)), 'annuler : la tâche créée part, l''autre retrouve sa personne et sa date');
select pg_temp.w(pg_temp.maj(1, '2m,6', jsonb_build_object('take', jsonb_build_array(pg_temp.t(1))))) as x \gset
select jsonb_build_array(jsonb_build_object('id', pg_temp.p(1), 'seen', pg_temp.rev(pg_temp.p(1)), 'gone', true)) as env \gset
select public.write_passages('e0000000-0000-0000-0000-000000000002', :'env') as x \gset
select public.write_passages('e0000000-0000-0000-0000-000000000002', :'env') as y \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and (:'y'::jsonb ->> 'again')::boolean and (select passage_id is null and assigned_to is null from public.todos where id = pg_temp.t(1)) and not exists (select 1 from public.assignments where passage_id = pg_temp.p(1)), 'retirer un passage : ses tâches restent sur le chantier, à personne');
select pg_temp.w(pg_temp.neuf(1, 1, pg_temp.gars(3), '2m,6', jsonb_build_object('take', jsonb_build_array(pg_temp.t(1), pg_temp.t(10))))) as x \gset
select pg_temp.ok((select count(*) = 2 from public.todos where passage_id = pg_temp.p(1) and assigned_to = pg_temp.u(3)), 'et il revient avec ses tâches');
-- une tâche quitte son passage
update public.todos set assigned_to = pg_temp.u(5) where id = pg_temp.t(1);
select pg_temp.ok((select passage_id is null and assigned_to = pg_temp.u(5) from public.todos where id = pg_temp.t(1)), 'tâche confiée à un autre : elle quitte le passage');
update public.todos set project_id = pg_temp.ch(2) where id = pg_temp.t(10);
select pg_temp.ok((select passage_id is null and assigned_to is null from public.todos where id = pg_temp.t(10)), 'tâche changée de chantier : elle quitte le passage');

-- un intervenant, chantier découpé en parties
select public.add_steps(pg_temp.ch(1), '[{"name":"Cloisons","weight":4}]') as x \gset
select pg_temp.w(pg_temp.neuf(20, 1, pg_temp.st(1), '1,2', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(20), 'title', 'Gaines', 'step_name', 'Électricité'), jsonb_build_object('id', pg_temp.t(21), 'title', 'Tableau', 'step_name', ' Électricité '))))) as x \gset
select :'x'::jsonb #>> '{steps,0}' as elec \gset
select pg_temp.ok(jsonb_array_length(:'x'::jsonb -> 'steps') = 1 and (select count(*) = 2 from public.todos where step_id = :'elec' and passage_id = pg_temp.p(20) and assigned_to is null), 'sa partie est créée une seule fois');
select pg_temp.ok((select count(*) = 1 from public.project_contractors where contractor_id = pg_temp.c(1) and project_id = pg_temp.ch(1) and role = 'Électricité' and price_ht is null), 'sa ligne de prix existe, à remplir');
select pg_temp.ok((pg_temp.w(pg_temp.neuf(21, 2, pg_temp.st(1), '2')) ->> 'ok')::boolean, 'un intervenant peut être sur deux chantiers le même jour');
select pg_temp.ok((pg_temp.w(pg_temp.neuf(22, 1, pg_temp.st(1), '20')) ->> 'ok')::boolean and (select count(*) = 1 from public.project_contractors where contractor_id = pg_temp.c(1) and project_id = pg_temp.ch(1)), 'il revient plus tard : deuxième passage, même ligne de prix');
select pg_temp.dit(20, 'ok') as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(20)) = 'verifie' and (select percent = 60 from public.project_steps where id = :'elec') and :'x'::jsonb ->> 'line' = 'en_cours', 'C''est bon : tâches cochées, le chantier monte');
select pg_temp.dit(20, 'ok', null, true) as x \gset
select pg_temp.ok(:'x'::jsonb ->> 'line' = 'en_cours', 'pas à payer tant qu''un autre de ses passages reste à vérifier');
select pg_temp.w(jsonb_build_object('id', pg_temp.p(22), 'seen', pg_temp.rev(pg_temp.p(22)), 'gone', true)) as x \gset
select pg_temp.dit(20, 'ok', null, true) as x \gset
select pg_temp.ok((select percent = 100 from public.project_steps where id = :'elec') and :'x'::jsonb ->> 'line' = 'termine', 'il a tout fini : partie à 100, à payer');
select pg_temp.ok(not (pg_temp.dit(20, 'ok', null, true) ->> 'ok')::boolean, 'répondre deux fois ne fait rien');
select pg_temp.dit(20, 'annuler') as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(20)) = 'prevu' and (select percent = 0 from public.project_steps where id = :'elec') and (select count(*) = 2 from public.todos where passage_id = pg_temp.p(20) and not done) and :'x'::jsonb ->> 'line' = 'prevu', 'un seul Annuler remet tout');
select pg_temp.moi(3); select public.set_todo_done(pg_temp.t(20), true); select public.set_todo_done(pg_temp.t(21), true);
select pg_temp.ok(pg_temp.etat(pg_temp.p(20)) = 'fini', 'tout coché par un compagnon : à vérifier');
select pg_temp.moi(2); select pg_temp.dit(20, 'reprendre', array[pg_temp.t(21)]) as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(20)) = 'prevu' and (select count(*) = 1 from public.todos where passage_id = pg_temp.p(20) and not done), 'il en reste : une tâche rouverte');
select pg_temp.dit(20, 'annuler') as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(20)) = 'fini' and (select bool_and(done) from public.todos where passage_id = pg_temp.p(20)), 'annulé : à vérifier, comme avant');
select pg_temp.dit(20, 'ok', null, true) as x \gset
select pg_temp.w(pg_temp.maj(20, '1,2,3', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(22), 'title', 'Prises', 'step_name', 'Électricité'))))) as x \gset
select pg_temp.ok(pg_temp.etat(pg_temp.p(20)) = 'prevu' and (select status = 'en_cours' from public.project_contractors where contractor_id = pg_temp.c(1) and project_id = pg_temp.ch(1)), 'du travail en plus : il n''est plus à payer');
-- annuler une création retire aussi la partie créée
select pg_temp.moi(1);
select pg_temp.w(pg_temp.neuf(23, 1, pg_temp.st(2), '4', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(23), 'title', 'Eau', 'step_name', 'Plomberie'))))) as x \gset
select :'x'::jsonb #>> '{steps,0}' as plomb \gset
select pg_temp.w(jsonb_build_object('id', pg_temp.p(23), 'seen', pg_temp.rev(pg_temp.p(23)), 'gone', true) || (jsonb_build_object('drop', jsonb_build_array(jsonb_build_object('id', pg_temp.t(23), 'at', now())), 'unstep', jsonb_build_array(:'plomb'))), jsonb_build_object('id', pg_temp.p(22), 'seen', pg_temp.rev(pg_temp.p(22)), 'gone', true)) as x \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and not exists (select 1 from public.project_steps where id = :'plomb') and not exists (select 1 from public.todos where id = pg_temp.t(23)), 'la partie créée pour rien repart');

-- renvoi d'une création après une coupure : la même réponse, et rien ne revient si un collègue l'a retirée entre-temps
select jsonb_build_array(pg_temp.neuf(24, 1, pg_temp.st(2), '9', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(24), 'title', 'Évacuation', 'step_name', 'Plomberie'))))) as env \gset
select public.write_passages('e0000000-0000-0000-0000-000000000003', :'env') as x \gset
select pg_temp.w(jsonb_build_object('id', pg_temp.p(24), 'seen', pg_temp.rev(pg_temp.p(24)), 'gone', true)) as z \gset
select public.write_passages('e0000000-0000-0000-0000-000000000003', :'env') as y \gset
select pg_temp.ok(:'x'::jsonb -> 'steps' = :'y'::jsonb -> 'steps' and jsonb_array_length(:'x'::jsonb -> 'steps') = 1 and pg_temp.etat(pg_temp.p(24)) is null, 'création rejouée : même réponse, le passage retiré ne revient pas');
-- une échéance écrite à la main, plus proche que le passage
update public.todos set due_date = current_date + 1 where id = pg_temp.t(2);
select pg_temp.w(pg_temp.neuf(25, 1, pg_temp.gars(2), '11,12', jsonb_build_object('take', jsonb_build_array(pg_temp.t(2))))) as x \gset
select pg_temp.ok((select due_date = current_date + 1 and own_due = current_date + 1 from public.todos where id = pg_temp.t(2)), 'échéance à la main plus proche : gardée');
select pg_temp.ok(pg_temp.w(pg_temp.neuf(26, 1, pg_temp.gars(5), '11', jsonb_build_object('take', jsonb_build_array(pg_temp.t(2))))) -> 'moved' ->> 0 = pg_temp.p(25)::text, 'tâche déjà dans le passage d''un autre : dit, pas prise en silence');
select pg_temp.w(pg_temp.maj(25, '11,12', jsonb_build_object('free', jsonb_build_array(jsonb_build_object('id', pg_temp.t(2))))), pg_temp.neuf(26, 1, pg_temp.gars(5), '11', jsonb_build_object('take', jsonb_build_array(pg_temp.t(2))))) as x \gset
select pg_temp.ok((:'x'::jsonb ->> 'ok')::boolean and (select passage_id = pg_temp.p(26) and assigned_to = pg_temp.u(5) from public.todos where id = pg_temp.t(2)), 'les deux passages dans le même envoi : elle change de mains');
select pg_temp.w(jsonb_build_object('id', pg_temp.p(26), 'seen', pg_temp.rev(pg_temp.p(26)), 'gone', true)) as x \gset
select pg_temp.ok((select due_date = current_date + 1 and own_due is null and assigned_to is null from public.todos where id = pg_temp.t(2)), 'passage retiré : elle retrouve son échéance');
-- supprimée seulement si personne n'y a touché
select pg_temp.w(pg_temp.maj(25, '11', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(25), 'title', 'X'))))) as x \gset
select pg_temp.w(pg_temp.maj(25, '11', jsonb_build_object('drop', jsonb_build_array(jsonb_build_object('id', pg_temp.t(25), 'at', now() - interval '1 hour'))))) as x \gset
select pg_temp.ok(exists (select 1 from public.todos where id = pg_temp.t(25)), 'une tâche complétée depuis n''est pas effacée');
select public.set_todo_done(pg_temp.t(25), true); select pg_temp.w(jsonb_build_object('id', pg_temp.p(25), 'seen', pg_temp.rev(pg_temp.p(25)), 'gone', true)) as x \gset
select pg_temp.ok((select done and assigned_to = pg_temp.u(2) from public.todos where id = pg_temp.t(25)), 'une tâche faite garde qui l''a faite');
-- répondre sur un écran périmé
select pg_temp.ok(public.review_passage(gen_random_uuid(), pg_temp.p(20), 1, 'ok') ? 'moved' and pg_temp.etat(pg_temp.p(20)) = 'prevu', 'réponse sur un écran périmé : rien n''est écrit');

-- qui a le droit
select pg_temp.refus($q$ select pg_temp.w(pg_temp.neuf(30, 3, pg_temp.gars(3), '1')) $q$, 'chantier d''une autre entreprise');
select pg_temp.refus($q$ select pg_temp.w(pg_temp.neuf(30, 1, pg_temp.gars(4), '1')) $q$, 'personne d''une autre entreprise');
select pg_temp.refus($q$ select pg_temp.w(pg_temp.neuf(30, 1, pg_temp.st(3), '1')) $q$, 'intervenant d''une autre entreprise');
select pg_temp.refus($q$ select pg_temp.w(pg_temp.neuf(30, 4, pg_temp.gars(3), '41')) $q$, 'chantier terminé');
select pg_temp.refus($q$ select pg_temp.w(pg_temp.neuf(30, 1, '{}', '1')) $q$, 'personne');
select pg_temp.refus($q$ insert into public.assignments (company_id, project_id, user_id, day, passage_id) values ('10000000-0000-0000-0000-000000000001', pg_temp.ch(1), pg_temp.u(3), current_date + 50, pg_temp.p(1)) $q$, 'écrire un jour à la main');
select pg_temp.refus($q$ update public.passages set state = 'verifie' $q$, 'écrire un passage à la main');
select pg_temp.refus($q$ update public.todos set passage_id = pg_temp.p(21) where id = pg_temp.t(2) $q$, 'tâche d''un chantier dans le passage d''un autre');
select pg_temp.moi(3);
select pg_temp.refus($q$ select pg_temp.w(pg_temp.neuf(30, 1, pg_temp.gars(3), '40')) $q$, 'un compagnon ne change pas le planning');
select pg_temp.refus($q$ select pg_temp.dit(20, 'ok') $q$, 'un compagnon ne valide pas');
select pg_temp.ok((select count(*) = 0 from public.passages), 'un compagnon ne lit pas les lignes de prix');
select pg_temp.ok((select bool_or(e ->> 'name' = 'Martin Élec') and bool_and(e ->> 'line_id' is null and not e ? 'undo') from json_array_elements(public.planning(current_date, current_date + 7)) x(e0), lateral (select e0::jsonb as e) k), 'mais il voit qui vient');
select pg_temp.moi(4);
select pg_temp.ok(json_array_length(public.planning(current_date - 9, current_date + 99)) = 0 and json_array_length(public.planning(null, null, pg_temp.ch(1))) = 0, 'une autre entreprise ne voit rien');
select pg_temp.ok(pg_temp.w(jsonb_build_object('id', pg_temp.p(20), 'seen', pg_temp.rev(pg_temp.p(20)), 'gone', true)) ? 'moved' and pg_temp.etat(pg_temp.p(20)) is not null, 'ni ne retire rien');
select pg_temp.ok(pg_temp.dit(20, 'ok') ? 'moved' and pg_temp.etat(pg_temp.p(20)) = 'prevu', 'ni ne valide');
-- offre gratuite
reset role; update public.companies set plan = 'gratuit' where id = '10000000-0000-0000-0000-000000000001'; set local role authenticated; select pg_temp.moi(1);
select pg_temp.refus($q$ select pg_temp.w(pg_temp.neuf(30, 1, pg_temp.st(1), '40')) $q$, 'offre gratuite : pas de nouvel intervenant');
select pg_temp.refus($q$ select pg_temp.w(pg_temp.maj(20, '1,2,3,4')) $q$, 'offre gratuite : pas de jour en plus');
select pg_temp.ok((pg_temp.w(pg_temp.maj(20, '4,5')) ->> 'ok')::boolean and (pg_temp.w(pg_temp.maj(20, '6,7,8')) ->> 'ok')::boolean, 'offre gratuite : raccourcir, décaler, et annuler restent possibles');
select pg_temp.w(jsonb_build_object('id', pg_temp.p(20), 'seen', pg_temp.rev(pg_temp.p(20)), 'gone', true)) as x \gset
select pg_temp.ok((pg_temp.w(pg_temp.neuf(20, 1, pg_temp.st(1), '6,7,8', jsonb_build_object('take', jsonb_build_array(pg_temp.t(20), pg_temp.t(21), pg_temp.t(22))))) ->> 'ok')::boolean and pg_temp.etat(pg_temp.p(20)) = 'prevu', 'offre gratuite : retirer puis annuler');
select pg_temp.ok((pg_temp.w(pg_temp.neuf(31, 1, pg_temp.gars(5), '30')) ->> 'ok')::boolean, 'offre gratuite : l''équipe, oui');
-- le rappel du matin
reset role; select pg_temp.moi(1);
select pg_temp.w(pg_temp.neuf(40, 1, pg_temp.gars(2), '0m,1', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(40), 'title', 'Z')))), pg_temp.neuf(41, 2, pg_temp.gars(2), '0a')) as x \gset
select public.reminder_compose(pg_temp.u(2), 'morning', current_date) ->> 'body' as m \gset
select pg_temp.ok(:'m' = 'Aujourd''hui : P1 le matin, P2 l''après-midi. 1 tâche t''attend.', 'rappel du matin : ' || :'m');
-- annuler une création : la ligne de prix créée pour rien repart
update public.companies set plan = 'equipe' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.w(pg_temp.neuf(42, 2, pg_temp.st(2), '4')) as x \gset
select pg_temp.w(jsonb_build_object('id', pg_temp.p(42), 'seen', pg_temp.rev(pg_temp.p(42)), 'gone', true, 'unline', true)) as y \gset
select pg_temp.ok(jsonb_array_length(:'x'::jsonb -> 'lines') = 1 and not exists (select 1 from public.project_contractors where contractor_id = pg_temp.c(2) and project_id = pg_temp.ch(2)), 'ligne de prix créée pour rien : repartie');
-- un chantier terminé ne demande plus rien
select pg_temp.w(pg_temp.neuf(43, 2, pg_temp.st(2), '')) as x \gset
select pg_temp.ok(exists (select 1 from json_array_elements(public.planning(current_date, current_date + 7)) e where e ->> 'id' = pg_temp.p(43)::text), 'date à fixer : visible');
update public.projects set status = 'termine' where id = pg_temp.ch(2);
select pg_temp.ok(not exists (select 1 from json_array_elements(public.planning(current_date, current_date + 7)) e where e ->> 'id' = pg_temp.p(43)::text), 'chantier terminé : plus rien à fixer');
-- annuler un retrait : le passage retrouve SA ligne de prix, même si une autre est plus récente ou s'il était payé
insert into public.projects (id, company_id, name, status) values ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 'P9', 'en_cours');
select pg_temp.w(pg_temp.neuf(60, 9, pg_temp.st(1), '1,2')) as x \gset
reset role; update public.project_contractors set role = 'Gros œuvre', price_ht = 5000, status = 'paye' where project_id = pg_temp.ch(9);
insert into public.project_contractors (company_id, project_id, contractor_id, role, price_ht, created_at) values ('10000000-0000-0000-0000-000000000001', pg_temp.ch(9), pg_temp.c(1), 'Enduit', 800, now() + interval '1 minute');
set local role authenticated; select pg_temp.moi(1);
select pg_temp.w(jsonb_build_object('id', pg_temp.p(60), 'seen', pg_temp.rev(pg_temp.p(60)), 'gone', true)) as x \gset
select pg_temp.w(pg_temp.neuf(60, 9, pg_temp.st(1), '1,2', '{"state":"prevu"}')) as x \gset
select pg_temp.ok((select l.role = 'Gros œuvre' from public.passages p join public.project_contractors l on l.id = p.line_id where p.id = pg_temp.p(60)) and (select count(*) = 2 from public.project_contractors where project_id = pg_temp.ch(9)), 'annuler un retrait : même ligne de prix');
-- une tâche faite, retirée avec son passage puis remise : elle suit encore les jours
select pg_temp.w(pg_temp.neuf(61, 9, pg_temp.gars(5), '21,22', jsonb_build_object('add', jsonb_build_array(jsonb_build_object('id', pg_temp.t(61), 'title', 'X'), jsonb_build_object('id', pg_temp.t(62), 'title', 'Y'))))) as x \gset
select public.set_todo_done(pg_temp.t(61), true) as x \gset
select pg_temp.w(jsonb_build_object('id', pg_temp.p(61), 'seen', pg_temp.rev(pg_temp.p(61)), 'gone', true)) as x \gset
select pg_temp.w(pg_temp.neuf(61, 9, pg_temp.gars(5), '21,22', jsonb_build_object('take', jsonb_build_array(pg_temp.t(61), pg_temp.t(62))))) as x \gset
select public.set_todo_done(pg_temp.t(61), false) as x \gset
select pg_temp.w(pg_temp.maj(61, '33,34')) as x \gset
select pg_temp.ok((select bool_and(due_date = current_date + 34 and own_due is null) from public.todos where passage_id = pg_temp.p(61)), 'tâche faite, retirée, remise, rouverte : elle suit ses jours');
-- une tâche faite qui sort de son passage retrouve la date écrite à la main, pas celle du passage
insert into public.todos (id, company_id, project_id, title, due_date) values (pg_temp.t(63), '10000000-0000-0000-0000-000000000001', pg_temp.ch(9), 'D', current_date + 50);
select pg_temp.w(pg_temp.neuf(64, 9, pg_temp.gars(5), '41', jsonb_build_object('take', jsonb_build_array(pg_temp.t(63))))) as x \gset
select public.set_todo_done(pg_temp.t(63), true) as x \gset
select pg_temp.w(jsonb_build_object('id', pg_temp.p(64), 'seen', pg_temp.rev(pg_temp.p(64)), 'gone', true)) as x \gset
select pg_temp.ok((select done and due_date = current_date + 50 and own_due is null and assigned_to = pg_temp.u(5) from public.todos where id = pg_temp.t(63)), 'tâche faite, sortie de son passage : sa date à elle, et qui l''avait');
-- l'ancienne appli encore ouverte ne fait pas semblant d'enregistrer
select pg_temp.refus($q$ update public.todos set due_date = current_date + 40 where id = pg_temp.t(61) $q$, 'échéance d''une tâche de passage changée à la main');
select pg_temp.refus($q$ update public.project_contractors set start_date = current_date where project_id = pg_temp.ch(9) $q$, 'dates d''un intervenant écrites sur sa ligne');
update public.todos set title = 'X2', details = 'note' where id = pg_temp.t(61); select pg_temp.ok((select title = 'X2' from public.todos where id = pg_temp.t(61)), 'le reste de la tâche se modifie toujours');
-- sans l'offre : « je ne sais pas encore » passe, un jour en plus non
reset role; update public.companies set plan = 'gratuit' where id = '10000000-0000-0000-0000-000000000001'; set local role authenticated; select pg_temp.moi(1);
select pg_temp.ok((pg_temp.w(pg_temp.maj(60, '1'), pg_temp.neuf(63, 9, pg_temp.st(1), '')) ->> 'ok')::boolean, 'sans l''offre : il reviendra, date à fixer');
select pg_temp.refus($q$ select pg_temp.w(pg_temp.maj(63, '5')) $q$, 'sans l''offre : pas de jour en plus');
reset role; update public.companies set plan = 'equipe' where id = '10000000-0000-0000-0000-000000000001'; set local role authenticated; select pg_temp.moi(1);
-- suppressions
insert into public.todos (id, company_id, project_id, title, assigned_to) values (pg_temp.t(64), '10000000-0000-0000-0000-000000000001', pg_temp.ch(1), 'E', pg_temp.u(3));
select pg_temp.moi(3); select public.set_todo_done(pg_temp.t(64), true) as x \gset
select pg_temp.ok((select done_by = pg_temp.u(3) from public.todos where id = pg_temp.t(64)), 'un compagnon coche sa tâche');
reset role;
delete from public.project_contractors where contractor_id = pg_temp.c(1) and project_id = pg_temp.ch(1);
select pg_temp.ok(pg_temp.etat(pg_temp.p(20)) is null and exists (select 1 from public.todos where id = pg_temp.t(20) and passage_id is null), 'ligne retirée : ses passages partent, ses tâches restent');
delete from auth.users where id = pg_temp.u(3);
select pg_temp.ok((select done and done_by is null from public.todos where id = pg_temp.t(64)), 'personne supprimée : ses tâches cochées restent faites');
select pg_temp.ok(not exists (select 1 from public.passages where user_id = pg_temp.u(3)) and (select count(*) > 0 from public.todos where id = pg_temp.t(1)), 'personne supprimée : ses passages aussi, pas le travail');
delete from public.projects where id = pg_temp.ch(1); select pg_temp.ok(not exists (select 1 from public.assignments where project_id = pg_temp.ch(1)), 'chantier supprimé');
set constraints all immediate; select pg_temp.ok((select n >= 1 from public.company_pulse where company_id = '10000000-0000-0000-0000-000000000001'), 'le pouls bat');
delete from public.companies where id = '10000000-0000-0000-0000-000000000001'; select pg_temp.ok(not exists (select 1 from public.company_pulse where company_id = '10000000-0000-0000-0000-000000000001'), 'entreprise supprimée sans erreur');

select 'RATE ' || quoi from r where not ok;
select count(*) || ' contrôles, ' || count(*) filter (where not ok) || ' raté(s)' from r;
rollback;
