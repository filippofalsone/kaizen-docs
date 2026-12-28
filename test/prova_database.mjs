// Prova del database di Kaizen Docs con PGlite (Postgres in memoria).
// Installa 01 + 02 due volte, crea collaboratori e manuali di prova (dati inventati)
// e controlla che man_avvio e man_sezioni_attive diano gli stessi dati delle funzioni di prima.
// Uso: node test/prova_database.mjs   (serve @electric-sql/pglite: npm i nella cartella test)
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const QUI = path.dirname(fileURLToPath(import.meta.url)); const DB = path.join(QUI, '..', 'database');
const base = process.env.PGLITE_DIR || path.join(QUI, 'node_modules/@electric-sql/pglite/dist');
const { PGlite } = await import(base + '/index.js'); const { pgcrypto } = await import(base + '/contrib/pgcrypto.js');
const db = new PGlite({ extensions: { pgcrypto } });
const ko = []; const ok = (c, m) => { console.log(' ', c ? '✓' : '✗', m); if (!c) ko.push(m); };
await db.exec(`create role anon nologin; create role authenticated nologin; create role supabase_auth_admin nologin;
create schema extensions; create extension pgcrypto schema extensions; create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;`);
const leggi = f => fs.readFileSync(path.join(DB, f), 'utf8');
try { for (let i = 0; i < 2; i++) { await db.exec(leggi('01_installazione.sql')); await db.exec(leggi('02_avvio_veloce.sql')); } ok(true, 'installazione e aggiornamento eseguiti due volte'); }
catch (e) { ok(false, 'installazione: ' + e.message); console.log('ERRORI', ko); process.exit(1); }
const q = async (s, p) => (await db.query(s, p)).rows;
await db.exec(`insert into man_collaboratori (nome, telefono, admin) values ('Anna Prova','393330000001',true),('Bruno Prova','393330000002',false)`);
const tokA = (await q(`select public.man_accedi('3330000001','cambiami') t`))[0].t;
const tokB = (await q(`select public.man_accedi('3330000002','cambiami') t`))[0].t;
ok(tokA && tokB, 'accesso con numero e codice provvisorio');
const sez = (n, ris) => ({ ordine: n, sez_id: 's' + n, parte_id: 'p1', numero: '1.' + n, titolo: ris ? 'Chiave delle risposte' : 'Sezione ' + n, intro: false, sub: [], html: '<p>Testo <b>' + n + '</b></p><ul><li>uno</li><li>due</li></ul>', testo: 'Testo ' + n + ' uno due' });
await q(`select public.man_adm_pubblica_in($1, 1, '1.0', '1 dicembre 2026', 'prima', '[{"id":"p1","num":"1","title":"Parte 1"}]'::jsonb, $2::jsonb)`, [tokA, JSON.stringify([sez(1), sez(2), sez(3, true)])]);
const idM2 = (await q(`select public.man_adm_manuale_salva($1, null, 'Secondo manuale', 'Cucina') id`, [tokA]))[0].id;
await q(`select public.man_adm_pubblica_in($1, $2, '2.0', '2 dicembre 2026', '', '[{"id":"p1","num":"1","title":"Parte 1"}]'::jsonb, $3::jsonb)`, [tokA, idM2, JSON.stringify([sez(1), sez(2)])]);
await q(`select public.man_adm_pubblica_in($1, 1, '1.1', '3 dicembre 2026', 'seconda', '[{"id":"p1","num":"1","title":"Parte 1"}]'::jsonb, $2::jsonb)`, [tokA, JSON.stringify([sez(1), sez(2), sez(3, true), sez(4)])]);
const revs = await q(`select id, manuale_id, codice from man_revisioni where attiva order by manuale_id`);
await q(`select public.man_conferma($1, $2)`, [tokB, revs[0].id]);
for (const [nome, tok, adm] of [['amministratore', tokA, true], ['collaboratore', tokB, false]]) {
  const a = (await q(`select public.man_avvio($1) a`, [tok]))[0].a;
  const nuove = await q(`select * from public.man_sezioni_attive($1)`, [tok]);
  let vecchie = [];
  for (const r of revs) vecchie = vecchie.concat((await q(`select * from public.man_sezioni_di($1,$2)`, [tok, r.id])));
  ok(a && a.me && a.me.admin === adm, `${nome}: man_avvio restituisce chi sei`);
  ok(a.manuali.length === 2 && a.revisioni.length === 2 && a.revisioni.every(r => r.attiva), `${nome}: 2 manuali e solo le revisioni in vigore`);
  ok(JSON.stringify(nuove.map(x => [x.revisione_id, x.sez_id, x.html])) === JSON.stringify(vecchie.map(x => [x.revisione_id, x.sez_id, x.html])), `${nome}: stesse sezioni delle funzioni di prima (${nuove.length})`);
  ok(!('testo' in (nuove[0] || {})), `${nome}: le sezioni non portano più il testo doppio`);
  const ris = nuove.some(x => x.riservata);
  ok(adm ? ris : !ris, `${nome}: sezioni riservate ${adm ? 'visibili' : 'nascoste'}`);
  const lett = Object.keys(a.letture || {});
  ok(adm ? lett.length === 0 : (lett.length === 1 && lett[0] === String(revs[0].id)), `${nome}: prese visione giuste`);
}
const nul = (await q(`select public.man_avvio('falso') a`))[0].a;
ok(nul === null, 'token falso: man_avvio non restituisce niente');
let errore = ''; try { await q(`select * from public.man_sezioni_attive('falso')`); } catch (e) { errore = e.message; }
ok(/non autorizzato/.test(errore), 'token falso: sezioni non autorizzate');
const g = await q(`select has_function_privilege('anon','public.man_avvio(text)','execute') a, has_table_privilege('anon','public.man_sezioni','select') b`);
ok(g[0].a && !g[0].b, 'chi non ha fatto l\'accesso usa solo le funzioni, non le tabelle');
// 2.0: copia dei manuali dalle tabelle man_* alle kd_* (script 11)
await db.exec(`create table public.people (name text primary key, role text default '', email text unique, active boolean not null default true, is_admin boolean not null default false, super_user boolean not null default false);
create table public.categorie (id text primary key, area text not null, nome text not null unique, ordine int not null default 0, attiva boolean not null default true);
create table public.raci (categoria text, persona text, lettera text, primary key (categoria, persona));`);
try { await db.exec(leggi('10_kd_installazione.sql')); for (let i = 0; i < 2; i++) await db.exec(leggi('11_kd_copia_da_1x.sql')); ok(true, 'script 10 e 11 eseguiti (11 due volte)'); }
catch (e) { ok(false, 'script 11: ' + e.message); }
const cc = (await q(`select (select count(*) from man_revisioni)::int a, (select count(*) from kd_revisioni)::int b, (select count(*) from man_sezioni)::int c, (select count(*) from kd_sezioni)::int d,
  (select count(*) from kd_revisioni where attiva)::int e, (select reparti from kd_manuali where id=1) f`))[0];
ok(cc.a === cc.b && cc.c === cc.d && cc.e === 2, `copiate ${cc.b} revisioni e ${cc.d} sezioni, una sola copia anche rieseguendo`);
ok(cc.f.join('|') === 'Sala|Formazione e procedure', 'reparti assegnati al Manuale Operativo Unico');
console.log('ERRORI', ko); process.exit(ko.length ? 1 : 0);
