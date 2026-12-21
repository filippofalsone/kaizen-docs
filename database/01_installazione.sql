-- =====================================================================
--  KAIZEN DOCS – INSTALLAZIONE DEL DATABASE (struttura della versione 1.2.0)
--  Tabelle man_*, funzioni, regole di accesso e permessi, ricavati il
--  21/12/2026 dal database in uso (progetto Supabase "kaizen-thegustibus-prova").
--  Dopo questo script eseguire 02_avvio_veloce.sql (versione 1.3.0).
--
--  Come si usa su un progetto Supabase nuovo:
--   1) Database > Extensions: attivare pgcrypto (schema "extensions")
--   2) SQL Editor > incolla tutto > Run
--   3) Inserire il primo collaboratore amministratore (tabella man_collaboratori)
--   4) Entrare in Kaizen Docs e cambiare SUBITO il codice di accesso da Gestione:
--      lo script imposta il codice provvisorio "cambiami".
--  Si può rieseguire: non cancella e non sovrascrive dati.
-- =====================================================================

-- 1. TABELLE

create table if not exists public.man_collaboratori (
  id bigint generated always as identity not null,
  nome text not null,
  telefono text not null,
  ruolo text,
  attivo boolean default true not null,
  admin boolean default false not null,
  ultimo_accesso timestamp with time zone,
  creato_il timestamp with time zone default now() not null,
  constraint man_collaboratori_pkey PRIMARY KEY (id),
  constraint man_collaboratori_telefono_check CHECK ((telefono ~ '^[0-9]{10,15}$'::text)),
  constraint man_collaboratori_telefono_key UNIQUE (telefono)
);
alter table public.man_collaboratori enable row level security;

create table if not exists public.man_manuali (
  id bigint not null,
  titolo text not null,
  sottotitolo text,
  ordine integer default 0 not null,
  creato_il timestamp with time zone default now() not null,
  constraint man_manuali_pkey PRIMARY KEY (id)
);
alter table public.man_manuali enable row level security;

create table if not exists public.man_revisioni (
  id bigint generated always as identity not null,
  codice text not null,
  data_doc text,
  note text,
  parti jsonb default '[]'::jsonb not null,
  attiva boolean default false not null,
  pubblicata_il timestamp with time zone default now() not null,
  pubblicata_da bigint,
  manuale_id bigint default 1 not null,
  constraint man_revisioni_pkey PRIMARY KEY (id),
  constraint man_revisioni_manuale_id_fkey FOREIGN KEY (manuale_id) REFERENCES public.man_manuali(id),
  constraint man_revisioni_pubblicata_da_fkey FOREIGN KEY (pubblicata_da) REFERENCES public.man_collaboratori(id)
);
create unique index if not exists man_revisioni_una_attiva_per_manuale ON public.man_revisioni USING btree (manuale_id) WHERE attiva;
alter table public.man_revisioni enable row level security;

create table if not exists public.man_sezioni (
  id bigint generated always as identity not null,
  revisione_id bigint not null,
  ordine integer not null,
  sez_id text not null,
  parte_id text not null,
  numero text,
  titolo text not null,
  intro boolean default false not null,
  sub jsonb default '[]'::jsonb not null,
  html text not null,
  testo text not null,
  riservata boolean default false not null,
  constraint man_sezioni_pkey PRIMARY KEY (id),
  constraint man_sezioni_revisione_id_sez_id_key UNIQUE (revisione_id, sez_id),
  constraint man_sezioni_revisione_id_fkey FOREIGN KEY (revisione_id) REFERENCES public.man_revisioni(id) ON DELETE CASCADE
);
alter table public.man_sezioni enable row level security;

