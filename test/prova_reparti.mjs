// Prova del database di Kaizen Docs 2.0 (script 10): accesso con email, reparti dalla Matrice RACI,
// chi vede cosa, parti comuni, sezioni riservate, gestione solo agli amministratori.
// Dati inventati. Uso: node test/prova_reparti.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const QUI = path.dirname(fileURLToPath(import.meta.url)); const DB = path.join(QUI, '..', 'database');
const base = process.env.PGLITE_DIR || path.join(QUI, 'node_modules/@electric-sql/pglite/dist');
const { PGlite } = await import(base + '/index.js');
const db = new PGlite();
const ko = []; const ok = (c, m) => { console.log(' ', c ? '✓' : '✗', m); if (!c) ko.push(m); };
// ambiente simile a Supabase + tabelle della App Kaizen che servono (solo le colonne usate)
await db.exec(`create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.chi (email text);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce((select jsonb_build_object('email', email) from auth.chi limit 1), '{}'::jsonb) $$;
create table public.people (name text primary key, role text default '', email text unique, active boolean not null default true, is_admin boolean not null default false, super_user boolean not null default false);
create table public.categorie (id text primary key, area text not null, nome text not null unique, ordine int not null default 0, attiva boolean not null default true);
create table public.raci (categoria text references public.categorie(id), persona text references public.people(name), lettera text, primary key (categoria, persona));
insert into public.people (name, role, email, is_admin) values ('Ada Capo','Direzione','ada@prova.it',true),('Rino Ref','Cucina','rino@prova.it',false),('Ciro Cuoco','Cucina','ciro@prova.it',false),('Sara Sala','Sala','sara@prova.it',false);
insert into public.categorie values ('c1','Cucina e produzione','Linea calda',1,true),('c2','Sala','Servizio',2,true),('c3','Formazione e procedure','Manuali',3,true);
insert into public.raci values ('c1','Rino Ref','A'),('c1','Ciro Cuoco','C'),('c2','Sara Sala','I');`);
const leggi = f => fs.readFileSync(path.join(DB, f), 'utf8');
try { for (let i = 0; i < 2; i++) await db.exec(leggi('10_kd_installazione.sql')); ok(true, 'script 10 eseguito due volte'); }
catch (e) { ok(false, 'installazione: ' + e.message); console.log('ERRORI', ko); process.exit(1); }
const q = async (s, p) => (await db.query(s, p)).rows;
const come = async em => { await db.exec('delete from auth.chi'); if (em) await q('insert into auth.chi values ($1)', [em]); };
const err = async (s, p) => { try { await q(s, p); return ''; } catch (e) { return e.message; } };

// amministratore della App Kaizen = amministratore di Kaizen Docs
await come('ada@prova.it');
let a = (await q('select public.kd_avvio() a'))[0].a;
ok(a && a.me.admin && a.me.kaizen, 'Ada (admin Kaizen) entra ed è amministratore');
ok(a.aree.join('|') === 'Cucina e produzione|Sala|Formazione e procedure', 'l\'amministratore riceve i reparti dalla Matrice');
// collaboratore fuori dal Kaizen
const idE = (await q(`select public.kd_adm_salva(null, 'Elsa Esterna', ' Elsa@Prova.it ', 'Lavaggio', 'Sala', false) id`))[0].id;
ok(idE > 0, 'aggiunta una collaboratrice fuori dal Kaizen (email in minuscolo)');
ok(/già presente/.test(await err(`select public.kd_adm_salva(null, 'Doppia', 'elsa@prova.it', '', '', false)`)), 'email doppia rifiutata');
ok(/Reparto sconosciuto/.test(await err(`select public.kd_adm_salva(null, 'X', 'x@prova.it', '', 'Bar', false)`)), 'reparto inesistente rifiutato');
const lista = await q('select * from public.kd_adm_collaboratori()');
ok(lista.length === 5 && lista.find(x => x.nome === 'Rino Ref').referente && !lista.find(x => x.nome === 'Ciro Cuoco').referente, 'elenco: persone del Kaizen + esterni, Rino referente (A), Ciro no (C)');
// manuali e reparti
const sez = (n, parte, ris) => ({ ordine: n, sez_id: 's' + n, parte_id: parte, numero: String(n), titolo: ris ? 'Chiave delle risposte' : 'Sezione ' + n, intro: false, sub: [], html: '<p>' + n + '</p>', testo: 'testo ' + n });
const parti = JSON.stringify([{ id: 'p1', title: 'Chi siamo' }, { id: 'p2', title: 'Sala' }]);
const m1 = (await q(`select public.kd_adm_manuale_salva(null, 'Manuale Operativo Unico', 'Sala') id`))[0].id;
const m2 = (await q(`select public.kd_adm_manuale_salva(null, 'Manuale di reparto', 'Cucina') id`))[0].id;
await q(`select public.kd_adm_pubblica_in($1, '1.0', 'dic 2026', '', $2::jsonb, $3::jsonb)`, [m1, parti, JSON.stringify([sez(1, 'p1'), sez(2, 'p2'), sez(3, 'p2', true)])]);
await q(`select public.kd_adm_pubblica_in($1, '1.0', 'dic 2026', '', $2::jsonb, $3::jsonb)`, [m2, parti, JSON.stringify([sez(1, 'p2'), sez(2, 'p2')])]);
await q(`select public.kd_adm_manuale_reparti($1, '{Sala,"Formazione e procedure"}', '{p1}')`, [m1]);
await q(`select public.kd_adm_manuale_reparti($1, '{"Cucina e produzione"}', '{}')`, [m2]);
ok(/Reparto sconosciuto/.test(await err(`select public.kd_adm_manuale_reparti($1, '{Bar}', '{}')`, [m1])), 'reparto inesistente rifiutato sul manuale');

