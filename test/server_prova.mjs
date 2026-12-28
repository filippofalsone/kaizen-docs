// Server di prova: serve la cartella del sito e risponde alle chiamate Supabase (/rest/v1/rpc/...)
// eseguendo le funzioni vere su un database PGlite in memoria con dati inventati.
// RITARDO_MS simula la rete del telefono (ogni richiesta al database aspetta tanto così).
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const QUI = path.dirname(fileURLToPath(import.meta.url));
const SITO = process.env.SITO || path.join(QUI, '..', 'site'); const PORTA = +(process.env.PORTA || 8790); const RIT = +(process.env.RITARDO_MS || 0);
const base = process.env.PGLITE_DIR || path.join(QUI, 'node_modules/@electric-sql/pglite/dist');
const { PGlite } = await import(base + '/index.js'); const { pgcrypto } = await import(base + '/contrib/pgcrypto.js');
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon nologin; create role authenticated nologin; create role supabase_auth_admin nologin;
create schema extensions; create extension pgcrypto schema extensions; create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;`);
for (const f of ['01_installazione.sql', '02_avvio_veloce.sql']) if (process.env.SENZA_02 && f.startsWith('02')) continue; else await db.exec(fs.readFileSync(path.join(QUI, '..', 'database', f), 'utf8'));
// dati inventati: 2 collaboratori, 3 manuali con 25 sezioni ciascuno
await db.exec(`insert into man_collaboratori (nome, telefono, admin) values ('Anna Prova','393330000001',true),('Bruno Prova','393330000002',false)`);
const tok = (await db.query(`select public.man_accedi('3330000001','cambiami') t`)).rows[0].t;
const parti = [{ id: 'p1', num: '1', title: 'Parte 1 – Sala' }, { id: 'p2', num: '2', title: 'Parte 2 – Cucina' }];
const sezioni = n => Array.from({ length: 25 }, (_, i) => ({ ordine: i + 1, sez_id: 's' + i, parte_id: i < 12 ? 'p1' : 'p2', numero: (i < 12 ? '1.' : '2.') + i, titolo: (i === 24 ? 'Chiave delle risposte ' : 'Procedura ') + n + '.' + i, intro: false, sub: [],
  html: `<p>Procedura di prova ${n}.${i}: abbattimento, allergeni e timbratura.</p><ul><li>Primo passo</li><li>Secondo passo</li></ul><div class="tbl"><table><tr><th>Cosa</th><th>Chi</th></tr><tr><td>Controllo</td><td>Responsabile</td></tr></table></div>`.repeat(4),
  testo: '' }));
for (const [k, t] of [[1, 'Manuale operativo'], [2, 'Manuale di reparto'], [3, 'Manuale di inserimento']]) {
  const id = k === 1 ? 1 : (await db.query(`select public.man_adm_manuale_salva($1, null, $2, 'Prova') id`, [tok, t])).rows[0].id;
  if (k === 1) await db.query(`update man_manuali set titolo=$1 where id=1`, [t]);
  const sz = sezioni(k); sz.forEach(s => { const d = s.html.replace(/<[^>]+>/g, ' '); s.testo = d.replace(/\s+/g, ' ').trim(); });
  await db.query(`select public.man_adm_pubblica_in($1, $2, $3, '1 dicembre 2026', 'Prima revisione', $4::jsonb, $5::jsonb)`, [tok, id, k + '.0', JSON.stringify(parti), JSON.stringify(sz)]);
}
let conta = 0; global.__conta = () => conta;
const tipi = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__conta') { res.end(String(conta)); return; }
  if (u.pathname === '/__azzera') { conta = 0; res.end('0'); return; }
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(); return; }
  const m = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (m) {
    let b = ''; for await (const c of req) b += c; const args = b ? JSON.parse(b) : {};
    conta++; if (RIT) await new Promise(r => setTimeout(r, RIT));
    try {
      const info = (await db.query(`select proretset, proname from pg_proc where proname=$1 and pronamespace='public'::regnamespace`, [m[1]])).rows[0];
      if (!info) throw Object.assign(new Error(`Could not find the function public.${m[1]}`), { code: 'PGRST202', st: 404 });
      const nomi = Object.keys(args); const lista = nomi.map((n, i) => `${n} => $${i + 1}`).join(', ');
      const vals = nomi.map(n => args[n] !== null && typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n]);
      const r = info.proretset ? (await db.query(`select * from public.${m[1]}(${lista})`, vals)).rows : (await db.query(`select public.${m[1]}(${lista}) as r`, vals)).rows[0].r;
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(r));
    } catch (e) { res.writeHead(e.st || 400, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify({ code: e.code || 'P0001', message: e.message })); }
    return;
  }
  let f = path.join(SITO, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(SITO) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  let body = fs.readFileSync(f);
  if (f.endsWith('config.js')) body = Buffer.from(body.toString().replace(/SUPABASE_URL: '[^']*'/, `SUPABASE_URL: 'http://localhost:${PORTA}'`).replace(/ACCESSO: '[^']*'/, `ACCESSO: 'codice'`));
  if (f.endsWith('index.html')) body = Buffer.from(body.toString().replace(/__VERSIONE__/g, 'prova'));
  res.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); res.end(body);
}).listen(PORTA, () => console.log('pronto', PORTA));
