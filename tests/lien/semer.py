# remplit une base d'essai avec le décor de tests/lien.sql, et crée un lien : semer.py <base>
import subprocess,sys,os
db=sys.argv[1]; src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../lien.sql')).read()
a=src.index("insert into auth.users"); b=src.index("-- lui : la fonction serveur")
helpers=src[src.index("create function pg_temp.moi"):a].replace("pg_temp.refus(q","pg_temp.refus_(q")
import re
helpers="\n".join(l for l in helpers.split("\n"))
sql="begin; create temp table r(n serial, ok boolean, quoi text); grant all on r to public;\n"+helpers+src[a:b]+"""
insert into public.todos (id, company_id, project_id, title) select pg_temp.t(i), '10000000-0000-0000-0000-000000000001', pg_temp.ch(1), (array['Tableau électrique','Tirer les lignes de la cuisine <b>neuve</b>','Prises du salon'])[i] from generate_series(1, 3) i;
select pg_temp.w(pg_temp.neuf(1, 1, pg_temp.st(1), '-1,0,1', jsonb_build_object('take', jsonb_build_array(pg_temp.t(1), pg_temp.t(2)))), pg_temp.neuf(2, 2, pg_temp.st(1), '9m'), pg_temp.neuf(3, 1, pg_temp.st(2), '1'));
update public.projects set name = 'Villa Martin', address = '12 rue des Lilas', zip_code = '34000', city = 'Montpellier' where id = pg_temp.ch(1);
update public.projects set name = 'Cabinet Leroy' where id = pg_temp.ch(2);
update public.project_contractors set price_ht = 4321, notes = 'SECRET-NOTE', role = 'SECRET-ROLE' where contractor_id = pg_temp.c(1);
select public.contractor_link(pg_temp.c(1), true, '06 12 34 56 78');
reset role; update public.companies set name = 'Dupont & Fils' where id = '10000000-0000-0000-0000-000000000001'; commit;
"""
p=subprocess.run(['runuser','-u','postgres','--','psql','-q','-p','5499','-v','ON_ERROR_STOP=1','-d',db],input=sql,text=True,capture_output=True,cwd='/tmp'); print((p.stderr or 'ok')[:600])
