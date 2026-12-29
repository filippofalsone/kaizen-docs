-- =====================================================================
--  13_kd_raci_ar.sql · Kaizen Docs 2.1.1 (App Kaizen 2.33)
--  Nella Matrice RACI c'è la lettera A/R (referente che esegue anche, valore "AR"):
--  vale come A e come R, quindi chi la ha è referente e vede i manuali di tutti i reparti.
--  Aggiorna kd_io e kd_adm_collaboratori. Si può rieseguire.
-- =====================================================================
create or replace function public.kd_io()
returns table (id bigint, nome text, email text, ruolo text, reparto text, admin boolean, referente boolean, reparti text[], kaizen boolean)
language plpgsql security definer set search_path to 'public'
as $$
declare em text := nullif(lower(auth.jwt() ->> 'email'), ''); p record; c public.kd_collaboratori;
begin
  if em is null then return; end if;
  select pe.name, pe.role, coalesce(pe.is_admin,false) or coalesce(pe.super_user,false) as adm into p
    from public.people pe where lower(pe.email) = em and pe.active limit 1;
  select * into c from public.kd_collaboratori k where k.email = em;
  if c.id is null and p.name is not null then
    -- al primo accesso le due richieste di apertura arrivano insieme: chi arriva secondo non deve andare in errore
    begin
      insert into public.kd_collaboratori (nome, email, ruolo) values (p.name, em, nullif(p.role,''));
    exception when unique_violation then null;
    end;
    select * into c from public.kd_collaboratori k where k.email = em;
  end if;
  if c.id is null or not c.attivo then return; end if;
  return query select c.id, c.nome, c.email, c.ruolo, c.reparto,
    c.admin or coalesce(p.adm, false),
    p.name is not null and exists (select 1 from public.raci r where r.persona = p.name and r.lettera in ('A','R','AR')),
    array(select distinct a from (
        select c.reparto as a where coalesce(c.reparto,'') <> ''
        union select ca.area from public.raci r join public.categorie ca on ca.id = r.categoria where p.name is not null and r.persona = p.name
      ) x where a is not null order by a),
    p.name is not null;
end $$;

create or replace function public.kd_adm_collaboratori()
returns table (id bigint, nome text, email text, ruolo text, reparto text, attivo boolean, admin boolean, ultimo_accesso timestamptz, kaizen boolean, kaizen_admin boolean, referente boolean)
language plpgsql security definer set search_path to 'public'
as $$
begin
  perform public.kd_admin_id();
  -- le persone del Kaizen compaiono anche se non sono ancora entrate in Kaizen Docs
  insert into public.kd_collaboratori (nome, email, ruolo)
    select pe.name, lower(pe.email), nullif(pe.role,'') from public.people pe
    where pe.active and coalesce(pe.email,'') ~ '@' and not exists (select 1 from public.kd_collaboratori k where k.email = lower(pe.email))
  on conflict do nothing;
  return query select k.id, k.nome, k.email, k.ruolo, k.reparto, k.attivo, k.admin, k.ultimo_accesso,
      pe.name is not null, coalesce(pe.is_admin,false) or coalesce(pe.super_user,false),
      pe.name is not null and exists (select 1 from public.raci r where r.persona = pe.name and r.lettera in ('A','R','AR'))
    from public.kd_collaboratori k left join public.people pe on lower(pe.email) = k.email and pe.active
    order by k.nome;
end $$;

revoke all on function public.kd_io() from public, anon;
grant execute on function public.kd_io() to authenticated;
revoke all on function public.kd_adm_collaboratori() from public, anon;
grant execute on function public.kd_adm_collaboratori() to authenticated;
