-- Les portes de la base : ce qu'un visiteur sans compte peut atteindre. Toute nouveauté ici doit être voulue, puis ajoutée à la liste.
create temp table r(ok boolean, quoi text);
with f as (select n.nspname, p.proname, p.oid, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') as cfg, p.prorettype = 'trigger'::regtype as trig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  t as (select c.oid, c.relname, c.relkind, c.relrowsecurity, n.nspname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'private') and c.relkind in ('r', 'v', 'm', 'p'))
insert into r
  select count(*) = 0, 'fonction ouverte sans compte : ' || coalesce(string_agg(proname, ', '), '') from f where has_function_privilege('anon', oid, 'execute') and not trig and proname not in ('log_visit', 'mail_unsubscribe')
  union all select count(*) = 0, 'fonction réservée au serveur, ouverte aux comptes : ' || coalesce(string_agg(proname, ', '), '') from f where has_function_privilege('authenticated', oid, 'execute') and proname ~ '^(ext_|push_outbox|push_report|push_config)'
  union all select count(*) = 0, 'fonction aux droits élevés sans search_path : ' || coalesce(string_agg(proname, ', '), '') from f where prosecdef and cfg !~ 'search_path'
  union all select count(*) = 0, 'table sans règle d''accès par entreprise : ' || coalesce(string_agg(relname, ', '), '') from t where relkind in ('r', 'p') and not relrowsecurity
  union all select count(*) = 0, 'table ouverte sans compte : ' || coalesce(string_agg(relname, ', '), '') from t where has_table_privilege('anon', oid, 'select, insert, update, delete')
  union all select count(*) = 0, 'table privée ouverte aux comptes : ' || coalesce(string_agg(relname, ', '), '') from t where nspname = 'private' and has_table_privilege('authenticated', oid, 'select, insert, update, delete')
  union all select count(*) = 0, 'vue nouvelle, qui contourne les règles d''accès : ' || coalesce(string_agg(relname, ', '), '') from t where relkind in ('v', 'm') and relname <> 'projects_safe';
select 'RATÉ ' || quoi from r where not ok;
select count(*) || ' contrôles, ' || count(*) filter (where not ok) || ' raté(s)' from r;
