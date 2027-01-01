-- ============================================================
-- 018 - Durcissement apres verification de securite
-- ============================================================
-- 1. Tailles maximales sur tous les textes saisis : sans limite, un compte
--    malveillant pouvait remplir la base (partagee entre toutes les entreprises).
-- 2. photo_company : search_path fige, et plus d'appel possible sans etre connecte.
-- Rejouable sans risque.

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('profiles','first_name',80), ('profiles','last_name',80), ('profiles','phone',40), ('profiles','email',320),
      ('companies','name',120), ('companies','trade',80),
      ('invitations','email',320),
      ('projects','name',160), ('projects','reference',60), ('projects','trade',80),
      ('projects','client_name',160), ('projects','client_phone',40), ('projects','client_email',320),
      ('projects','address',300), ('projects','city',120), ('projects','zip_code',20), ('projects','notes',5000),
      ('project_notes','content',5000), ('project_notes','photo_path',300),
      ('todos','title',200), ('todos','details',5000), ('todos','category',80),
      ('materials','name',160), ('materials','unit',30), ('materials','supplier',160), ('materials','notes',2000),
      ('tools','name',160), ('tools','category',80), ('tools','location',160), ('tools','notes',2000),
      ('announcements','title',200), ('announcements','content',5000),
      ('admin_log','action',200), ('admin_log','target',400)
    ) as t(tbl, col, max_len)
  loop
    execute format('alter table public.%I drop constraint if exists %I', r.tbl, r.tbl || '_' || r.col || '_len');
    execute format('alter table public.%I add constraint %I check (char_length(%I) <= %s)',
                   r.tbl, r.tbl || '_' || r.col || '_len', r.col, r.max_len);
  end loop;
end $$;

-- Le prenom et le nom viennent du formulaire d'inscription : on les coupe
-- plutot que de faire echouer la creation du compte.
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
  return new;
end;
$$;

create or replace function public.photo_company(p_name text)
returns uuid
language plpgsql
immutable
set search_path = public
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end $$;

revoke execute on function public.photo_company(text) from public, anon;
grant  execute on function public.photo_company(text) to authenticated, service_role;

-- 3. Une photo ne peut etre rattachee qu'a une seule note du journal : sinon un
--    membre pouvait pointer sur la photo d'un collegue et la faire supprimer
--    avec sa propre note.
create unique index if not exists project_notes_photo_path_unique
  on public.project_notes (photo_path) where photo_path is not null;
