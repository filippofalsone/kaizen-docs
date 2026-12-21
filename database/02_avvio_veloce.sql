-- =====================================================================
--  02_avvio_veloce.sql · Kaizen Docs 1.3.0
--  Apertura più veloce: due funzioni nuove che restituiscono in una sola
--  richiesta quello che prima arrivava con 10 richieste in fila.
--   - man_avvio(token): chi sei, manuali, revisioni in vigore, le tue prese
--     visione e l'elenco delle schede PDF (senza il contenuto dei file).
--   - man_sezioni_attive(token): le sezioni di tutti i manuali in vigore,
--     senza il testo per la ricerca (lo ricava il telefono: metà dei dati).
--  Le regole restano le stesse delle funzioni di prima: sessione valida,
--  sezioni e schede riservate visibili solo agli amministratori.
--  Solo aggiunte: la versione 1.2.0 continua a funzionare. Si può rieseguire.
-- =====================================================================
create or replace function public.man_avvio(p_token text)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare v bigint := public.man_sess(p_token); v_admin boolean;
begin
  if v is null then return null; end if;
  update public.man_collaboratori set ultimo_accesso = now() where id = v;
  select admin into v_admin from public.man_collaboratori where id = v;
  return jsonb_build_object(
    'me', (select to_jsonb(c) from public.man_collaboratori c where c.id = v),
    'manuali', coalesce((select jsonb_agg(to_jsonb(m) order by m.ordine, m.id) from public.man_manuali m), '[]'::jsonb),
    'revisioni', coalesce((select jsonb_agg(to_jsonb(r) order by r.manuale_id, r.id desc) from public.man_revisioni r where r.attiva), '[]'::jsonb),
    'letture', coalesce((select jsonb_object_agg(l.revisione_id::text, l.letto_il)
                         from public.man_letture l join public.man_revisioni r on r.id = l.revisione_id and r.attiva
                         where l.collaboratore_id = v), '{}'::jsonb),
    'allegati', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'titolo', a.titolo, 'sez_id', a.sez_id, 'nome_file', a.nome_file,
                            'dimensione', a.dimensione, 'stampabile', a.stampabile, 'solo_admin', a.solo_admin, 'caricato_il', a.caricato_il) order by a.titolo)
                          from public.man_allegati a where not a.solo_admin or v_admin), '[]'::jsonb)
  );
end $$;

create or replace function public.man_sezioni_attive(p_token text)
returns table (revisione_id bigint, ordine integer, sez_id text, parte_id text, numero text, titolo text,
               intro boolean, sub jsonb, html text, riservata boolean)
language plpgsql stable security definer set search_path to 'public'
as $$
declare v bigint := public.man_sess(p_token); v_admin boolean;
begin
  if v is null then raise exception 'non autorizzato'; end if;
  select c.admin into v_admin from public.man_collaboratori c where c.id = v;
  return query
    select s.revisione_id, s.ordine, s.sez_id, s.parte_id, s.numero, s.titolo, s.intro, s.sub, s.html, s.riservata
    from public.man_sezioni s join public.man_revisioni r on r.id = s.revisione_id and r.attiva
    where not s.riservata or v_admin
    order by r.manuale_id, s.ordine;
end $$;

revoke all on function public.man_avvio(text) from public;
revoke all on function public.man_sezioni_attive(text) from public;
grant execute on function public.man_avvio(text) to anon, authenticated;
grant execute on function public.man_sezioni_attive(text) to anon, authenticated;

-- permessi che l'app non usa (si lavora solo con le funzioni qui sopra)
revoke truncate, references, trigger on public.man_collaboratori, public.man_letture, public.man_revisioni, public.man_sezioni from anon, authenticated;
