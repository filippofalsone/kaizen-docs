-- =====================================================================
--  12_kd_proposte.sql · Kaizen Docs 2.2 + App Kaizen 2.33
--  Documenti da revisionare: chiudendo una storia, il responsabile può allegare
--  un PDF da pubblicare in Kaizen Docs. Va nella scheda «Da revisionare»
--  della Gestione: un amministratore lo valida e lo pubblica tra le schede,
--  oppure lo rimanda indietro con una nota (il responsabile riceve un
--  promemoria nella App Kaizen).
--  Serve: 10_kd_installazione.sql e le tabelle people, stories, tasks della App.
--  Solo aggiunte. Si può rieseguire.
-- =====================================================================
create table if not exists public.kd_proposte (
  id bigint generated always as identity primary key,
  storia text not null,
  proposto_da text not null,
  titolo text not null,
  nota text,
  nome_file text not null,
  dimensione integer not null,
  dati text not null,
  stato text not null default 'da revisionare',
  esito_nota text,
  deciso_da text,
  deciso_il timestamptz,
  allegato_id bigint references public.kd_allegati(id) on delete set null,
  creato_il timestamptz not null default now(),
  constraint kd_proposte_stato_check check (stato in ('da revisionare','pubblicata','rimandata'))
);
create index if not exists kd_proposte_storia on public.kd_proposte (storia);
alter table public.kd_proposte enable row level security;

-- il responsabile della storia propone un PDF (dalla App Kaizen)
create or replace function public.kd_proponi(p_storia text, p_titolo text, p_nota text, p_nome text, p_dati text)
returns bigint language plpgsql security definer set search_path to 'public'
as $$
declare em text := nullif(lower(auth.jwt() ->> 'email'), ''); v_nome text; v_id bigint;
begin
  select pe.name into v_nome from public.people pe where lower(pe.email) = em and pe.active;
  if v_nome is null then raise exception 'non autorizzato'; end if;
  if not exists (select 1 from public.stories s where s.id = p_storia and s.owner = v_nome) then
    raise exception 'Solo il responsabile della storia può proporre un documento.';
  end if;
  if coalesce(trim(p_titolo),'') = '' then raise exception 'Scrivi il titolo del documento.'; end if;
  if coalesce(p_nome,'') !~* '\.pdf$' or left(coalesce(p_dati,''), 7) <> 'JVBERi0' then raise exception 'Serve un file PDF.'; end if;
  if length(p_dati) > 14000000 then raise exception 'File troppo grande (massimo 10 MB).'; end if;
  insert into public.kd_proposte (storia, proposto_da, titolo, nota, nome_file, dimensione, dati)
  values (p_storia, v_nome, trim(p_titolo), nullif(trim(coalesce(p_nota,'')),''), p_nome, (length(p_dati) * 3 / 4)::int, p_dati)
  returning id into v_id;
  return v_id;
end $$;

-- stato dei documenti proposti, per le schede delle storie nella App Kaizen (senza il file)
create or replace function public.kd_proposte_storie()
returns table (id bigint, storia text, titolo text, stato text, esito_nota text, deciso_da text, deciso_il timestamptz, creato_il timestamptz)
language plpgsql security definer set search_path to 'public'
as $$
begin
  if not exists (select 1 from public.people pe where lower(pe.email) = nullif(lower(auth.jwt() ->> 'email'), '') and pe.active) then raise exception 'non autorizzato'; end if;
  return query select p.id, p.storia, p.titolo, p.stato, p.esito_nota, p.deciso_da, p.deciso_il, p.creato_il from public.kd_proposte p order by p.id;
end $$;

-- Gestione di Kaizen Docs (solo amministratori)
create or replace function public.kd_adm_proposte()
returns table (id bigint, storia text, storia_titolo text, proposto_da text, titolo text, nota text, nome_file text, dimensione integer, stato text, esito_nota text, deciso_da text, deciso_il timestamptz, creato_il timestamptz)
language plpgsql security definer set search_path to 'public'
as $$
begin
  perform public.kd_admin_id();
  return query select p.id, p.storia, s.title, p.proposto_da, p.titolo, p.nota, p.nome_file, p.dimensione, p.stato, p.esito_nota, p.deciso_da, p.deciso_il, p.creato_il
    from public.kd_proposte p left join public.stories s on s.id = p.storia
    order by (p.stato = 'da revisionare') desc, p.id desc;
end $$;

create or replace function public.kd_adm_proposta_dati(p_id bigint)
returns text language plpgsql security definer set search_path to 'public'
as $$ begin perform public.kd_admin_id(); return (select dati from public.kd_proposte where id = p_id); end $$;

create or replace function public.kd_adm_proposta_pubblica(p_id bigint, p_titolo text, p_sez_id text, p_stampabile boolean, p_solo_admin boolean)
returns bigint language plpgsql security definer set search_path to 'public'
as $$
declare v_me bigint := public.kd_admin_id(); v_nome text; r public.kd_proposte; v_all bigint;
begin
  select * into r from public.kd_proposte where id = p_id for update;
  if r.id is null then raise exception 'Documento inesistente.'; end if;
  if r.stato <> 'da revisionare' then raise exception 'Documento già deciso.'; end if;
  select nome into v_nome from public.kd_collaboratori where id = v_me;
  insert into public.kd_allegati (titolo, sez_id, nome_file, dimensione, stampabile, solo_admin, dati, caricato_da)
  values (coalesce(nullif(trim(p_titolo),''), r.titolo), nullif(p_sez_id,''), r.nome_file, r.dimensione, coalesce(p_stampabile, true), coalesce(p_solo_admin, false), r.dati, v_me)
  returning id into v_all;
  update public.kd_proposte set stato = 'pubblicata', deciso_da = v_nome, deciso_il = now(), allegato_id = v_all where id = p_id;
  return v_all;
end $$;

-- rimandato indietro: nasce un promemoria per il responsabile della storia nella App Kaizen
create or replace function public.kd_adm_proposta_rimanda(p_id bigint, p_nota text)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare v_me bigint := public.kd_admin_id(); v_nome text; r public.kd_proposte; v_ris boolean;
begin
  if coalesce(trim(p_nota),'') = '' then raise exception 'Scrivi che cosa va sistemato.'; end if;
  select * into r from public.kd_proposte where id = p_id for update;
  if r.id is null then raise exception 'Documento inesistente.'; end if;
  if r.stato <> 'da revisionare' then raise exception 'Documento già deciso.'; end if;
  select nome into v_nome from public.kd_collaboratori where id = v_me;
  update public.kd_proposte set stato = 'rimandata', esito_nota = trim(p_nota), deciso_da = v_nome, deciso_il = now() where id = p_id;
  select coalesce(riservata, false) into v_ris from public.stories where id = r.storia;
  insert into public.tasks (id, descr, story, owner, due, status, prio, cad, note, tipo, riservata, creato_da)
  values ('t' || (extract(epoch from clock_timestamp()) * 1000)::bigint || floor(random() * 1000)::int,
          'Sistemare il documento «' || r.titolo || '» della storia ' || r.storia || ' e riproporlo',
          null, r.proposto_da, current_date + 3, 'aperta', 'Media', 'Una tantum',
          '[documento rimandato da ' || coalesce(v_nome, 'amministratore') || ' il ' || to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY') || '] ' || trim(p_nota),
          'Promemoria', coalesce(v_ris, false), v_nome);
end $$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('kd_proponi','kd_proposte_storie','kd_adm_proposte','kd_adm_proposta_dati','kd_adm_proposta_pubblica','kd_adm_proposta_rimanda') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on public.kd_proposte from anon, authenticated;
