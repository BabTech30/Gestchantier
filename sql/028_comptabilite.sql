-- ============================================================
-- 028 : la comptabilité — les justificatifs du patron (tickets, factures) en photo
-- ============================================================
-- Un justificatif = une photo, un type, une date, une description, un montant facultatif.
-- Seul le patron de l'entreprise les voit et les range : ni chef, ni compagnon, ni intervenant,
-- ni le super-admin (ce sont les comptes de l'artisan, pas ceux de la plateforme).
-- Les photos vivent dans un coffre à part de celui des chantiers, qui, lui, est ouvert à toute l'équipe.

-- ------------------------------------------------------------
-- 1. Le patron d'une entreprise active (après son code, s'il a la double authentification)
-- ------------------------------------------------------------
create or replace function public.is_company_owner(p_company_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (
    select 1 from public.profiles p join public.companies c on c.id = p.company_id
    where p.id = auth.uid() and p.company_id = p_company_id and p.role = 'admin'
      and p.status = 'active' and c.status = 'active'
  );
$$;
revoke all on function public.is_company_owner(uuid) from public, anon;
grant execute on function public.is_company_owner(uuid) to authenticated;

-- ------------------------------------------------------------
-- 2. Les justificatifs
-- ------------------------------------------------------------
create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('carburant', 'repas', 'perso', 'achat', 'entretien', 'administratif')),
  day date not null default ((now() at time zone 'Europe/Paris')::date) check (day between date '2000-01-01' and date '2100-01-01'),
  note text not null default '' check (char_length(note) <= 500),
  amount numeric(10,2) check (amount >= 0 and amount < 1000000),
  -- la photo est rangée dans le dossier de l'entreprise : <company_id>/<fichier>.jpg
  photo_path text not null unique,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint receipts_photo_in_company check (photo_path like company_id::text || '/%' and char_length(photo_path) <= 200)
);
create index idx_receipts_company_day on public.receipts(company_id, day desc);
create trigger receipts_updated_at before update on public.receipts
  for each row execute function public.handle_updated_at();
create trigger receipts_keep_company before update of company_id on public.receipts
  for each row execute function public.keep_company_id();

alter table public.receipts enable row level security;
revoke all on public.receipts from public, anon, authenticated;
grant select, insert, update, delete on public.receipts to authenticated;

create policy "receipts_select" on public.receipts for select to authenticated
  using (public.is_company_owner(company_id));
create policy "receipts_insert" on public.receipts for insert to authenticated
  with check (public.is_company_owner(company_id));
create policy "receipts_update" on public.receipts for update to authenticated
  using      (public.is_company_owner(company_id))
  with check (public.is_company_owner(company_id));
create policy "receipts_delete" on public.receipts for delete to authenticated
  using (public.is_company_owner(company_id));

-- ------------------------------------------------------------
-- 3. Le coffre des photos : privé, des photos seulement, 5 Mo au plus
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('justificatifs', 'justificatifs', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Le premier dossier du chemin est l'identifiant de l'entreprise (photo_company, sql/018)
drop policy if exists "justificatifs_select" on storage.objects;
create policy "justificatifs_select" on storage.objects for select to authenticated
  using (bucket_id = 'justificatifs' and public.is_company_owner(public.photo_company(name)));

drop policy if exists "justificatifs_insert" on storage.objects;
create policy "justificatifs_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'justificatifs' and public.is_company_owner(public.photo_company(name)));

drop policy if exists "justificatifs_delete" on storage.objects;
create policy "justificatifs_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'justificatifs' and public.is_company_owner(public.photo_company(name)));
