-- ============================================================
-- 022 : INTERVENANTS ET SOUS-TRAITANTS
-- ============================================================
-- Un carnet d'intervenants par entreprise (sous-traitants, independants,
-- architecte, bureau d'etude...) avec leur metier et leur tarif habituel,
-- puis, chantier par chantier, leur role et le prix convenu.
--
-- Les prix sont confidentiels : seuls le patron et les chefs (et le
-- super-admin, comme pour le reste) y ont acces. Les compagnons ne
-- voient ni le carnet ni les prix.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Le carnet
-- ------------------------------------------------------------
create table public.contractors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,

  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind text not null default 'sous_traitant' check (kind in ('sous_traitant', 'intervenant')),
  trade text check (trade is null or char_length(trade) <= 80),               -- metier / role habituel
  contact_name text check (contact_name is null or char_length(contact_name) <= 120),
  phone text check (phone is null or char_length(phone) <= 30),
  email text check (email is null or char_length(email) <= 160),
  rate numeric(12,2) check (rate is null or rate >= 0),                       -- tarif habituel HT
  rate_unit text not null default 'jour' check (rate_unit in ('heure', 'jour', 'forfait', 'm2')),
  notes text check (notes is null or char_length(notes) <= 2000),

  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_contractors_company_id on public.contractors(company_id);
create trigger contractors_updated_at
  before update on public.contractors
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------
-- 2. Leur place sur chaque chantier
-- ------------------------------------------------------------
create table public.project_contractors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  contractor_id uuid not null references public.contractors(id) on delete cascade,

  role text check (role is null or char_length(role) <= 120),                 -- ce qu'il fait sur ce chantier
  price_ht numeric(12,2) check (price_ht is null or price_ht >= 0),           -- prix convenu HT
  status text not null default 'prevu' check (status in ('prevu', 'en_cours', 'termine', 'paye')),
  start_date date,
  end_date date,
  notes text check (notes is null or char_length(notes) <= 2000),
  check (start_date is null or end_date is null or end_date >= start_date),

  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_project_contractors_company_id on public.project_contractors(company_id);
create index idx_project_contractors_project_id on public.project_contractors(project_id);
create index idx_project_contractors_contractor_id on public.project_contractors(contractor_id);
create trigger project_contractors_updated_at
  before update on public.project_contractors
  for each row execute function public.handle_updated_at();

-- Le chantier ET l'intervenant doivent appartenir a la meme entreprise que la ligne :
-- impossible de rattacher l'intervenant d'une autre entreprise, meme en forgeant la demande.
create trigger project_contractors_check_project
  before insert or update of project_id, company_id on public.project_contractors
  for each row execute function public.check_project_same_company();

create or replace function public.check_contractor_same_company()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.contractors
    where id = new.contractor_id and company_id = new.company_id
  ) then
    raise exception 'Intervenant introuvable dans cette entreprise';
  end if;
  return new;
end;
$$;
revoke all on function public.check_contractor_same_company() from public, anon, authenticated;

create trigger project_contractors_check_contractor
  before insert or update of contractor_id, company_id on public.project_contractors
  for each row execute function public.check_contractor_same_company();

-- Une ligne ne change jamais d'entreprise
create or replace function public.keep_company_id()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.company_id is distinct from old.company_id then
    raise exception 'Changement d''entreprise interdit';
  end if;
  return new;
end;
$$;
revoke all on function public.keep_company_id() from public, anon, authenticated;

create trigger contractors_keep_company
  before update of company_id on public.contractors
  for each row execute function public.keep_company_id();
create trigger project_contractors_keep_company
  before update of company_id on public.project_contractors
  for each row execute function public.keep_company_id();

-- ------------------------------------------------------------
-- 3. Acces : patron et chefs uniquement
-- ------------------------------------------------------------
alter table public.contractors enable row level security;
alter table public.project_contractors enable row level security;

revoke all on public.contractors, public.project_contractors from public, anon, authenticated;
grant select, insert, update, delete on public.contractors, public.project_contractors to authenticated;

create policy "contractors_select" on public.contractors for select to authenticated
  using (public.is_super_admin() or public.is_company_manager(company_id));
create policy "contractors_insert" on public.contractors for insert to authenticated
  with check (public.is_company_manager(company_id));
create policy "contractors_update" on public.contractors for update to authenticated
  using      (public.is_company_manager(company_id))
  with check (public.is_company_manager(company_id));
create policy "contractors_delete" on public.contractors for delete to authenticated
  using (public.is_company_manager(company_id));

create policy "project_contractors_select" on public.project_contractors for select to authenticated
  using (public.is_super_admin() or public.is_company_manager(company_id));
create policy "project_contractors_insert" on public.project_contractors for insert to authenticated
  with check (public.is_company_manager(company_id));
create policy "project_contractors_update" on public.project_contractors for update to authenticated
  using      (public.is_company_manager(company_id))
  with check (public.is_company_manager(company_id));
create policy "project_contractors_delete" on public.project_contractors for delete to authenticated
  using (public.is_company_manager(company_id));