create table if not exists public.man_letture (
  revisione_id bigint not null,
  collaboratore_id bigint not null,
  letto_il timestamp with time zone default now() not null,
  constraint man_letture_pkey PRIMARY KEY (revisione_id, collaboratore_id),
  constraint man_letture_collaboratore_id_fkey FOREIGN KEY (collaboratore_id) REFERENCES public.man_collaboratori(id) ON DELETE CASCADE,
  constraint man_letture_revisione_id_fkey FOREIGN KEY (revisione_id) REFERENCES public.man_revisioni(id) ON DELETE CASCADE
);
alter table public.man_letture enable row level security;

create table if not exists public.man_allegati (
  id bigint generated always as identity not null,
  titolo text not null,
  sez_id text,
  nome_file text not null,
  dimensione integer not null,
  stampabile boolean default true not null,
  dati text not null,
  caricato_il timestamp with time zone default now() not null,
  caricato_da bigint,
  solo_admin boolean default false not null,
  constraint man_allegati_pkey PRIMARY KEY (id),
  constraint man_allegati_caricato_da_fkey FOREIGN KEY (caricato_da) REFERENCES public.man_collaboratori(id)
);
alter table public.man_allegati enable row level security;

create table if not exists public.man_sessioni (
  token_hash text not null,
  collaboratore_id bigint not null,
  creata_il timestamp with time zone default now() not null,
  scade_il timestamp with time zone default (now() + '120 days'::interval) not null,
  constraint man_sessioni_pkey PRIMARY KEY (token_hash),
  constraint man_sessioni_collaboratore_id_fkey FOREIGN KEY (collaboratore_id) REFERENCES public.man_collaboratori(id) ON DELETE CASCADE
);
alter table public.man_sessioni enable row level security;

create table if not exists public.man_tentativi (
  telefono text not null,
  quando timestamp with time zone default now() not null
);
create index if not exists man_tentativi_tel ON public.man_tentativi USING btree (telefono, quando);
alter table public.man_tentativi enable row level security;

create table if not exists public.man_impostazioni (
  chiave text not null,
  valore text not null,
  aggiornato_il timestamp with time zone default now() not null,
  constraint man_impostazioni_pkey PRIMARY KEY (chiave)
);
alter table public.man_impostazioni enable row level security;

