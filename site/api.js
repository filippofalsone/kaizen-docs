/* Strato dati: stessa interfaccia per la versione reale (Supabase) e per la demo. */
(function () {
  var C = window.MANUALE_CONFIG;

  // nome del progetto Supabase (es. duvhbvmiimwytxtnnbnx): prova e produzione sono sullo stesso sito,
  // quindi sessione e copia salvata devono avere nomi diversi per ciascun database
  function progetto() { return (String(C.SUPABASE_URL || '').match(/\/\/([^.\/:]+)/) || [])[1] || 'locale'; }
  window.KD_PROGETTO = progetto();
  function digits(p) { return String(p || '').replace(/\D/g, ''); }
  function normPhone(input) {
    var d = digits(input);
    if (!d) return '';
    var pre = digits(C.PREFISSO);
    if (String(input).trim().startsWith('+') || String(input).trim().startsWith('00')) return d.replace(/^00/, '');
    if (d.startsWith(pre) && d.length > 10) return d;
    return pre + d;
  }

  /* ---------------- Versione reale ---------------- */
  function supabaseApi() {
    var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'manuale-gustibus-auth' }  // separata dalla sessione della Kaizen App sullo stesso sito
    });
    function must(r) { if (r.error) throw r.error; return r.data; }
    return {
      normPhone: normPhone,
      async session() { var s = must(await sb.auth.getSession()); return s.session; },
      async sendCode(phone) {
        var r = await sb.auth.signInWithOtp({ phone: '+' + phone, options: { channel: C.CANALE_CODICE } });
        if (r.error) {
          if (/not allowed|autorizzat|403|hook/i.test(r.error.message)) throw new Error('Questo numero non è abilitato. Chiedi al tuo responsabile.');
          throw r.error;
        }
      },
      async verify(phone, code) {
        must(await sb.auth.verifyOtp({ phone: '+' + phone, token: code, type: 'sms' }));
      },
      async logout() { await sb.auth.signOut(); },
      async me() {
        var d = must(await sb.rpc('man_registra_accesso'));
        return d && d.length ? d[0] : (d && d.id ? d : null);
      },
      async currentRevision() {
        var d = must(await sb.from('man_revisioni').select('*').eq('attiva', true).order('id', { ascending: false }).limit(1));
        return d[0] || null;
      },
      async revisions() {
        return must(await sb.from('man_revisioni').select('id,codice,data_doc,note,pubblicata_il,attiva').order('id', { ascending: false }));
      },
      async sections(revId) {
        var d = must(await sb.from('man_sezioni').select('*').eq('revisione_id', revId).order('ordine'));
        return d.map(function (r) {
          return { id: r.sez_id, part: r.parte_id, num: r.numero, title: r.titolo, intro: r.intro, sub: r.sub || [], html: r.html, text: r.testo, riservata: !!r.riservata };
        });
      },
      async myAck(revId) {
        var d = must(await sb.from('man_letture').select('letto_il').eq('revisione_id', revId));
        return d.length ? d[0].letto_il : null;
      },
      async ack(revId) { must(await sb.rpc('man_conferma_lettura', { p_revisione: revId })); },
      /* --- gestione (solo amministratori: il database lo verifica) --- */
      async collaboratori() { return must(await sb.from('man_collaboratori').select('*').order('nome')); },
      async saveCollaboratore(c) {
        var row = { nome: c.nome, telefono: c.telefono, ruolo: c.ruolo || null, attivo: c.attivo !== false, admin: !!c.admin };
        if (c.id) must(await sb.from('man_collaboratori').update(row).eq('id', c.id));
        else must(await sb.from('man_collaboratori').insert(row));
      },
      async setAttivo(id, attivo) { must(await sb.from('man_collaboratori').update({ attivo: attivo }).eq('id', id)); },
      async letture(revId) { return must(await sb.from('man_letture').select('collaboratore_id,letto_il').eq('revisione_id', revId)); },
      async publish(rev, manual) {
        must(await sb.rpc('man_pubblica_revisione', {
          p_codice: rev.codice, p_data: rev.data_doc, p_note: rev.note, p_parti: manual.parts,
          p_sezioni: manual.sections.map(function (s, i) {
            return { ordine: i + 1, sez_id: s.id, parte_id: s.part, numero: s.num, titolo: s.title, intro: s.intro, sub: s.sub, html: s.html, testo: s.text };
          })
        }));
      }
    };
  }

  /* ---------------- Accesso con numero + codice comune (senza SMS) ---------------- */
  function codiceApi() {
    var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    var KEY = 'manuale-gustibus-token', tok = null;
    try { tok = localStorage.getItem(KEY); } catch (e) {}
    function setTok(t) { tok = t; try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch (e) {} }
    async function rpc(name, args) {
      var r = await sb.rpc(name, Object.assign({ p_token: tok }, args || {}));
      if (r.error) throw new Error(r.error.message);
      return r.data;
    }
    function sez(r) { return { id: r.sez_id, part: r.parte_id, num: r.numero, title: r.titolo, intro: r.intro, sub: r.sub || [], html: r.html, text: r.testo, riservata: !!r.riservata }; }
    return {
      mode: 'codice',
      normPhone: normPhone,
      async session() { return tok ? { token: true } : null; },
      async login(phone, code) {
        var r = await sb.rpc('man_accedi', { p_telefono: phone, p_codice: code });
        if (r.error) throw new Error(r.error.message);
        if (!r.data) throw new Error('Numero o codice non validi. Se il problema continua chiedi al tuo responsabile.');
        setTok(r.data);
      },
      async logout() { try { if (tok) await rpc('man_esci'); } catch (e) {} setTok(null); },
      async me() { var d = await rpc('man_profilo'); return d && d.length ? d[0] : null; },
      // v1.3.0: tutto quello che serve all'apertura in una sola richiesta, e le sezioni di tutti i manuali in un'altra
      async avvio() { return await rpc('man_avvio'); },
      async sezioniAttive() { return await rpc('man_sezioni_attive'); },
      async revisions() { return await rpc('man_revisioni_elenco'); },
      async manuali() { return await rpc('man_manuali_elenco'); },
      async revisioniTutte() { return await rpc('man_revisioni_tutte'); },
      async saveManuale(id, titolo, sottotitolo) { return await rpc('man_adm_manuale_salva', { p_id: id, p_titolo: titolo, p_sottotitolo: sottotitolo || '' }); },
      async currentRevision() { var d = await rpc('man_revisioni_elenco'); return d.find(function (r) { return r.attiva; }) || null; },
      async sections(revId) { return (await rpc('man_sezioni_di', { p_revisione: revId })).map(sez); },
      async myAck(revId) { return await rpc('man_mia_lettura', { p_revisione: revId }); },
      async ack(revId) { await rpc('man_conferma', { p_revisione: revId }); },
      async collaboratori() { return await rpc('man_adm_collaboratori'); },
      async saveCollaboratore(c) {
        await rpc('man_adm_salva', { p_id: c.id || null, p_nome: c.nome, p_telefono: c.telefono, p_ruolo: c.ruolo || '', p_admin: !!c.admin });
      },
      async setAttivo(id, attivo) { await rpc('man_adm_attivo', { p_id: id, p_attivo: attivo }); },
      async letture(revId) { return await rpc('man_adm_letture', { p_revisione: revId }); },
      async setCodice(nuovo) { await rpc('man_adm_codice', { p_nuovo: nuovo }); },
      async allegati() { return await rpc('man_allegati_elenco'); },
      async allegatoDati(id) { var d = await rpc('man_allegato_dati', { p_id: id }); if (!d) throw new Error('Allegato non disponibile'); return d; },
      async saveAllegato(x) {
        if (x.id) return await rpc('man_adm_allegato_modifica', { p_id: x.id, p_titolo: x.titolo, p_sez_id: x.sez_id || '', p_stampabile: !!x.stampabile, p_solo_admin: !!x.solo_admin });
        return await rpc('man_adm_allegato_salva', { p_titolo: x.titolo, p_sez_id: x.sez_id || '', p_nome: x.nome_file, p_dati: x.dati, p_stampabile: !!x.stampabile, p_solo_admin: !!x.solo_admin });
      },
      async deleteAllegato(id) { await rpc('man_adm_allegato_elimina', { p_id: id }); },
      async publish(rev, manual, manualeId) {
        await rpc('man_adm_pubblica_in', {
          p_manuale: manualeId || 1,
          p_codice: rev.codice, p_data: rev.data_doc, p_note: rev.note, p_parti: manual.parts,
          p_sezioni: manual.sections.map(function (s, i) {
            return { ordine: i + 1, sez_id: s.id, parte_id: s.part, numero: s.num, titolo: s.title, intro: s.intro, sub: s.sub, html: s.html, testo: s.text };
          })
        });
      }
    };
  }

  /* ---------------- Accesso con email e password (2.0, database della App Kaizen) ----------------
     Stesso account della App Kaizen. Le regole su chi vede cosa sono nelle funzioni kd_* del database. */
  function emailApi() {
    var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sb-' + progetto() + '-auth-token' }  // 2.1: stessa sessione della App Kaizen (stesso sito e stesso database): chi è entrato nella App non deve rientrare
    });
    async function rpc(name, args) {
      var r = await sb.rpc(name, args || {});
      if (r.error) throw new Error(r.error.message);
      return r.data;
    }
    function sez(r) { return { id: r.sez_id, part: r.parte_id, num: r.numero, title: r.titolo, intro: r.intro, sub: r.sub || [], html: r.html, text: r.testo, riservata: !!r.riservata }; }
    function msg(e) {
      var m = (e && e.message) || '';
      if (/invalid login|invalid credentials/i.test(m)) return 'Email o password non corretti.';
      if (/rate limit|too many/i.test(m)) return 'Troppi tentativi. Riprova tra qualche minuto.';
      if (/same.*password|different from the old/i.test(m)) return 'La nuova password deve essere diversa da quella provvisoria.';
      if (/weak|at least/i.test(m)) return 'Password troppo debole: almeno 10 caratteri, con lettere e numeri.';
      return m || 'Operazione non riuscita.';
    }
    return {
      mode: 'email',
      normPhone: normPhone,
      async session() { var r = await sb.auth.getSession(); return r.data && r.data.session; },
      async login(email, pw) {
        var r = await sb.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password: pw });
        if (r.error) throw new Error(msg(r.error));
      },
      // al primo accesso si sceglie la password personale (come nella App Kaizen: segno pw_set sull'account)
      async devoCambiarePassword() { var r = await sb.auth.getUser(); var u = r.data && r.data.user; return !!u && !(u.user_metadata || {}).pw_set; },
      async cambiaPassword(pw) {
        var r = await sb.auth.updateUser({ password: pw, data: { pw_set: true } });
        if (r.error) throw new Error(msg(r.error));
      },
      async recuperaPassword(email) {
        var r = await sb.auth.resetPasswordForEmail(String(email).trim().toLowerCase(), { redirectTo: location.origin + location.pathname });
        if (r.error) throw new Error(msg(r.error));
      },
      // link "password dimenticata": Supabase riporta qui con la sessione di recupero
      onRecupero(fn) { sb.auth.onAuthStateChange(function (ev) { if (ev === 'PASSWORD_RECOVERY') fn(); }); },
      // solo su questo dispositivo: gli altri dispositivi restano collegati
      async logout() { try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} },
      async avvio() { return await rpc('kd_avvio'); },
      async sezioniAttive() { return await rpc('kd_sezioni_attive'); },
      async me() { var d = await rpc('kd_avvio'); return d && d.me; },
      async revisions() { return await rpc('kd_revisioni_tutte'); },
      async revisioniTutte() { return await rpc('kd_revisioni_tutte'); },
      async saveManuale(id, titolo, sottotitolo) { return await rpc('kd_adm_manuale_salva', { p_id: id, p_titolo: titolo, p_sottotitolo: sottotitolo || '' }); },
      async saveReparti(id, reparti, partiComuni) { await rpc('kd_adm_manuale_reparti', { p_id: id, p_reparti: reparti, p_parti_comuni: partiComuni }); },
      async sections(revId) { return (await rpc('kd_sezioni_di', { p_revisione: revId })).map(sez); },
      async myAck(revId) { return await rpc('kd_mia_lettura', { p_revisione: revId }); },
      async ack(revId) { await rpc('kd_conferma', { p_revisione: revId }); },
      async collaboratori() { return await rpc('kd_adm_collaboratori'); },
      async saveCollaboratore(c) {
        return await rpc('kd_adm_salva', { p_id: c.id || null, p_nome: c.nome, p_email: c.email, p_ruolo: c.ruolo || '', p_reparto: c.reparto || '', p_admin: !!c.admin });
      },
      async setAttivo(id, attivo) { await rpc('kd_adm_attivo', { p_id: id, p_attivo: attivo }); },
      async letture(revId) { return await rpc('kd_adm_letture', { p_revisione: revId }); },
      async allegatoDati(id) { var d = await rpc('kd_allegato_dati', { p_id: id }); if (!d) throw new Error('Allegato non disponibile'); return d; },
      async allegati() { var d = await rpc('kd_avvio'); return (d && d.allegati) || []; },
      async saveAllegato(x) {
        if (x.id) return await rpc('kd_adm_allegato_modifica', { p_id: x.id, p_titolo: x.titolo, p_sez_id: x.sez_id || '', p_stampabile: !!x.stampabile, p_solo_admin: !!x.solo_admin });
        return await rpc('kd_adm_allegato_salva', { p_titolo: x.titolo, p_sez_id: x.sez_id || '', p_nome: x.nome_file, p_dati: x.dati, p_stampabile: !!x.stampabile, p_solo_admin: !!x.solo_admin });
      },
      async deleteAllegato(id) { await rpc('kd_adm_allegato_elimina', { p_id: id }); },
      // 2.2: documenti proposti alla chiusura di una storia (App Kaizen), da revisionare
      async proposte() { return await rpc('kd_adm_proposte'); },
      async propostaDati(id) { return await rpc('kd_adm_proposta_dati', { p_id: id }); },
      async propostaPubblica(id, x) { return await rpc('kd_adm_proposta_pubblica', { p_id: id, p_titolo: x.titolo, p_sez_id: x.sez_id || '', p_stampabile: !!x.stampabile, p_solo_admin: !!x.solo_admin }); },
      async propostaRimanda(id, nota) { await rpc('kd_adm_proposta_rimanda', { p_id: id, p_nota: nota }); },
      async publish(rev, manual, manualeId) {
        await rpc('kd_adm_pubblica_in', {
          p_manuale: manualeId || 1,
          p_codice: rev.codice, p_data: rev.data_doc, p_note: rev.note, p_parti: manual.parts,
          p_sezioni: manual.sections.map(function (s, i) {
            return { ordine: i + 1, sez_id: s.id, parte_id: s.part, numero: s.num, titolo: s.title, intro: s.intro, sub: s.sub, html: s.html, testo: s.text };
          })
        });
      }
    };
  }

  /* ---------------- Versione demo (tutto in memoria) ---------------- */
  function demoApi() {
    var D = window.DEMO_DATA;
    var who = null;
    function delay(v) { return new Promise(function (r) { setTimeout(function () { r(v); }, 250); }); }
    var CODICE = D.codice;
    return {
      demo: true,
      mode: 'codice',
      normPhone: normPhone,
      async login(phone, code) {
        var c = D.collaboratori.find(function (x) { return x.telefono === phone && x.attivo; });
        if (code !== CODICE || !c) throw new Error('Numero o codice non validi. Se il problema continua chiedi al tuo responsabile.');
        who = c; who.ultimo_accesso = new Date().toISOString(); return delay();
      },
      async allegati() { D.allegati = D.allegati || []; return D.allegati.filter(function (x) { return !x.solo_admin || who.admin; }).map(function (x) { var c = Object.assign({}, x); delete c.dati; return c; }); },
      async allegatoDati(id) { return D.allegati.find(function (x) { return x.id === id; }).dati; },
      async saveAllegato(x) {
        D.allegati = D.allegati || [];
        if (x.id) { Object.assign(D.allegati.find(function (y) { return y.id === x.id; }), { titolo: x.titolo, sez_id: x.sez_id, stampabile: x.stampabile, solo_admin: x.solo_admin }); return; }
        D.allegati.push({ id: Date.now(), titolo: x.titolo, sez_id: x.sez_id, nome_file: x.nome_file, dimensione: Math.round(x.dati.length * 3 / 4), stampabile: x.stampabile, solo_admin: x.solo_admin, dati: x.dati, caricato_il: new Date().toISOString() });
      },
      async deleteAllegato(id) { D.allegati = D.allegati.filter(function (x) { return x.id !== id; }); },
      async setCodice(n) { if (!/^[0-9A-Za-z]{6,20}$/.test(n)) throw new Error('Il codice deve avere almeno 6 caratteri (lettere o cifre).'); CODICE = n; },
      async session() { return who ? { demo: true } : null; },
      async sendCode(phone) {
        var c = D.collaboratori.find(function (x) { return x.telefono === phone; });
        if (!c || !c.attivo) throw new Error('Questo numero non è abilitato. Chiedi al tuo responsabile.');
        return delay();
      },
      async verify(phone, code) {
        if (code !== '123456') throw new Error('Codice non valido o scaduto.');
        who = D.collaboratori.find(function (x) { return x.telefono === phone; });
        who.ultimo_accesso = new Date().toISOString();
        return delay();
      },
      async logout() { who = null; },
      async me() { return who && who.attivo ? who : null; },
      async currentRevision() { return D.revisioni.find(function (r) { return r.attiva; }); },
      async revisions() { return D.revisioni.slice().reverse(); },
      async manuali() { return D.manuali; },
      async revisioniTutte() { return D.revisioni.slice().sort(function (x, y) { return x.manuale_id - y.manuale_id || y.id - x.id; }); },
      async saveManuale(id, titolo, sottotitolo) { var nid = D.manuali.length + 1; D.manuali.push({ id: nid, titolo: titolo, sottotitolo: sottotitolo }); return nid; },
      async sections(revId) { return delay(D.sezioni[revId].map(function (x) { return Object.assign({}, x, { riservata: /chiave delle risposte|chiave di correzione|\[solo admin\]/i.test(x.title) }); }).filter(function (x) { return who.admin || !x.riservata; })); },
      async myAck(revId) { var l = D.letture.find(function (l) { return l.revisione_id === revId && l.collaboratore_id === who.id; }); return l ? l.letto_il : null; },
      async ack(revId) { D.letture.push({ revisione_id: revId, collaboratore_id: who.id, letto_il: new Date().toISOString() }); },
      async collaboratori() { return D.collaboratori.slice().sort(function (a, b) { return a.nome.localeCompare(b.nome); }); },
      async saveCollaboratore(c) {
        if (D.collaboratori.some(function (x) { return x.telefono === c.telefono && x.id !== c.id; })) throw new Error('Numero già presente.');
        if (c.id) Object.assign(D.collaboratori.find(function (x) { return x.id === c.id; }), c);
        else D.collaboratori.push(Object.assign({ id: Date.now(), attivo: true, ultimo_accesso: null }, c));
      },
      async setAttivo(id, attivo) { D.collaboratori.find(function (x) { return x.id === id; }).attivo = attivo; },
      async letture(revId) { return D.letture.filter(function (l) { return l.revisione_id === revId; }); },
      async publish(rev, manual, manualeId) {
        manualeId = manualeId || 1;
        D.revisioni.forEach(function (r) { if (r.manuale_id === manualeId) r.attiva = false; });
        var id = D.revisioni.length + 1;
        D.revisioni.push({ id: id, manuale_id: manualeId, codice: rev.codice, data_doc: rev.data_doc, note: rev.note, parti: manual.parts, pubblicata_il: new Date().toISOString(), attiva: true });
        D.sezioni[id] = manual.sections;
      }
    };
  }

  window.API = C.DEMO ? demoApi() : (C.ACCESSO === 'email' ? emailApi() : C.ACCESSO === 'sms' ? supabaseApi() : codiceApi());
})();
