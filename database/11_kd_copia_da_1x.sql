-- =====================================================================
--  11_kd_copia_da_1x.sql · Kaizen Docs 2.0
--  Copia manuali, revisioni, sezioni e schede PDF dalle tabelle man_* (Kaizen Docs 1.x)
--  alle tabelle kd_* (2.0), NELLO STESSO database. Le tabelle man_* non vengono toccate.
--  Poi assegna i reparti ai tre manuali (proposta approvata il 28/12/2026):
--    1 Manuale Operativo Unico          -> Sala · Formazione e procedure
--                                          parti comuni a tutti: 1, 2, 3, 7, 8
--    2 Manuale operativo di reparto     -> Cucina e produzione · HACCP e pizzeria
--    3 Manuale di inserimento e formaz. -> Cucina e produzione · Formazione e procedure
--  I collaboratori NON si copiano (1.x usa il telefono, 2.0 l'email).
--  Le prese visione non si copiano: con la 2.0 ognuno conferma di nuovo.
--  Serve 10_kd_installazione.sql. Si può rieseguire: copia solo se kd_manuali è vuota.
-- =====================================================================
do $$
declare r record; v_new bigint;
begin
  if to_regclass('public.man_manuali') is null or exists (select 1 from public.kd_manuali) then
    raise notice 'Niente da copiare (man_* assenti o kd_manuali già pieno)';
  else
    insert into public.kd_manuali (id, titolo, sottotitolo, ordine, creato_il)
      select id, titolo, sottotitolo, ordine, creato_il from public.man_manuali;
    for r in select * from public.man_revisioni order by id loop
      insert into public.kd_revisioni (manuale_id, codice, data_doc, note, parti, attiva, pubblicata_il)
        values (r.manuale_id, r.codice, r.data_doc, r.note, r.parti, r.attiva, r.pubblicata_il) returning id into v_new;
      insert into public.kd_sezioni (revisione_id, ordine, sez_id, parte_id, numero, titolo, intro, sub, html, testo, riservata)
        select v_new, ordine, sez_id, parte_id, numero, titolo, intro, sub, html, testo, riservata from public.man_sezioni where revisione_id = r.id;
    end loop;
    insert into public.kd_allegati (titolo, sez_id, nome_file, dimensione, stampabile, solo_admin, dati, caricato_il)
      select titolo, sez_id, nome_file, dimensione, stampabile, solo_admin, dati, caricato_il from public.man_allegati order by id;
  end if;
end $$;

-- reparti (solo se non già assegnati: le scelte fatte poi in Gestione non vengono toccate)
update public.kd_manuali set reparti = '{Sala,"Formazione e procedure"}', parti_comuni = '{parte-1,parte-2,parte-3,parte-7,parte-8}'
  where id = 1 and reparti = '{}';
update public.kd_manuali set reparti = '{"Cucina e produzione","HACCP e pizzeria"}' where id = 2 and reparti = '{}';
update public.kd_manuali set reparti = '{"Cucina e produzione","Formazione e procedure"}' where id = 3 and reparti = '{}';
