-- =====================================================================
--  10_kd_installazione.sql · Kaizen Docs 2.0
--  Kaizen Docs nel database della App Kaizen (tabelle e funzioni kd_*).
--   - Accesso con email e password personale (Supabase Auth), come la App Kaizen:
--     le persone del Kaizen entrano con lo stesso account.
--   - Reparti = aree della Matrice RACI (tabella categorie).
--   - Chi vede cosa:
--       amministratore (Docs, oppure amministratore/super user del Kaizen): tutto, ed è l'unico che pubblica;
--       referente (lettera A o R nella Matrice RACI): i manuali di tutti i reparti;
--       collaboratore: i manuali del proprio reparto (quello assegnato in Gestione e,
--       per le persone del Kaizen, le aree dove hanno una lettera nella Matrice),
--       più le "parti comuni" di ogni manuale, visibili a tutti.
--   - Le sezioni riservate (chiavi delle risposte, "[solo admin]") restano solo agli amministratori.
--  Serve: tabelle people, raci, categorie della App Kaizen.
--  Convive con le tabelle man_* di Kaizen Docs 1.x (nomi diversi). Si può rieseguire.
-- =====================================================================

-- 1. TABELLE
create table if not exists public.kd_collaboratori (
  id bigint generated always as identity primary key,
  nome text not null,
  email text not null,
  ruolo text,
  reparto text,
  attivo boolean not null default true,
  admin boolean not null default false,
  ultimo_accesso timestamptz,
  creato_il timestamptz not null default now(),
  constraint kd_collaboratori_email_check check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
create unique index if not exists kd_collaboratori_email_key on public.kd_collaboratori (email);
alter table public.kd_collaboratori enable row level security;

create table if not exists public.kd_manuali (
  id bigint primary key,
  titolo text not null,
  sottotitolo text,
  ordine integer not null default 0,
  reparti text[] not null default '{}',
  parti_comuni text[] not null default '{}',
  creato_il timestamptz not null default now()
);
alter table public.kd_manuali enable row level security;

create table if not exists public.kd_revisioni (
  id bigint generated always as identity primary key,
  manuale_id bigint not null references public.kd_manuali(id),
  codice text not null,
  data_doc text,
  note text,
  parti jsonb not null default '[]',
  attiva boolean not null default false,
  pubblicata_il timestamptz not null default now(),
  pubblicata_da bigint references public.kd_collaboratori(id)
);
create unique index if not exists kd_revisioni_una_attiva on public.kd_revisioni (manuale_id) where attiva;
alter table public.kd_revisioni enable row level security;

create table if not exists public.kd_sezioni (
  id bigint generated always as identity primary key,
  revisione_id bigint not null references public.kd_revisioni(id) on delete cascade,
  ordine integer not null,
  sez_id text not null,
  parte_id text not null,
  numero text,
  titolo text not null,
  intro boolean not null default false,
  sub jsonb not null default '[]',
  html text not null,
  testo text not null,
  riservata boolean not null default false,
  unique (revisione_id, sez_id)
);
alter table public.kd_sezioni enable row level security;

create table if not exists public.kd_letture (
  revisione_id bigint not null references public.kd_revisioni(id) on delete cascade,
  collaboratore_id bigint not null references public.kd_collaboratori(id) on delete cascade,
  letto_il timestamptz not null default now(),
  primary key (revisione_id, collaboratore_id)
);
alter table public.kd_letture enable row level security;

create table if not exists public.kd_allegati (
  id bigint generated always as identity primary key,
  titolo text not null,
  sez_id text,
  nome_file text not null,
  dimensione integer not null,
  stampabile boolean not null default true,
  solo_admin boolean not null default false,
  dati text not null,
  caricato_il timestamptz not null default now(),
  caricato_da bigint references public.kd_collaboratori(id)
);
alter table public.kd_allegati enable row level security;
-- Nessuna regola di lettura diretta: le pagine lavorano solo con le funzioni qui sotto.

-- 2. CHI SONO (dall'accesso: email del token)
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

create or replace function public.kd_sono_admin()
returns boolean language sql security definer set search_path to 'public'
as $$ select coalesce((select admin from public.kd_io()), false) $$;

create or replace function public.kd_admin_id()
returns bigint language plpgsql security definer set search_path to 'public'
as $$ declare v bigint; begin select i.id into v from public.kd_io() i where i.admin; if v is null then raise exception 'non autorizzato'; end if; return v; end $$;

-- il manuale si vede tutto?  (le parti comuni si vedono comunque)
create or replace function public.kd_vede_tutto(p_reparti text[], p_admin boolean, p_ref boolean, p_miei text[])
returns boolean language sql immutable set search_path to 'public'
as $$ select p_admin or p_ref or coalesce(p_reparti, '{}') && coalesce(p_miei, '{}') $$;

create or replace function public.kd_e_riservata(p_titolo text)
returns boolean language sql immutable set search_path to 'public'
as $$ select coalesce(p_titolo,'') ~* '(chiave delle risposte|chiave di correzione|\[solo admin\])' $$;

-- 3. LETTURA
create or replace function public.kd_avvio()
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare i record;
begin
  select * into i from public.kd_io();
  if i.id is null then return null; end if;
  update public.kd_collaboratori set ultimo_accesso = now() where id = i.id;
  return jsonb_build_object(
    'me', jsonb_build_object('id', i.id, 'nome', i.nome, 'email', i.email, 'ruolo', i.ruolo, 'reparto', i.reparto, 'admin', i.admin,
                             'referente', i.referente, 'reparti', to_jsonb(i.reparti), 'kaizen', i.kaizen),
    'manuali', coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('completo', public.kd_vede_tutto(m.reparti, i.admin, i.referente, i.reparti)) order by m.ordine, m.id)
                         from public.kd_manuali m
                         where public.kd_vede_tutto(m.reparti, i.admin, i.referente, i.reparti) or cardinality(m.parti_comuni) > 0), '[]'::jsonb),
    'revisioni', coalesce((select jsonb_agg(to_jsonb(r) order by r.manuale_id, r.id desc) from public.kd_revisioni r
                           join public.kd_manuali m on m.id = r.manuale_id
                           where r.attiva and (public.kd_vede_tutto(m.reparti, i.admin, i.referente, i.reparti) or cardinality(m.parti_comuni) > 0)), '[]'::jsonb),
    'letture', coalesce((select jsonb_object_agg(l.revisione_id::text, l.letto_il) from public.kd_letture l
                         join public.kd_revisioni r on r.id = l.revisione_id and r.attiva where l.collaboratore_id = i.id), '{}'::jsonb),
    'allegati', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'titolo', a.titolo, 'sez_id', a.sez_id, 'nome_file', a.nome_file,
                            'dimensione', a.dimensione, 'stampabile', a.stampabile, 'solo_admin', a.solo_admin, 'caricato_il', a.caricato_il) order by a.titolo)
                          from public.kd_allegati a where not a.solo_admin or i.admin), '[]'::jsonb),
    'aree', case when i.admin then coalesce((select jsonb_agg(x.area order by x.o) from (select area, min(ordine) o from public.categorie where attiva group by area) x), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

create or replace function public.kd_sezioni_visibili(p_solo_attive boolean, p_revisione bigint)
returns table (revisione_id bigint, ordine integer, sez_id text, parte_id text, numero text, titolo text, intro boolean, sub jsonb, html text, testo text, riservata boolean)
language plpgsql security definer set search_path to 'public'
as $$
declare i record;
begin
  select * into i from public.kd_io();
  if i.id is null then raise exception 'non autorizzato'; end if;
  return query
    select s.revisione_id, s.ordine, s.sez_id, s.parte_id, s.numero, s.titolo, s.intro, s.sub, s.html, s.testo, s.riservata
    from public.kd_sezioni s join public.kd_revisioni r on r.id = s.revisione_id join public.kd_manuali m on m.id = r.manuale_id
    where (case when p_solo_attive then r.attiva else r.id = p_revisione end)
      and (public.kd_vede_tutto(m.reparti, i.admin, i.referente, i.reparti) or s.parte_id = any(m.parti_comuni))
      and (not s.riservata or i.admin)
    order by m.ordine, m.id, s.ordine;
end $$;

-- sezioni di tutti i manuali in vigore, senza il testo per la ricerca (lo ricava il telefono)
create or replace function public.kd_sezioni_attive()
returns table (revisione_id bigint, ordine integer, sez_id text, parte_id text, numero text, titolo text, intro boolean, sub jsonb, html text, riservata boolean)
language sql security definer set search_path to 'public'
as $$ select revisione_id, ordine, sez_id, parte_id, numero, titolo, intro, sub, html, riservata from public.kd_sezioni_visibili(true, null) $$;

create or replace function public.kd_sezioni_di(p_revisione bigint)
returns table (revisione_id bigint, ordine integer, sez_id text, parte_id text, numero text, titolo text, intro boolean, sub jsonb, html text, testo text, riservata boolean)
language sql security definer set search_path to 'public'
as $$ select * from public.kd_sezioni_visibili(false, p_revisione) $$;

create or replace function public.kd_revisioni_tutte()
returns setof public.kd_revisioni language plpgsql security definer set search_path to 'public'
as $$
declare i record;
begin
  select * into i from public.kd_io();
  if i.id is null then raise exception 'non autorizzato'; end if;
  return query select r.* from public.kd_revisioni r join public.kd_manuali m on m.id = r.manuale_id
    where public.kd_vede_tutto(m.reparti, i.admin, i.referente, i.reparti) or cardinality(m.parti_comuni) > 0
    order by r.manuale_id, r.id desc;
end $$;

create or replace function public.kd_mia_lettura(p_revisione bigint)
returns timestamptz language sql security definer set search_path to 'public'
as $$ select l.letto_il from public.kd_letture l where l.revisione_id = p_revisione and l.collaboratore_id = (select id from public.kd_io()) $$;

create or replace function public.kd_conferma(p_revisione bigint)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare v bigint := (select id from public.kd_io());
begin
  if v is null then raise exception 'non autorizzato'; end if;
  insert into public.kd_letture (revisione_id, collaboratore_id) values (p_revisione, v) on conflict do nothing;
end $$;

create or replace function public.kd_allegato_dati(p_id bigint)
returns text language sql security definer set search_path to 'public'
as $$ select a.dati from public.kd_allegati a, public.kd_io() i where a.id = p_id and (not a.solo_admin or i.admin) $$;

-- 4. GESTIONE (solo amministratori)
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

create or replace function public.kd_adm_salva(p_id bigint, p_nome text, p_email text, p_ruolo text, p_reparto text, p_admin boolean)
returns bigint language plpgsql security definer set search_path to 'public'
as $$
declare v bigint; em text := lower(trim(coalesce(p_email,'')));
begin
  perform public.kd_admin_id();
  if coalesce(trim(p_nome),'') = '' then raise exception 'Scrivi il nome.'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email non valida.'; end if;
  if nullif(p_reparto,'') is not null and not exists (select 1 from public.categorie where area = p_reparto) then raise exception 'Reparto sconosciuto.'; end if;
  if p_id is null then
    if exists (select 1 from public.kd_collaboratori where email = em) then raise exception 'Email già presente.'; end if;
    insert into public.kd_collaboratori (nome, email, ruolo, reparto, admin) values (trim(p_nome), em, nullif(p_ruolo,''), nullif(p_reparto,''), coalesce(p_admin,false)) returning id into v;
  else
    update public.kd_collaboratori set nome = trim(p_nome), email = em, ruolo = nullif(p_ruolo,''), reparto = nullif(p_reparto,''), admin = coalesce(p_admin,false) where id = p_id;
    v := p_id;
  end if;
  return v;
end $$;

create or replace function public.kd_adm_attivo(p_id bigint, p_attivo boolean)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare v bigint := public.kd_admin_id();
begin
  if p_id = v and not p_attivo then raise exception 'Non puoi disattivare te stesso.'; end if;
  update public.kd_collaboratori set attivo = p_attivo where id = p_id;
end $$;

create or replace function public.kd_adm_letture(p_revisione bigint)
returns setof public.kd_letture language plpgsql security definer set search_path to 'public'
as $$ begin perform public.kd_admin_id(); return query select * from public.kd_letture where revisione_id = p_revisione; end $$;

create or replace function public.kd_adm_manuale_salva(p_id bigint, p_titolo text, p_sottotitolo text)
returns bigint language plpgsql security definer set search_path to 'public'
as $$
declare v bigint;
begin
  perform public.kd_admin_id();
  if p_id is null then
    select coalesce(max(id), 0) + 1 into v from public.kd_manuali;
    insert into public.kd_manuali (id, titolo, sottotitolo, ordine) values (v, trim(p_titolo), nullif(trim(p_sottotitolo),''), v);
  else
    v := p_id;
    update public.kd_manuali set titolo = trim(p_titolo), sottotitolo = nullif(trim(p_sottotitolo),'') where id = p_id;
  end if;
  return v;
end $$;

create or replace function public.kd_adm_manuale_reparti(p_id bigint, p_reparti text[], p_parti_comuni text[])
returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  perform public.kd_admin_id();
  if exists (select 1 from unnest(coalesce(p_reparti,'{}')) a where not exists (select 1 from public.categorie c where c.area = a)) then raise exception 'Reparto sconosciuto.'; end if;
  update public.kd_manuali set reparti = coalesce(p_reparti,'{}'), parti_comuni = coalesce(p_parti_comuni,'{}') where id = p_id;
end $$;

create or replace function public.kd_adm_pubblica_in(p_manuale bigint, p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb)
returns bigint language plpgsql security definer set search_path to 'public'
as $$
declare v_me bigint := public.kd_admin_id(); v_id bigint;
begin
  if not exists (select 1 from public.kd_manuali where id = p_manuale) then raise exception 'Manuale inesistente'; end if;
  update public.kd_revisioni set attiva = false where attiva and manuale_id = p_manuale;
  insert into public.kd_revisioni (manuale_id, codice, data_doc, note, parti, attiva, pubblicata_da)
  values (p_manuale, p_codice, p_data, p_note, p_parti, true, v_me) returning id into v_id;
  insert into public.kd_sezioni (revisione_id, ordine, sez_id, parte_id, numero, titolo, intro, sub, html, testo, riservata)
  select v_id, (s->>'ordine')::int, s->>'sez_id', s->>'parte_id', s->>'numero', s->>'titolo',
         coalesce((s->>'intro')::boolean, false), coalesce(s->'sub', '[]'), s->>'html', s->>'testo', public.kd_e_riservata(s->>'titolo')
  from jsonb_array_elements(p_sezioni) s;
  return v_id;
end $$;

create or replace function public.kd_adm_allegato_salva(p_titolo text, p_sez_id text, p_nome text, p_dati text, p_stampabile boolean, p_solo_admin boolean)
returns bigint language plpgsql security definer set search_path to 'public'
as $$
declare v_me bigint := public.kd_admin_id(); v_id bigint;
begin
  if length(p_dati) > 14000000 then raise exception 'File troppo grande (massimo 10 MB).'; end if;
  insert into public.kd_allegati (titolo, sez_id, nome_file, dimensione, stampabile, solo_admin, dati, caricato_da)
  values (trim(p_titolo), nullif(p_sez_id,''), p_nome, (length(p_dati) * 3 / 4)::int, coalesce(p_stampabile, true), coalesce(p_solo_admin, false), p_dati, v_me)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.kd_adm_allegato_modifica(p_id bigint, p_titolo text, p_sez_id text, p_stampabile boolean, p_solo_admin boolean)
returns void language plpgsql security definer set search_path to 'public'
as $$ begin perform public.kd_admin_id();
  update public.kd_allegati set titolo = trim(p_titolo), sez_id = nullif(p_sez_id,''), stampabile = coalesce(p_stampabile, true), solo_admin = coalesce(p_solo_admin, false) where id = p_id; end $$;

create or replace function public.kd_adm_allegato_elimina(p_id bigint)
returns void language plpgsql security definer set search_path to 'public'
as $$ begin perform public.kd_admin_id(); delete from public.kd_allegati where id = p_id; end $$;

-- 5. PERMESSI: solo chi ha fatto l'accesso, e solo attraverso le funzioni
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'kd\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on public.kd_collaboratori, public.kd_manuali, public.kd_revisioni, public.kd_sezioni, public.kd_letture, public.kd_allegati from anon, authenticated;