const vede = async em => { await come(em); const x = (await q('select public.kd_avvio() a'))[0].a; const s = x ? await q('select * from public.kd_sezioni_attive()') : []; return { x, s }; };
const chiave = s => s.map(r => r.revisione_id + ':' + r.sez_id).join(' ');
const r1 = (await q('select id from kd_revisioni where manuale_id=$1 and attiva', [m1]))[0].id, r2 = (await q('select id from kd_revisioni where manuale_id=$1 and attiva', [m2]))[0].id;
let v = await vede('ada@prova.it');
ok(chiave(v.s) === `${r1}:s1 ${r1}:s2 ${r1}:s3 ${r2}:s1 ${r2}:s2`, 'amministratore: tutto, anche le sezioni riservate');
v = await vede('rino@prova.it');
ok(v.x.me.referente && !v.x.me.admin && chiave(v.s) === `${r1}:s1 ${r1}:s2 ${r2}:s1 ${r2}:s2`, 'referente (A): tutti i manuali, senza le riservate');
v = await vede('ciro@prova.it');
ok(chiave(v.s) === `${r1}:s1 ${r2}:s1 ${r2}:s2`, 'Ciro (C in Cucina): il manuale di cucina + le parti comuni dell\'altro');
ok(v.x.manuali.find(m => m.id === m1).completo === false && v.x.manuali.find(m => m.id === m2).completo === true, 'il sito sa quale manuale è solo in parte');
v = await vede('elsa@prova.it');
ok(v.x && v.x.me.nome === 'Elsa Esterna' && !v.x.me.kaizen && chiave(v.s) === `${r1}:s1 ${r1}:s2`, 'Elsa (esterna, reparto Sala): il manuale di sala, non quello di cucina');
ok(/non autorizzato/.test(await err('select * from public.kd_adm_collaboratori()')), 'chi non è amministratore non entra in Gestione');
ok(/non autorizzato/.test(await err(`select public.kd_adm_pubblica_in($1, '9', '', '', '[]', '[]')`, [m1])), 'solo gli amministratori pubblicano');
ok((await q('select public.kd_sezioni_di($1)', [r2])).length === 0, 'Elsa non legge il manuale di cucina nemmeno chiedendolo per numero');
await q('select public.kd_conferma($1)', [r1]);
ok(!!(await q('select public.kd_mia_lettura($1) l', [r1]))[0].l, 'presa visione registrata');
// disattivazione e sconosciuti
await come('ada@prova.it'); await q('select public.kd_adm_attivo($1, false)', [idE]);
v = await vede('elsa@prova.it'); ok(v.x === null, 'collaboratrice disattivata: niente manuali');
v = await vede('ignoto@prova.it'); ok(v.x === null, 'email sconosciuta: niente manuali');
await come(null); ok((await q('select public.kd_avvio() a'))[0].a === null, 'senza accesso: niente');
await come('ada@prova.it'); ok(/te stesso/.test(await err(`select public.kd_adm_attivo((select id from kd_collaboratori where email='ada@prova.it'), false)`)), 'l\'amministratore non può disattivare se stesso');
// primo accesso: due richieste insieme non vanno in errore (2.0.2)
await db.exec(`insert into public.people (name, email) values ('Nina Nuova','nina@prova.it')`);
await come('nina@prova.it');
await db.exec(`insert into public.kd_collaboratori (nome, email) values ('Nina Nuova','nina@prova.it')`);  // l'altra richiesta l'ha appena creata
ok((await q('select public.kd_avvio() a'))[0].a?.me?.nome === 'Nina Nuova', 'primo accesso con la scheda appena creata dall\'altra richiesta: nessun errore');
// permessi
const g = await q(`select has_function_privilege('anon','public.kd_avvio()','execute') a, has_function_privilege('authenticated','public.kd_avvio()','execute') b, has_table_privilege('authenticated','public.kd_sezioni','select') c`);
ok(!g[0].a && g[0].b && !g[0].c, 'funzioni solo per chi ha fatto l\'accesso, tabelle chiuse');
console.log('ERRORI', ko); process.exit(ko.length ? 1 : 0);
