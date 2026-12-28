// Server di prova per Kaizen Docs 2.0 (accesso con email): serve il sito, finge l'accesso di Supabase
// (/auth/v1/...) e risponde a /rest/v1/rpc/kd_* eseguendo le funzioni vere (script 10) su PGlite.
// Dati inventati. Uso: PORTA=8796 node test/server_email.mjs
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const QUI = path.dirname(fileURLToPath(import.meta.url));
const SITO = path.join(QUI, '..', 'site'); const PORTA = +(process.env.PORTA || 8796);
const base = process.env.PGLITE_DIR || path.join(QUI, 'node_modules/@electric-sql/pglite/dist');
const { PGlite } = await import(base + '/index.js');
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select case when coalesce(current_setting('kd.email', true),'') = '' then '{}'::jsonb else jsonb_build_object('email', current_setting('kd.email', true)) end $$;
create table public.people (name text primary key, role text default '', email text unique, active boolean not null default true, is_admin boolean not null default false, super_user boolean not null default false);
create table public.categorie (id text primary key, area text not null, nome text not null unique, ordine int not null default 0, attiva boolean not null default true);
create table public.raci (categoria text references public.categorie(id), persona text references public.people(name), lettera text, primary key (categoria, persona));
insert into public.people (name, role, email, is_admin) values ('Ada Capo','Direzione','ada@prova.it',true),('Rino Ref','Cucina','rino@prova.it',false),('Ciro Cuoco','Cucina','ciro@prova.it',false);
insert into public.categorie values ('c1','Cucina e produzione','Linea calda',1,true),('c2','Sala','Servizio',2,true),('c3','Formazione e procedure','Manuali',3,true);
insert into public.raci values ('c1','Rino Ref','A'),('c1','Ciro Cuoco','C');`);
await db.exec(fs.readFileSync(path.join(QUI, '..', 'database', '10_kd_installazione.sql'), 'utf8'));
// 2.2: tabelle della App Kaizen usate dai documenti da revisionare + script 12
await db.exec(`create table public.stories (id text primary key, title text not null, owner text default '', riservata boolean not null default false);
create table public.tasks (id text primary key, descr text not null, story text, owner text default '', due date, status text default 'aperta', prio text, cad text, note text default '', tipo text default '', riservata boolean not null default false, creato_da text);
insert into public.stories values ('ST-7','Nuova check-list di chiusura','Ciro Cuoco',false);`);
await db.exec(fs.readFileSync(path.join(QUI, '..', 'database', '12_kd_proposte.sql'), 'utf8'));
const PDF = fs.readFileSync(path.join(QUI, 'prova.pdf')).toString('base64');
// account finti: Ada e Ciro hanno già scelto la password, Elsa (fuori dal Kaizen) ha quella provvisoria
const utenti = { 'ada@prova.it': { pw: 'Prova12345', pw_set: true }, 'ciro@prova.it': { pw: 'Prova12345', pw_set: true }, 'elsa@prova.it': { pw: 'Provvisoria1', pw_set: false } };
let coda = Promise.resolve();
const come = (email, fn) => { const r = coda.then(async () => { await db.query(`select set_config('kd.email', $1, false)`, [email || '']); return await fn(); }); coda = r.catch(() => {}); return r; };
// dati: due manuali pubblicati da Ada
await come('ada@prova.it', async () => {
  await db.query(`select public.kd_adm_salva(null, 'Elsa Esterna', 'elsa@prova.it', 'Lavaggio', 'Sala', false)`);
  const parti = [{ id: 'p1', num: '1', title: 'Chi siamo' }, { id: 'p2', num: '2', title: 'La sala' }];
  const sz = (n, k) => Array.from({ length: 4 }, (_, i) => ({ ordine: i + 1, sez_id: 's' + i, parte_id: i < 2 ? 'p1' : 'p2', numero: (i < 2 ? '1.' : '2.') + i, titolo: (i === 3 ? 'Chiave delle risposte ' : 'Procedura ') + n + '.' + i, intro: false, sub: [], html: `<p>Procedura ${n}.${i} allergeni</p>`, testo: `Procedura ${n}.${i} allergeni` }));
  for (const [t, rep, com] of [['Manuale Operativo Unico', '{Sala,"Formazione e procedure"}', '{p1}'], ['Manuale di reparto', '{"Cucina e produzione"}', '{}']]) {
    const id = (await db.query(`select public.kd_adm_manuale_salva(null, $1, 'Prova') id`, [t])).rows[0].id;
    await db.query(`select public.kd_adm_pubblica_in($1, '1.0', 'dicembre 2026', 'Prima revisione', $2::jsonb, $3::jsonb)`, [id, JSON.stringify(parti), JSON.stringify(sz(id))]);
    await db.query(`select public.kd_adm_manuale_reparti($1, $2, $3)`, [id, rep, com]);
  }
});
await come('ciro@prova.it', async () => {
  await db.query(`select public.kd_proponi('ST-7', 'Check-list di chiusura', 'Da appendere in cucina', 'checklist.pdf', $1)`, [PDF]);
  await db.query(`select public.kd_proponi('ST-7', 'Bozza da rifare', '', 'bozza.pdf', $1)`, [PDF]);
});
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: email, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const daToken = req => { const t = (req.headers.authorization || '').replace(/^Bearer /, ''); try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).email || null; } catch (e) { return null; } };
const user = email => ({ id: email, aud: 'authenticated', role: 'authenticated', email, user_metadata: { pw_set: utenti[email].pw_set }, app_metadata: {}, created_at: '2026-12-01T00:00:00Z' });
const sessione = email => ({ access_token: jwt(email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + email, user: user(email) });
const tipi = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const json = (res, st, o) => { res.writeHead(st, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(o)); };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(); return; }
  let b = ''; for await (const c of req) b += c; const body = b ? JSON.parse(b) : {};
  if (u.pathname === '/auth/v1/token') {
    if (u.searchParams.get('grant_type') === 'refresh_token') { const em = String(body.refresh_token || '').replace(/^r-/, ''); return utenti[em] ? json(res, 200, sessione(em)) : json(res, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token' }); }
    const em = String(body.email || '').toLowerCase();
    if (!utenti[em] || utenti[em].pw !== body.password) return json(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    return json(res, 200, sessione(em));
  }
  if (u.pathname === '/auth/v1/user') {
    const em = daToken(req); if (!em || !utenti[em]) return json(res, 401, { msg: 'invalid JWT' });
    if (req.method === 'PUT') {
      if (body.password === utenti[em].pw) return json(res, 422, { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' });
      if (body.password) utenti[em].pw = body.password; if (body.data && body.data.pw_set) utenti[em].pw_set = true;
    }
    return json(res, 200, user(em));
  }
  if (u.pathname === '/auth/v1/logout') { res.writeHead(204, { 'access-control-allow-origin': '*' }); res.end(); return; }
  if (u.pathname === '/auth/v1/recover') return json(res, 200, {});
  const m = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (m) {
    try {
      const r = await come(daToken(req), async () => {
        const info = (await db.query(`select proretset from pg_proc where proname=$1 and pronamespace='public'::regnamespace`, [m[1]])).rows[0];
        if (!info) throw Object.assign(new Error(`Could not find the function public.${m[1]}`), { code: 'PGRST202', st: 404 });
        const nomi = Object.keys(body); const lista = nomi.map((n, i) => `${n} => $${i + 1}`).join(', ');
        const vals = nomi.map(n => Array.isArray(body[n]) && body[n].every(x => typeof x === 'string') && /reparti|comuni/.test(n) ? '{' + body[n].map(x => JSON.stringify(x)).join(',') + '}' : body[n] !== null && typeof body[n] === 'object' ? JSON.stringify(body[n]) : body[n]);
        return info.proretset ? (await db.query(`select * from public.${m[1]}(${lista})`, vals)).rows : (await db.query(`select public.${m[1]}(${lista}) as r`, vals)).rows[0].r;
      });
      return json(res, 200, r);
    } catch (e) { return json(res, e.st || 400, { code: e.code || 'P0001', message: e.message }); }
  }
  let f = path.join(SITO, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(SITO) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  let out = fs.readFileSync(f);
  if (f.endsWith('config.js')) out = Buffer.from(out.toString().replace(/SUPABASE_URL: '[^']*'/, `SUPABASE_URL: 'http://localhost:${PORTA}'`).replace(/ACCESSO: '[^']*'/, `ACCESSO: 'email'`));
  if (f.endsWith('index.html')) out = Buffer.from(out.toString().replace(/__VERSIONE__/g, 'prova'));
  res.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); res.end(out);
}).listen(PORTA, () => console.log('pronto', PORTA));
