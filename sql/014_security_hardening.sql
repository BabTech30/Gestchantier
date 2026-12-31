-- ============================================================
-- Migration 014 : Durcissement avant ouverture a des testeurs
-- ============================================================
-- Corrige :
--   1. Un admin d'entreprise pouvait se donner le role super_admin,
--      changer d'entreprise, ou s'activer lui-meme.
--   2. Un admin pouvait valider sa propre entreprise (status), et tout
--      user pouvait inserer une entreprise deja "active".
--   3. La lecture des invitations echouait sur Supabase : la policy
--      lisait auth.users, interdit au role "authenticated".
--      Et tous les membres pouvaient lire les liens d'invitation.
--   4. Les chantiers restaient modifiables par un compte non actif.
--   5. Le nom/prenom saisi a l'inscription etait perdu quand la
--      confirmation d'email est activee.
--   6. Le seed 003 etait refuse par le trigger de protection.

-- ============================================================
-- 1. PROFILES : champs sensibles
-- ============================================================
create or replace function public.protect_profile_sensitive_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- Operation interne (RPC SECURITY DEFINER, SQL Editor) : les requetes de
  -- l'API s'executent toujours avec le role "authenticated" ou "anon".
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if public.is_super_admin() then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.company_id is distinct from old.company_id then
    raise exception 'Modification non autorisee';
  end if;

  if new.role is distinct from old.role or new.status is distinct from old.status then
    -- Un admin ACTIF gere ses chefs et ouvriers, jamais lui-meme
    -- ni un autre admin, et ne peut pas creer d'admin.
    if old.id = auth.uid()
       or not public.is_company_manager(old.company_id)
       or public.get_my_role() is distinct from 'admin'
       or old.role is null or old.role not in ('chef', 'ouvrier')
       or new.role is null or new.role not in ('chef', 'ouvrier') then
      raise exception 'Modification du role ou du statut non autorisee';
    end if;
  end if;

  return new;
end;
$$;

-- ============================================================
-- 2. COMPANIES : creation par RPC uniquement, statut protege
-- ============================================================
drop policy if exists "companies_insert" on public.companies;
create policy "companies_insert" on public.companies for insert to authenticated
  with check (public.is_super_admin());

create or replace function public.protect_company_status()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.status is distinct from old.status
     and not public.is_super_admin() then
    raise exception 'Seul le super-admin peut changer le statut d''une entreprise';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_company_status on public.companies;
create trigger protect_company_status
  before update on public.companies
  for each row execute function public.protect_company_status();

-- ============================================================
-- 3. INVITATIONS : visibles par l'admin de l'entreprise seulement
-- ============================================================
-- Le destinataire n'a pas besoin de lire la table : accept_invitation
-- (SECURITY DEFINER) verifie le token et l'email.
drop policy if exists "invitations_select" on public.invitations;
create policy "invitations_select" on public.invitations for select to authenticated
  using (
    public.is_super_admin()
    or (public.get_my_role() = 'admin' and public.is_company_member(company_id))
  );

-- ============================================================
-- 4. PROJECTS : comptes actifs uniquement
-- ============================================================
drop policy if exists "projects_insert" on public.projects;
create policy "projects_insert" on public.projects for insert to authenticated
  with check (public.is_super_admin() or public.is_company_manager(company_id));

drop policy if exists "projects_update" on public.projects;
create policy "projects_update" on public.projects for update to authenticated
  using      (public.is_super_admin() or public.is_company_manager(company_id))
  with check (public.is_super_admin() or public.is_company_manager(company_id));

drop policy if exists "projects_delete" on public.projects;
create policy "projects_delete" on public.projects for delete to authenticated
  using (
    public.is_super_admin()
    or (public.get_my_role() = 'admin' and public.is_company_member(company_id))
  );

-- ============================================================
-- 5. INSCRIPTION : conserver nom et prenom
-- ============================================================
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
    nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'last_name'), '')
  );
  return new;
end;
$$;

-- ============================================================
-- 6. INVITATIONS : seul un admin ACTIF peut inviter
-- ============================================================
create or replace function public.check_inviter_active()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.is_super_admin()
     and not public.is_company_member(new.company_id) then
    raise exception 'Ton entreprise doit d''abord etre validee';
  end if;
  return new;
end;
$$;

drop trigger if exists invitations_check_inviter on public.invitations;
create trigger invitations_check_inviter
  before insert on public.invitations
  for each row execute function public.check_inviter_active();

-- ============================================================
-- 7. DROITS : rien pour les visiteurs non connectes
-- ============================================================
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- La vue ne sert qu'a lire
revoke all on public.projects_safe from authenticated;
grant select on public.projects_safe to authenticated;

-- Les fonctions de trigger ne doivent pas etre appelables par l'API
revoke execute on function
  public.handle_new_user(),
  public.handle_updated_at(),
  public.protect_profile_sensitive_fields(),
  public.protect_company_status(),
  public.check_project_same_company(),
  public.check_todo_assignee(),
  public.check_inviter_active()
from authenticated;
