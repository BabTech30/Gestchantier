-- ============================================================
-- 016 — Support super-admin : mot de passe provisoire, fiche entreprise, journal
-- ============================================================
-- À exécuter après 015.
-- Les mots de passe ne sont jamais lisibles (chiffrement irréversible) :
-- le super-admin peut seulement en générer un nouveau, provisoire.

create table if not exists public.admin_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  uuid,
  action text not null,
  target text
);
alter table public.admin_log enable row level security;   -- aucune policy : accès par fonctions uniquement
revoke all on public.admin_log from anon, authenticated;

create or replace function public.admin_log_add(p_action text, p_target text)
returns void language sql security definer set search_path = public as $$
  insert into public.admin_log (actor, action, target) values (auth.uid(), p_action, p_target);
$$;
revoke all on function public.admin_log_add(text, text) from public, anon, authenticated;

create or replace function public.approve_company(p_company_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  update public.companies set status = 'active' where id = p_company_id and status = 'pending';
  update public.profiles set status = 'active' where company_id = p_company_id and status = 'pending';
  perform public.admin_log_add('Entreprise approuvée', (select name from public.companies where id = p_company_id));
end $$;

create or replace function public.reject_company(p_company_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  update public.companies set status = 'rejected' where id = p_company_id;
  perform public.admin_log_add('Entreprise rejetée', (select name from public.companies where id = p_company_id));
end $$;

create or replace function public.admin_set_company_status(p_company_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'Statut non autorisé'; end if;
  update public.companies set status = p_status where id = p_company_id and status in ('active', 'suspended');
  if not found then raise exception 'Entreprise introuvable, ou pas encore validée'; end if;
  perform public.admin_log_add(case p_status when 'suspended' then 'Entreprise suspendue' else 'Entreprise réactivée' end,
                               (select name from public.companies where id = p_company_id));
end $$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'Statut non autorisé'; end if;
  if p_user_id = auth.uid() then raise exception 'Tu ne peux pas suspendre ton propre compte'; end if;
  update public.profiles set status = p_status
  where id = p_user_id and role is distinct from 'super_admin' and status in ('active', 'suspended');
  if not found then raise exception 'Compte introuvable, ou pas encore actif'; end if;
  perform public.admin_log_add(case p_status when 'suspended' then 'Compte suspendu' else 'Compte réactivé' end,
                               (select email from public.profiles where id = p_user_id));
end $$;

-- Nouveau mot de passe provisoire pour un utilisateur bloqué (affiché une seule fois)
create or replace function public.admin_reset_password(p_user_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(12);
  temp text := '';
  target_email text;
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  if p_user_id = auth.uid() then raise exception 'Pour ton propre compte, utilise « Mon compte »'; end if;
  select email into target_email from public.profiles where id = p_user_id and role is distinct from 'super_admin';
  if target_email is null then raise exception 'Compte introuvable'; end if;
  for i in 0..11 loop
    temp := temp || substr(alphabet, 1 + get_byte(bytes, i) % length(alphabet), 1);
  end loop;
  update auth.users set encrypted_password = extensions.crypt(temp, extensions.gen_salt('bf')), updated_at = now() where id = p_user_id;
  delete from auth.sessions where user_id = p_user_id;   -- déconnecte les appareils en cours
  perform public.admin_log_add('Mot de passe réinitialisé', target_email);
  return temp;
end $$;
revoke all on function public.admin_reset_password(uuid) from public, anon;
grant execute on function public.admin_reset_password(uuid) to authenticated;

-- Fiche complète d'une entreprise
create or replace function public.admin_company_detail(p_company_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  return json_build_object(
    'company', (select row_to_json(c) from public.companies c where c.id = p_company_id),
    'members', (select coalesce(json_agg(x order by x.created_at), '[]'::json) from (
        select p.id, p.first_name, p.last_name, p.email, p.phone, p.role, p.status, p.created_at, p.last_seen_at, u.last_sign_in_at
        from public.profiles p join auth.users u on u.id = p.id where p.company_id = p_company_id) x),
    'projects', (select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
        select pr.name, pr.reference, pr.status, pr.client_name, pr.client_phone, pr.client_email, pr.address, pr.zip_code, pr.city,
               pr.start_date, pr.end_date, pr.budget_ht, pr.created_at
        from public.projects pr where pr.company_id = p_company_id) x),
    'counts', json_build_object(
        'todos_open', (select count(*) from public.todos where company_id = p_company_id and not done),
        'todos_done', (select count(*) from public.todos where company_id = p_company_id and done),
        'materials',  (select count(*) from public.materials where company_id = p_company_id),
        'tools',      (select count(*) from public.tools where company_id = p_company_id),
        'messages',   (select count(*) from public.announcements where company_id = p_company_id),
        'notes',      (select count(*) from public.project_notes where company_id = p_company_id),
        'invitations',(select count(*) from public.invitations where company_id = p_company_id and accepted_at is null)));
end $$;
revoke all on function public.admin_company_detail(uuid) from public, anon;
grant execute on function public.admin_company_detail(uuid) to authenticated;

create or replace function public.admin_recent_log()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super-admin'; end if;
  return (select coalesce(json_agg(x), '[]'::json) from (
    select l.at, l.action, l.target, p.email as actor_email
    from public.admin_log l left join public.profiles p on p.id = l.actor
    order by l.at desc limit 30) x);
end $$;
revoke all on function public.admin_recent_log() from public, anon;
grant execute on function public.admin_recent_log() to authenticated;
