-- Contrôles de sql/028_comptabilite.sql, sur une base de test (jamais en ligne) : psql -v ON_ERROR_STOP=1 -f tests/comptabilite.sql
\set QUIET on
\t on
begin;
create temp table r (n serial, ok boolean, quoi text); grant all on r to public; grant usage on sequence r_n_seq to public;
create function pg_temp.ok(boolean, text) returns void language sql as $$ insert into r (ok, quoi) values (coalesce($1, false), $2) $$;
create function pg_temp.u(int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || $1)::uuid $$;
create function pg_temp.moi(int) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.u($1)::text, true) $$;
create function pg_temp.refus(q text, quoi text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then insert into r (ok, quoi) values (true, quoi || ' (' || sqlerrm || ')'); return; end;
  insert into r (ok, quoi) values (false, quoi); end $$;
-- combien de lignes une demande touche, pour celui qui la fait
create function pg_temp.touche(q text) returns int language plpgsql as $$ declare n int; begin execute q; get diagnostics n = row_count; return n; end $$;

grant select, insert, update, delete on storage.objects to authenticated;   -- comme chez Supabase
-- 1 : patron A, 2 : chef A, 3 : compagnon A, 4 : patron B, 5 : super-admin, 6 : patron d'une entreprise pas encore validée
\set A '''a0000000-0000-0000-0000-000000000001'''
\set B '''b0000000-0000-0000-0000-000000000001'''
\set C '''c0000000-0000-0000-0000-000000000001'''
insert into auth.users (id, email) select pg_temp.u(i), 'u' || i || '@test.example' from generate_series(1, 6) i;
insert into public.companies (id, name, status, plan) values (:A, 'Entreprise A', 'active', 'equipe'), (:B, 'Entreprise B', 'active', 'gratuit'), (:C, 'En attente', 'pending', 'gratuit');
insert into public.profiles (id, email, company_id, role, status)
  select pg_temp.u(i), 'u' || i || '@test.example', c::uuid, ro, st
  from (values (1, :A, 'admin', 'active'), (2, :A, 'chef', 'active'), (3, :A, 'ouvrier', 'active'), (4, :B, 'admin', 'active'), (5, null, 'super_admin', 'active'), (6, :C, 'admin', 'pending')) x(i, c, ro, st)
  on conflict (id) do update set company_id = excluded.company_id, role = excluded.role, status = excluded.status;

-- le patron range un justificatif
set local role authenticated; select pg_temp.moi(1);
insert into public.receipts (id, company_id, kind, day, note, amount, photo_path)
  values ('d0000000-0000-0000-0000-000000000001', :A, 'carburant', '2027-03-09', 'Plein du Trafic', 84.30, 'a0000000-0000-0000-0000-000000000001/t1.jpg');
select pg_temp.ok((select count(*) = 1 and bool_and(created_by = pg_temp.u(1) and amount = 84.30) from public.receipts), 'le patron range un justificatif et le retrouve');
insert into public.receipts (company_id, kind, photo_path) values (:A, 'repas', 'a0000000-0000-0000-0000-000000000001/t2.jpg');
select pg_temp.ok((select day = (now() at time zone 'Europe/Paris')::date and note = '' and amount is null from public.receipts where kind = 'repas'), 'sans rien d''autre que la photo et le type : daté du jour, montant vide');

-- les règles de saisie
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'cadeau', 'a0000000-0000-0000-0000-000000000001/x.jpg')$$, 'un type inconnu est refusé');
select pg_temp.refus($$insert into public.receipts (company_id, kind, amount, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', -5, 'a0000000-0000-0000-0000-000000000001/x.jpg')$$, 'un montant négatif est refusé');
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', 'b0000000-0000-0000-0000-000000000001/x.jpg')$$, 'une photo rangée chez une autre entreprise est refusée');
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', 'a0000000-0000-0000-0000-000000000001/t1.jpg')$$, 'la même photo ne sert pas deux fois');
select pg_temp.refus($$insert into public.receipts (company_id, kind, note, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', repeat('x', 501), 'a0000000-0000-0000-0000-000000000001/x.jpg')$$, 'une description trop longue est refusée');
select pg_temp.refus($$insert into public.receipts (company_id, kind, day, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', '1890-01-01', 'a0000000-0000-0000-0000-000000000001/x.jpg')$$, 'une date absurde est refusée');
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', null)$$, 'pas de justificatif sans photo');

-- il corrige
update public.receipts set kind = 'entretien', day = '2027-03-08', note = 'Vidange', amount = 120 where id = 'd0000000-0000-0000-0000-000000000001';
select pg_temp.ok((select kind = 'entretien' and day = '2027-03-08' and note = 'Vidange' and amount = 120 from public.receipts where id = 'd0000000-0000-0000-0000-000000000001'), 'le patron corrige le type, la date, la description et le montant');
select pg_temp.refus($$update public.receipts set company_id = 'b0000000-0000-0000-0000-000000000001', photo_path = 'b0000000-0000-0000-0000-000000000001/t1.jpg' where id = 'd0000000-0000-0000-0000-000000000001'$$, 'un justificatif ne change pas d''entreprise');

-- personne d'autre : ni le chef, ni le compagnon, ni un autre patron, ni le super-admin, ni un patron pas encore validé
select pg_temp.moi(2);
select pg_temp.ok((select count(*) = 0 from public.receipts), 'le chef ne voit aucun justificatif');
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', 'a0000000-0000-0000-0000-000000000001/chef.jpg')$$, 'le chef ne peut pas en ajouter');
select pg_temp.ok(pg_temp.touche($$update public.receipts set note = 'lu'$$) = 0 and pg_temp.touche($$delete from public.receipts$$) = 0, 'le chef ne peut ni modifier ni supprimer');
select pg_temp.moi(3);
select pg_temp.ok((select count(*) = 0 from public.receipts), 'le compagnon ne voit aucun justificatif');
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', 'a0000000-0000-0000-0000-000000000001/ouv.jpg')$$, 'le compagnon ne peut pas en ajouter');
select pg_temp.moi(4);
select pg_temp.ok((select count(*) = 0 from public.receipts), 'le patron d''une autre entreprise ne voit rien');
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('a0000000-0000-0000-0000-000000000001', 'repas', 'a0000000-0000-0000-0000-000000000001/b.jpg')$$, 'il ne peut rien ranger chez le voisin');
select pg_temp.ok(pg_temp.touche($$update public.receipts set note = 'lu'$$) = 0 and pg_temp.touche($$delete from public.receipts$$) = 0, 'ni modifier ni supprimer chez le voisin');
select pg_temp.moi(5);
select pg_temp.ok((select count(*) = 0 from public.receipts), 'le super-admin ne voit pas les justificatifs des entreprises');
select pg_temp.ok(pg_temp.touche($$delete from public.receipts$$) = 0, 'et ne peut pas les supprimer');
select pg_temp.moi(6);
select pg_temp.refus($$insert into public.receipts (company_id, kind, photo_path) values ('c0000000-0000-0000-0000-000000000001', 'repas', 'c0000000-0000-0000-0000-000000000001/p.jpg')$$, 'une entreprise pas encore validée ne range rien');
reset role;
select pg_temp.ok(not has_table_privilege('anon', 'public.receipts', 'select, insert, update, delete'), 'sans compte : aucun accès à la table');

-- le coffre des photos : privé, réservé au patron
select pg_temp.ok((select not public and file_size_limit <= 5242880 and allowed_mime_types = array['image/jpeg'] from storage.buckets where id = 'justificatifs'), 'le coffre est privé, limité à des photos de 5 Mo');
set local role authenticated; select pg_temp.moi(1);
insert into storage.objects (bucket_id, name, owner_id) values ('justificatifs', 'a0000000-0000-0000-0000-000000000001/t1.jpg', pg_temp.u(1)::text);
select pg_temp.ok((select count(*) = 1 from storage.objects where bucket_id = 'justificatifs'), 'le patron dépose sa photo et la relit');
select pg_temp.refus($$insert into storage.objects (bucket_id, name) values ('justificatifs', 'b0000000-0000-0000-0000-000000000001/vol.jpg')$$, 'il ne dépose rien dans le coffre d''une autre entreprise');
select pg_temp.moi(2);
select pg_temp.ok((select count(*) = 0 from storage.objects where bucket_id = 'justificatifs'), 'le chef ne voit pas les photos des justificatifs');
select pg_temp.refus($$insert into storage.objects (bucket_id, name) values ('justificatifs', 'a0000000-0000-0000-0000-000000000001/chef.jpg')$$, 'le chef ne dépose rien dans le coffre');
select pg_temp.ok(pg_temp.touche($$delete from storage.objects where bucket_id = 'justificatifs'$$) = 0, 'le chef ne supprime rien dans le coffre');
select pg_temp.moi(3);
select pg_temp.ok((select count(*) = 0 from storage.objects where bucket_id = 'justificatifs'), 'le compagnon ne voit pas les photos des justificatifs');
select pg_temp.moi(4);
select pg_temp.ok((select count(*) = 0 from storage.objects where bucket_id = 'justificatifs'), 'un autre patron non plus');
select pg_temp.moi(5);
select pg_temp.ok((select count(*) = 0 from storage.objects where bucket_id = 'justificatifs'), 'le super-admin non plus');
select pg_temp.moi(6);
select pg_temp.refus($$insert into storage.objects (bucket_id, name) values ('justificatifs', 'c0000000-0000-0000-0000-000000000001/p.jpg')$$, 'une entreprise pas encore validée ne dépose rien');
-- les photos de chantier restent ouvertes à l'équipe, comme avant
select pg_temp.moi(3);
insert into storage.objects (bucket_id, name, owner_id) values ('chantier-photos', 'a0000000-0000-0000-0000-000000000001/p/x.jpg', pg_temp.u(3)::text);
select pg_temp.ok((select count(*) = 1 from storage.objects where bucket_id = 'chantier-photos'), 'les photos de chantier ne changent pas : le compagnon en dépose toujours');
select pg_temp.moi(1);
select pg_temp.ok(pg_temp.touche($$delete from storage.objects where bucket_id = 'justificatifs' and name like 'a0000000%'$$) = 1, 'le patron retire sa photo du coffre');
select pg_temp.ok(pg_temp.touche($$delete from public.receipts where kind = 'repas'$$) = 1, 'et supprime un justificatif');
reset role;

-- l'entreprise disparaît : ses justificatifs aussi
delete from public.companies where id = :A;
select pg_temp.ok(not exists (select 1 from public.receipts), 'une entreprise supprimée emporte ses justificatifs');

select 'RATÉ ' || quoi from r where not ok order by n;
select count(*) || ' contrôles, ' || count(*) filter (where not ok) || ' raté(s)' from r;
rollback;
