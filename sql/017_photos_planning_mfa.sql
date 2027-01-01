-- ============================================================
-- 017 — Photos de chantier, planning de l'équipe, double authentification
-- ============================================================
-- À exécuter après 016.

-- ------------------------------------------------------------
-- 1. Double authentification
-- ------------------------------------------------------------
-- Un utilisateur qui a activé la double authentification n'a accès à rien
-- tant qu'il n'a pas saisi son code : un mot de passe volé ne suffit plus.
create or replace function public.mfa_ok()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (
    select 1 from public.profiles where id = auth.uid() and role = 'super_admin'
  );
$$;

create or replace function public.is_company_member(p_company_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (
    select 1 from public.profiles p join public.companies c on c.id = p.company_id
    where p.id = auth.uid() and p.company_id = p_company_id and p.role is not null
      and p.status = 'active' and c.status = 'active'
  );
$$;

create or replace function public.is_company_manager(p_company_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (
    select 1 from public.profiles p join public.companies c on c.id = p.company_id
    where p.id = auth.uid() and p.company_id = p_company_id and p.role in ('admin', 'chef')
      and p.status = 'active' and c.status = 'active'
  );
$$;

-- ------------------------------------------------------------
-- 2. Photos dans le journal de chantier
-- ------------------------------------------------------------
-- Une note peut porter une photo. Le fichier est rangé dans un espace privé,
-- dans un dossier au nom de l'entreprise : <company_id>/<project_id>/<fichier>.
alter table public.project_notes add column if not exists photo_path text;
alter table public.project_notes alter column content set default '';
alter table public.project_notes drop constraint if exists project_notes_not_empty;
alter table public.project_notes add constraint project_notes_not_empty
  check (btrim(content) <> '' or photo_path is not null);
alter table public.project_notes drop constraint if exists project_notes_photo_in_company;
alter table public.project_notes add constraint project_notes_photo_in_company
  check (photo_path is null or photo_path like company_id::text || '/' || project_id::text || '/%');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chantier-photos', 'chantier-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Le premier dossier du chemin est l'identifiant de l'entreprise
create or replace function public.photo_company(p_name text)
returns uuid language plpgsql immutable as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end $$;

drop policy if exists "chantier_photos_select" on storage.objects;
create policy "chantier_photos_select" on storage.objects for select to authenticated
  using (bucket_id = 'chantier-photos' and (public.is_super_admin() or public.is_company_member(public.photo_company(name))));

drop policy if exists "chantier_photos_insert" on storage.objects;
create policy "chantier_photos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'chantier-photos' and public.is_company_member(public.photo_company(name)));

-- Suppression : celui qui a envoyé la photo, ou le patron / chef de chantier
drop policy if exists "chantier_photos_delete" on storage.objects;
create policy "chantier_photos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'chantier-photos' and (
    public.is_company_manager(public.photo_company(name))
    or (owner_id = auth.uid()::text and public.is_company_member(public.photo_company(name)))));

-- ------------------------------------------------------------
-- 3. Planning : qui est sur quel chantier, jour par jour
-- ------------------------------------------------------------
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, day)          -- une personne = un chantier par jour
);
create index if not exists idx_assignments_company_day on public.assignments(company_id, day);
create index if not exists idx_assignments_project on public.assignments(project_id);

-- La personne affectée doit appartenir à la même entreprise
create or replace function public.check_assignment_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = new.user_id and company_id = new.company_id) then
    raise exception 'Cette personne ne fait pas partie de l''entreprise';
  end if;
  return new;
end $$;
revoke all on function public.check_assignment_member() from public, anon, authenticated;

drop trigger if exists assignments_check_project on public.assignments;
create trigger assignments_check_project
  before insert or update of project_id, company_id on public.assignments
  for each row execute function public.check_project_same_company();
drop trigger if exists assignments_check_member on public.assignments;
create trigger assignments_check_member
  before insert or update of user_id, company_id on public.assignments
  for each row execute function public.check_assignment_member();

alter table public.assignments enable row level security;
revoke all on public.assignments from anon;
grant select, insert, update, delete on public.assignments to authenticated;

-- Toute l'équipe voit le planning ; seuls le patron et les chefs le modifient
drop policy if exists "assignments_select" on public.assignments;
create policy "assignments_select" on public.assignments for select to authenticated
  using (public.is_super_admin() or public.is_company_member(company_id));
drop policy if exists "assignments_insert" on public.assignments;
create policy "assignments_insert" on public.assignments for insert to authenticated
  with check (public.is_company_manager(company_id));
drop policy if exists "assignments_update" on public.assignments;
create policy "assignments_update" on public.assignments for update to authenticated
  using (public.is_company_manager(company_id)) with check (public.is_company_manager(company_id));
drop policy if exists "assignments_delete" on public.assignments;
create policy "assignments_delete" on public.assignments for delete to authenticated
  using (public.is_company_manager(company_id));