-- 2. FUNZIONI (le pagine lavorano solo attraverso queste)
set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.man_accedi(p_telefono text, p_codice text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_tel text := public.man_norm_tel(p_telefono);
        v_id bigint; v_tok text;
begin
  delete from public.man_tentativi where quando < now() - interval '1 day';
  if (select count(*) from public.man_tentativi where telefono = v_tel and quando > now() - interval '15 minutes') >= 5 then
    raise exception 'Troppi tentativi. Riprova tra 15 minuti.';
  end if;
  if not exists (select 1 from public.man_impostazioni where chiave = 'codice_accesso'
                 and valore = extensions.crypt(coalesce(p_codice,''), valore)) then
    insert into public.man_tentativi (telefono) values (v_tel);
    return null;
  end if;
  select id into v_id from public.man_collaboratori where telefono = v_tel and attivo;
  if v_id is null then
    insert into public.man_tentativi (telefono) values (v_tel);
    return null;
  end if;
  v_tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.man_sessioni (token_hash, collaboratore_id) values (encode(extensions.digest(v_tok, 'sha256'), 'hex'), v_id);
  delete from public.man_sessioni where scade_il < now();
  return v_tok;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_allegato_elimina(p_token text, p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.man_sess_admin(p_token);
  delete from public.man_allegati where id = p_id;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_allegato_modifica(p_token text, p_id bigint, p_titolo text, p_sez_id text, p_stampabile boolean, p_solo_admin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.man_sess_admin(p_token);
  update public.man_allegati set titolo = trim(p_titolo), sez_id = nullif(p_sez_id,''),
    stampabile = coalesce(p_stampabile, true), solo_admin = coalesce(p_solo_admin, false) where id = p_id;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_allegato_salva(p_token text, p_titolo text, p_sez_id text, p_nome text, p_dati text, p_stampabile boolean, p_solo_admin boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me bigint := public.man_sess_admin(p_token); v_id bigint;
begin
  if length(p_dati) > 14000000 then raise exception 'File troppo grande (massimo 10 MB).'; end if;
  insert into public.man_allegati (titolo, sez_id, nome_file, dimensione, stampabile, solo_admin, dati, caricato_da)
  values (trim(p_titolo), nullif(p_sez_id,''), p_nome, (length(p_dati) * 3 / 4)::int, coalesce(p_stampabile, true), coalesce(p_solo_admin, false), p_dati, v_me)
  returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_attivo(p_token text, p_id bigint, p_attivo boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me bigint := public.man_sess_admin(p_token);
begin
  if p_id = v_me and not p_attivo then raise exception 'Non puoi disattivare te stesso.'; end if;
  update public.man_collaboratori set attivo = p_attivo where id = p_id;
  if not p_attivo then delete from public.man_sessioni where collaboratore_id = p_id; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_codice(p_token text, p_nuovo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  perform public.man_sess_admin(p_token);
  if coalesce(p_nuovo,'') !~ '^[0-9A-Za-z]{6,20}$' then raise exception 'Il codice deve avere almeno 6 caratteri (lettere o cifre).'; end if;
  update public.man_impostazioni set valore = extensions.crypt(p_nuovo, extensions.gen_salt('bf')), aggiornato_il = now()
  where chiave = 'codice_accesso';
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_collaboratori(p_token text)
 RETURNS SETOF public.man_collaboratori
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.man_sess_admin(p_token);
  return query select * from public.man_collaboratori order by nome;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_letture(p_token text, p_revisione bigint)
 RETURNS SETOF public.man_letture
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.man_sess_admin(p_token);
  return query select * from public.man_letture where revisione_id = p_revisione;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_manuale_salva(p_token text, p_id bigint, p_titolo text, p_sottotitolo text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id bigint;
begin
  perform public.man_sess_admin(p_token);
  if p_id is null then
    select coalesce(max(id), 0) + 1 into v_id from public.man_manuali;
    insert into public.man_manuali (id, titolo, sottotitolo, ordine) values (v_id, trim(p_titolo), nullif(trim(p_sottotitolo),''), v_id);
  else
    v_id := p_id;
    update public.man_manuali set titolo = trim(p_titolo), sottotitolo = nullif(trim(p_sottotitolo),'') where id = p_id;
  end if;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_pubblica(p_token text, p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb)
 RETURNS bigint
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.man_adm_pubblica_in(p_token, 1, p_codice, p_data, p_note, p_parti, p_sezioni)
$function$;

CREATE OR REPLACE FUNCTION public.man_adm_pubblica_in(p_token text, p_manuale bigint, p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me bigint := public.man_sess_admin(p_token); v_id bigint;
begin
  if not exists (select 1 from public.man_manuali where id = p_manuale) then raise exception 'Manuale inesistente'; end if;
  update public.man_revisioni set attiva = false where attiva and manuale_id = p_manuale;
  insert into public.man_revisioni (manuale_id, codice, data_doc, note, parti, attiva, pubblicata_da)
  values (p_manuale, p_codice, p_data, p_note, p_parti, true, v_me) returning id into v_id;
  insert into public.man_sezioni (revisione_id, ordine, sez_id, parte_id, numero, titolo, intro, sub, html, testo, riservata)
  select v_id, (s->>'ordine')::int, s->>'sez_id', s->>'parte_id', s->>'numero', s->>'titolo',
         coalesce((s->>'intro')::boolean, false), coalesce(s->'sub', '[]'), s->>'html', s->>'testo',
         public.man_e_riservata(s->>'titolo')
  from jsonb_array_elements(p_sezioni) s;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.man_adm_salva(p_token text, p_id bigint, p_nome text, p_telefono text, p_ruolo text, p_admin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.man_sess_admin(p_token);
  if p_id is null then
    insert into public.man_collaboratori (nome, telefono, ruolo, admin)
    values (trim(p_nome), public.man_norm_tel(p_telefono), nullif(p_ruolo,''), coalesce(p_admin,false));
  else
    update public.man_collaboratori set nome = trim(p_nome), telefono = public.man_norm_tel(p_telefono),
      ruolo = nullif(p_ruolo,''), admin = coalesce(p_admin,false) where id = p_id;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.man_allegati_elenco(p_token text)
 RETURNS TABLE(id bigint, titolo text, sez_id text, nome_file text, dimensione integer, stampabile boolean, solo_admin boolean, caricato_il timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v bigint := public.man_sess(p_token); v_admin boolean;
begin
  if v is null then raise exception 'non autorizzato'; end if;
  select c.admin into v_admin from public.man_collaboratori c where c.id = v;
  return query select a.id, a.titolo, a.sez_id, a.nome_file, a.dimensione, a.stampabile, a.solo_admin, a.caricato_il
    from public.man_allegati a where not a.solo_admin or v_admin order by a.titolo;
end $function$;

CREATE OR REPLACE FUNCTION public.man_allegato_dati(p_token text, p_id bigint)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v bigint := public.man_sess(p_token); v_admin boolean;
begin
  if v is null then raise exception 'non autorizzato'; end if;
  select c.admin into v_admin from public.man_collaboratori c where c.id = v;
  return (select dati from public.man_allegati a where a.id = p_id and (not a.solo_admin or v_admin));
end $function$;

CREATE OR REPLACE FUNCTION public.man_conferma(p_token text, p_revisione bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v bigint := public.man_sess(p_token);
begin
  if v is null then raise exception 'non autorizzato'; end if;
  insert into public.man_letture (revisione_id, collaboratore_id) values (p_revisione, v) on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.man_conferma_lettura(p_revisione bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.man_mio_id() is null then raise exception 'non autorizzato'; end if;
  insert into public.man_letture (revisione_id, collaboratore_id) values (p_revisione, public.man_mio_id())
  on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.man_e_riservata(p_titolo text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(p_titolo,'') ~* '(chiave delle risposte|chiave di correzione|\[solo admin\])'
$function$;

CREATE OR REPLACE FUNCTION public.man_esci(p_token text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  delete from public.man_sessioni where token_hash = encode(extensions.digest(coalesce(p_token,''), 'sha256'), 'hex')
$function$;

CREATE OR REPLACE FUNCTION public.man_hook_solo_collaboratori(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(event->'user'->>'phone','') = '' then
    return '{}'::jsonb;
  end if;
  if exists (select 1 from public.man_collaboratori
             where attivo and telefono = regexp_replace(coalesce(event->'user'->>'phone',''), '\D', '', 'g')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'message', 'Numero non autorizzato: chiedi al tuo responsabile di abilitarti.', 'http_code', 403));
end $function$;

CREATE OR REPLACE FUNCTION public.man_manuali_elenco(p_token text)
 RETURNS SETOF public.man_manuali
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.man_sess(p_token) is null then raise exception 'non autorizzato'; end if;
  return query select * from public.man_manuali order by ordine, id;
end $function$;

CREATE OR REPLACE FUNCTION public.man_mia_lettura(p_token text, p_revisione bigint)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select letto_il from public.man_letture where revisione_id = p_revisione and collaboratore_id = public.man_sess(p_token)
$function$;

CREATE OR REPLACE FUNCTION public.man_mio_id()
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select id from public.man_collaboratori
  where attivo and telefono = regexp_replace(coalesce(auth.jwt()->>'phone',''), '\D', '', 'g')
$function$;

CREATE OR REPLACE FUNCTION public.man_norm_tel(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case when d ~ '^00' then substr(d, 3) when length(d) <= 10 then '39' || d else d end
  from (select regexp_replace(coalesce(p,''), '\D', '', 'g') as d) x
$function$;

CREATE OR REPLACE FUNCTION public.man_profilo(p_token text)
 RETURNS SETOF public.man_collaboratori
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v bigint := public.man_sess(p_token);
begin
  if v is null then return; end if;
  update public.man_collaboratori set ultimo_accesso = now() where id = v;
  return query select * from public.man_collaboratori where id = v;
end $function$;

CREATE OR REPLACE FUNCTION public.man_pubblica_revisione(p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id bigint;
begin
  if not public.man_sono_admin() then raise exception 'solo gli amministratori possono pubblicare'; end if;
  update public.man_revisioni set attiva = false where attiva;
  insert into public.man_revisioni (codice, data_doc, note, parti, attiva, pubblicata_da)
  values (p_codice, p_data, p_note, p_parti, true, public.man_mio_id()) returning id into v_id;
  insert into public.man_sezioni (revisione_id, ordine, sez_id, parte_id, numero, titolo, intro, sub, html, testo, riservata)
  select v_id, (s->>'ordine')::int, s->>'sez_id', s->>'parte_id', s->>'numero', s->>'titolo',
         coalesce((s->>'intro')::boolean, false), coalesce(s->'sub', '[]'), s->>'html', s->>'testo',
         public.man_e_riservata(s->>'titolo')
  from jsonb_array_elements(p_sezioni) s;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.man_registra_accesso()
 RETURNS SETOF public.man_collaboratori
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.man_collaboratori set ultimo_accesso = now() where id = public.man_mio_id();
  return query select * from public.man_collaboratori where id = public.man_mio_id();
end $function$;

CREATE OR REPLACE FUNCTION public.man_revisioni_elenco(p_token text)
 RETURNS SETOF public.man_revisioni
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.man_sess(p_token) is null then raise exception 'non autorizzato'; end if;
  return query select * from public.man_revisioni where manuale_id = 1 order by id desc;
end $function$;

CREATE OR REPLACE FUNCTION public.man_revisioni_tutte(p_token text)
 RETURNS SETOF public.man_revisioni
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.man_sess(p_token) is null then raise exception 'non autorizzato'; end if;
  return query select * from public.man_revisioni order by manuale_id, id desc;
end $function$;

CREATE OR REPLACE FUNCTION public.man_sess(p_token text)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select s.collaboratore_id from public.man_sessioni s
  join public.man_collaboratori c on c.id = s.collaboratore_id and c.attivo
  where s.token_hash = encode(extensions.digest(coalesce(p_token,''), 'sha256'), 'hex') and s.scade_il > now()
$function$;

CREATE OR REPLACE FUNCTION public.man_sess_admin(p_token text)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v bigint;
begin
  select c.id into v from public.man_collaboratori c where c.id = public.man_sess(p_token) and c.admin;
  if v is null then raise exception 'non autorizzato'; end if;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.man_sezioni_di(p_token text, p_revisione bigint)
 RETURNS SETOF public.man_sezioni
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v bigint := public.man_sess(p_token); v_admin boolean;
begin
  if v is null then raise exception 'non autorizzato'; end if;
  select admin into v_admin from public.man_collaboratori where id = v;
  return query select * from public.man_sezioni
    where revisione_id = p_revisione and (not riservata or v_admin) order by ordine;
end $function$;

CREATE OR REPLACE FUNCTION public.man_sono_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select admin from public.man_collaboratori
    where attivo and telefono = regexp_replace(coalesce(auth.jwt()->>'phone',''), '\D', '', 'g')), false)
$function$;

reset check_function_bodies;

-- 3. REGOLE DI ACCESSO (usate solo con l'accesso via SMS; con il codice comune si passa dalle funzioni)
drop policy if exists "admin inserisce" on public.man_collaboratori;
create policy "admin inserisce" on public.man_collaboratori for insert to authenticated
  with check (public.man_sono_admin());
drop policy if exists "admin modifica" on public.man_collaboratori;
create policy "admin modifica" on public.man_collaboratori for update to authenticated
  using (public.man_sono_admin())
  with check (public.man_sono_admin());
drop policy if exists "vedi collaboratori" on public.man_collaboratori;
create policy "vedi collaboratori" on public.man_collaboratori for select to authenticated
  using (((id = public.man_mio_id()) OR public.man_sono_admin()));
drop policy if exists "vedi letture" on public.man_letture;
create policy "vedi letture" on public.man_letture for select to authenticated
  using (((collaboratore_id = public.man_mio_id()) OR public.man_sono_admin()));
drop policy if exists "leggi revisioni" on public.man_revisioni;
create policy "leggi revisioni" on public.man_revisioni for select to authenticated
  using ((public.man_mio_id() IS NOT NULL));
drop policy if exists "leggi sezioni" on public.man_sezioni;
create policy "leggi sezioni" on public.man_sezioni for select to authenticated
  using (((public.man_mio_id() IS NOT NULL) AND ((NOT riservata) OR public.man_sono_admin())));

-- 4. PERMESSI: nessun accesso diretto alle tabelle, solo alle funzioni
revoke all on public.man_collaboratori from anon, authenticated;
revoke all on public.man_manuali from anon, authenticated;
revoke all on public.man_revisioni from anon, authenticated;
revoke all on public.man_sezioni from anon, authenticated;
revoke all on public.man_letture from anon, authenticated;
revoke all on public.man_allegati from anon, authenticated;
revoke all on public.man_sessioni from anon, authenticated;
revoke all on public.man_tentativi from anon, authenticated;
revoke all on public.man_impostazioni from anon, authenticated;
revoke all on function public.man_accedi(p_telefono text, p_codice text) from public, anon, authenticated;
grant execute on function public.man_accedi(p_telefono text, p_codice text) to public, anon, authenticated;
revoke all on function public.man_adm_allegato_elimina(p_token text, p_id bigint) from public, anon, authenticated;
grant execute on function public.man_adm_allegato_elimina(p_token text, p_id bigint) to public, anon, authenticated;
revoke all on function public.man_adm_allegato_modifica(p_token text, p_id bigint, p_titolo text, p_sez_id text, p_stampabile boolean, p_solo_admin boolean) from public, anon, authenticated;
grant execute on function public.man_adm_allegato_modifica(p_token text, p_id bigint, p_titolo text, p_sez_id text, p_stampabile boolean, p_solo_admin boolean) to public, anon, authenticated;
revoke all on function public.man_adm_allegato_salva(p_token text, p_titolo text, p_sez_id text, p_nome text, p_dati text, p_stampabile boolean, p_solo_admin boolean) from public, anon, authenticated;
grant execute on function public.man_adm_allegato_salva(p_token text, p_titolo text, p_sez_id text, p_nome text, p_dati text, p_stampabile boolean, p_solo_admin boolean) to public, anon, authenticated;
revoke all on function public.man_adm_attivo(p_token text, p_id bigint, p_attivo boolean) from public, anon, authenticated;
grant execute on function public.man_adm_attivo(p_token text, p_id bigint, p_attivo boolean) to public, anon, authenticated;
revoke all on function public.man_adm_codice(p_token text, p_nuovo text) from public, anon, authenticated;
grant execute on function public.man_adm_codice(p_token text, p_nuovo text) to public, anon, authenticated;
revoke all on function public.man_adm_collaboratori(p_token text) from public, anon, authenticated;
grant execute on function public.man_adm_collaboratori(p_token text) to public, anon, authenticated;
revoke all on function public.man_adm_letture(p_token text, p_revisione bigint) from public, anon, authenticated;
grant execute on function public.man_adm_letture(p_token text, p_revisione bigint) to public, anon, authenticated;
revoke all on function public.man_adm_manuale_salva(p_token text, p_id bigint, p_titolo text, p_sottotitolo text) from public, anon, authenticated;
grant execute on function public.man_adm_manuale_salva(p_token text, p_id bigint, p_titolo text, p_sottotitolo text) to public, anon, authenticated;
revoke all on function public.man_adm_pubblica(p_token text, p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb) from public, anon, authenticated;
grant execute on function public.man_adm_pubblica(p_token text, p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb) to public, anon, authenticated;
revoke all on function public.man_adm_pubblica_in(p_token text, p_manuale bigint, p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb) from public, anon, authenticated;
grant execute on function public.man_adm_pubblica_in(p_token text, p_manuale bigint, p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb) to public, anon, authenticated;
revoke all on function public.man_adm_salva(p_token text, p_id bigint, p_nome text, p_telefono text, p_ruolo text, p_admin boolean) from public, anon, authenticated;
grant execute on function public.man_adm_salva(p_token text, p_id bigint, p_nome text, p_telefono text, p_ruolo text, p_admin boolean) to public, anon, authenticated;
revoke all on function public.man_allegati_elenco(p_token text) from public, anon, authenticated;
grant execute on function public.man_allegati_elenco(p_token text) to public, anon, authenticated;
revoke all on function public.man_allegato_dati(p_token text, p_id bigint) from public, anon, authenticated;
grant execute on function public.man_allegato_dati(p_token text, p_id bigint) to public, anon, authenticated;
revoke all on function public.man_conferma(p_token text, p_revisione bigint) from public, anon, authenticated;
grant execute on function public.man_conferma(p_token text, p_revisione bigint) to public, anon, authenticated;
revoke all on function public.man_conferma_lettura(p_revisione bigint) from public, anon, authenticated;
grant execute on function public.man_conferma_lettura(p_revisione bigint) to authenticated;
revoke all on function public.man_esci(p_token text) from public, anon, authenticated;
grant execute on function public.man_esci(p_token text) to public, anon, authenticated;
revoke all on function public.man_hook_solo_collaboratori(event jsonb) from public, anon, authenticated;
grant execute on function public.man_hook_solo_collaboratori(event jsonb) to supabase_auth_admin;
revoke all on function public.man_manuali_elenco(p_token text) from public, anon, authenticated;
grant execute on function public.man_manuali_elenco(p_token text) to public, anon, authenticated;
revoke all on function public.man_mia_lettura(p_token text, p_revisione bigint) from public, anon, authenticated;
grant execute on function public.man_mia_lettura(p_token text, p_revisione bigint) to public, anon, authenticated;
revoke all on function public.man_mio_id() from public, anon, authenticated;
grant execute on function public.man_mio_id() to authenticated;
revoke all on function public.man_profilo(p_token text) from public, anon, authenticated;
grant execute on function public.man_profilo(p_token text) to public, anon, authenticated;
revoke all on function public.man_pubblica_revisione(p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb) from public, anon, authenticated;
grant execute on function public.man_pubblica_revisione(p_codice text, p_data text, p_note text, p_parti jsonb, p_sezioni jsonb) to authenticated;
revoke all on function public.man_registra_accesso() from public, anon, authenticated;
grant execute on function public.man_registra_accesso() to authenticated;
revoke all on function public.man_revisioni_elenco(p_token text) from public, anon, authenticated;
grant execute on function public.man_revisioni_elenco(p_token text) to public, anon, authenticated;
revoke all on function public.man_revisioni_tutte(p_token text) from public, anon, authenticated;
grant execute on function public.man_revisioni_tutte(p_token text) to public, anon, authenticated;
revoke all on function public.man_sess(p_token text) from public, anon, authenticated;
revoke all on function public.man_sess_admin(p_token text) from public, anon, authenticated;
revoke all on function public.man_sezioni_di(p_token text, p_revisione bigint) from public, anon, authenticated;
grant execute on function public.man_sezioni_di(p_token text, p_revisione bigint) to public, anon, authenticated;
revoke all on function public.man_sono_admin() from public, anon, authenticated;
grant execute on function public.man_sono_admin() to authenticated;

-- 5. DATI DI PARTENZA
insert into public.man_manuali (id, titolo, ordine) values (1, 'Manuale operativo', 1) on conflict do nothing;
insert into public.man_impostazioni (chiave, valore) values ('codice_accesso', extensions.crypt('cambiami', extensions.gen_salt('bf')))
on conflict (chiave) do nothing;
