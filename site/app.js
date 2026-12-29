/* Manuale online — interfaccia */
(function () {
  var C = window.MANUALE_CONFIG, API = window.API;
  var $app = document.getElementById('app');
  var S = { me: null, rev: null, parts: [], sections: [], byId: {}, acked: null, query: '' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function chiSei(me) { return me.email || fmtPhone(me.telefono); }
  function fmtPhone(d) { d = String(d || ''); return d.startsWith('39') ? '+39 ' + d.slice(2, 5) + ' ' + d.slice(5, 8) + ' ' + d.slice(8) : '+' + d; }
  function fmtDate(iso, withTime) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) + (withTime ? ' ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : '');
  }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 2600);
  }
  function ask(msg, okLabel) {
    return new Promise(function (res) {
      var m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = '<div class="modal-card"><p>' + esc(msg) + '</p><div class="modal-actions"><button class="btn" data-a="0">Annulla</button><button class="btn primary" data-a="1">' + esc(okLabel || 'Conferma') + '</button></div></div>';
      document.body.appendChild(m);
      Array.prototype.forEach.call(m.querySelectorAll('button'), function (b) { b.onclick = function () { m.remove(); res(b.getAttribute('data-a') === '1'); }; });
    });
  }
  function brand() {
    return '<div class="brand"><span class="brand-name">' + esc(C.PRODOTTO || 'Kaizen Docs') + '</span><span class="brand-sub">' + esc(C.NOME_AZIENDA) + (C.AMBIENTE === 'prova' ? ' · ambiente di prova' : '') + '</span></div>';
  }

  /* ---------------- Protezione contenuti ---------------- */
  function protect() {
    ['contextmenu', 'copy', 'cut', 'dragstart', 'selectstart'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        if (e.target.closest && e.target.closest('input,textarea,[contenteditable]')) return;
        e.preventDefault();
      });
    });
    document.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === 'p' || k === 's' || (k === 'c' && !e.target.closest('input,textarea')) || k === 'u')) {
        e.preventDefault(); toast('Funzione non disponibile: il manuale si consulta solo online.');
      }
    });
  }
  function watermark(me) {
    var txt = me.nome + ' · ' + chiSei(me) + ' · ' + new Date().toLocaleDateString('it-IT');
    var c = document.createElement('canvas'), dpr = 2, w = 420, h = 220;
    c.width = w * dpr; c.height = h * dpr;
    var x = c.getContext('2d'); x.scale(dpr, dpr);
    x.translate(w / 2, h / 2); x.rotate(-Math.PI / 9);
    x.font = '600 15px system-ui, -apple-system, Segoe UI, sans-serif';
    x.fillStyle = 'rgba(60,40,30,0.10)'; x.textAlign = 'center'; x.fillText(txt, 0, 0);
    var el = document.getElementById('wm');
    el.style.backgroundImage = 'url(' + c.toDataURL() + ')';
    el.style.backgroundSize = w + 'px ' + h + 'px';
    el.classList.add('on');
  }

  /* ---------------- Accesso ---------------- */
  function renderLogin(step, phone, err) {
    if (API.mode === 'email') return renderLoginEmail(err);
    if (API.mode === 'codice') return renderLoginCodice(err);
    return renderLoginSms(step, phone, err);
  }
  /* ---------------- Accesso con email e password (2.0) ----------------
     Stesso account della App Kaizen: chi lo ha già entra con la sua email e la sua password.
     Al primo accesso con la password provvisoria si sceglie la password personale. */
  function occhio(id) { return '<button type="button" class="eye" data-eye="' + id + '" aria-label="Mostra la password">👁</button>'; }
  function legaOcchi() {
    Array.prototype.forEach.call($app.querySelectorAll('[data-eye]'), function (b) {
      b.onclick = function () { var i = document.getElementById(b.getAttribute('data-eye')); i.type = i.type === 'password' ? 'text' : 'password'; };
    });
  }
  function renderLoginEmail(err, info, email) {
    document.getElementById('wm').classList.remove('on');
    $app.className = 'login-wrap';
    $app.innerHTML = '<form class="login card" id="f">' + brand() +
      '<h1>Accedi ai manuali</h1><p class="muted">Entra con la tua email e la tua password. Se usi la App Kaizen, sono le stesse.</p>' +
      '<input id="em" type="email" autocomplete="username" placeholder="La tua email" required value="' + esc(email || '') + '">' +
      '<div class="pw-field"><input id="pw" type="password" autocomplete="current-password" placeholder="Password" required>' + occhio('pw') + '</div>' +
      (err ? '<p class="err">' + esc(err) + '</p>' : '') + (info ? '<p class="ok-msg">' + esc(info) + '</p>' : '') +
      '<button class="btn primary wide" type="submit" id="go">Entra</button>' +
      '<button class="btn link" type="button" id="dimenticata">Password dimenticata?</button>' +
      '<p class="fine">La prima password te la comunica il responsabile: al primo accesso scegli la tua.</p>' +
      '<p class="by"><a href="javascript:void 0" class="ver-link">Kaizen Docs ' + esc(window.KD_VERSIONE || '') + ' by XAgile</a></p></form>';
    legaOcchi();
    var em = document.getElementById('em'); (email ? document.getElementById('pw') : em).focus();
    document.getElementById('dimenticata').onclick = async function () {
      if (!/@/.test(em.value)) return renderLoginEmail('Scrivi prima la tua email, poi tocca «Password dimenticata?».');
      try { await API.recuperaPassword(em.value); renderLoginEmail(null, 'Se l\'email è registrata ti arriva un messaggio con il link per scegliere una nuova password.', em.value); }
      catch (x) { renderLoginEmail(x.message, null, em.value); }
    };
    document.getElementById('f').onsubmit = async function (e) {
      e.preventDefault();
      var b = document.getElementById('go'); b.disabled = true; b.textContent = 'Accesso in corso…';
      try { await API.login(em.value, document.getElementById('pw').value); cancellaCache(); dopoAccesso(); }
      catch (x) { renderLoginEmail(x.message || 'Accesso non riuscito.', null, em.value); }
    };
  }
  async function dopoAccesso() {
    if (API.devoCambiarePassword && await API.devoCambiarePassword()) return renderNuovaPassword();
    schermataAttesa(); boot();
  }
  function renderNuovaPassword(msg, err) {
    document.getElementById('wm').classList.remove('on');
    $app.className = 'login-wrap';
    $app.innerHTML = '<form class="login card" id="f">' + brand() +
      '<h1>Scegli la tua password</h1><p class="muted">' + esc(msg || 'È il tuo primo accesso: scegli la tua password personale.') + '</p>' +
      '<p class="fine">Almeno 10 caratteri, con lettere e numeri. Non usare la password provvisoria.</p>' +
      '<div class="pw-field"><input id="np" type="password" autocomplete="new-password" placeholder="Nuova password" required>' + occhio('np') + '</div>' +
      '<div class="pw-field"><input id="np2" type="password" autocomplete="new-password" placeholder="Ripeti la nuova password" required>' + occhio('np2') + '</div>' +
      (err ? '<p class="err">' + esc(err) + '</p>' : '') +
      '<button class="btn primary wide" type="submit" id="go">Salva la password</button>' +
      '<button class="btn link" type="button" id="esci">Esci</button></form>';
    legaOcchi();
    document.getElementById('np').focus();
    document.getElementById('esci').onclick = async function () { await API.logout(); renderLoginEmail(); };
    document.getElementById('f').onsubmit = async function (e) {
      e.preventDefault();
      var a = document.getElementById('np').value, b2 = document.getElementById('np2').value;
      if (a.length < 10 || !/[A-Za-z]/.test(a) || !/[0-9]/.test(a)) return renderNuovaPassword(msg, 'Almeno 10 caratteri, con lettere e numeri.');
      if (a !== b2) return renderNuovaPassword(msg, 'Le due password non coincidono.');
      var b = document.getElementById('go'); b.disabled = true; b.textContent = 'Salvataggio…';
      try { await API.cambiaPassword(a); S.recupero = false; toast('Password salvata'); schermataAttesa(); boot(); }
      catch (x) { renderNuovaPassword(msg, x.message); }
    };
  }
  if (API.onRecupero) API.onRecupero(function () { S.recupero = true; renderNuovaPassword('Hai aperto il link per cambiare la password: scegli quella nuova.'); });

  function renderLoginCodice(err) {
    document.getElementById('wm').classList.remove('on');
    $app.className = 'login-wrap';
    var demo = API.demo ? '<div class="demo-note"><b>Versione dimostrativa.</b> Numeri abilitati: 348 810 0136 (amministratore), 333 123 4567 (collaboratore). Codice: <b>' + esc(window.DEMO_DATA.codice) + '</b>.</div>' : '';
    $app.innerHTML = '<form class="login card" id="f">' + brand() +
      '<h1>Accedi al manuale</h1><p class="muted">Inserisci il tuo numero di cellulare e il codice di accesso che ti ha dato il responsabile.</p>' +
      '<label class="phone-field"><span>' + esc(C.PREFISSO) + '</span><input id="ph" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="333 123 4567" required></label>' +
      '<input id="code" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="Codice di accesso" class="code-input" required>' +
      (err ? '<p class="err">' + esc(err) + '</p>' : '') +
      '<button class="btn primary wide" type="submit" id="go">Entra</button>' +
      '<p class="fine">Il tuo numero serve solo per l\'accesso al manuale e per registrare la presa visione delle revisioni.</p>' + demo + '<p class="by"><a href="javascript:void 0" class="ver-link">Kaizen Docs ' + esc(window.KD_VERSIONE || '') + ' by XAgile</a></p></form>';
    var ph = document.getElementById('ph'); ph.focus();
    document.getElementById('f').onsubmit = async function (e) {
      e.preventDefault();
      var p = API.normPhone(ph.value), code = document.getElementById('code').value.trim();
      if (p.length < 11) return renderLoginCodice('Numero non valido.');
      var b = document.getElementById('go'); b.disabled = true; b.textContent = 'Accesso in corso…';
      try { await API.login(p, code); cancellaCache(); schermataAttesa(); boot(); }
      catch (x) { renderLoginCodice(x.message || 'Accesso non riuscito.'); }
    };
  }
  function renderLoginSms(step, phone, err) {
    document.getElementById('wm').classList.remove('on');
    $app.className = 'login-wrap';
    var demo = '';
    if (step === 'code') {
      $app.innerHTML = '<form class="login card" id="f">' + brand() +
        '<h1>Inserisci il codice</h1><p class="muted">Ti abbiamo inviato un codice di 6 cifre ' + (C.CANALE_CODICE === 'whatsapp' ? 'su WhatsApp' : 'via SMS') + ' al numero <b>' + esc(fmtPhone(phone)) + '</b>.</p>' +
        '<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" class="code-input" required>' +
        (err ? '<p class="err">' + esc(err) + '</p>' : '') +
        '<button class="btn primary wide" type="submit">Entra</button>' +
        '<button class="btn link" type="button" id="back">Cambia numero</button>' + demo + '</form>';
      var inp = document.getElementById('code'); inp.focus();
      document.getElementById('back').onclick = function () { renderLogin('phone'); };
      document.getElementById('f').onsubmit = async function (e) {
        e.preventDefault();
        try { await API.verify(phone, inp.value.trim()); boot(); }
        catch (x) { renderLoginSms('code', phone, /expired|invalid|token/i.test(x.message) ? 'Codice non valido o scaduto.' : x.message); }
      };
      return;
    }
    $app.innerHTML = '<form class="login card" id="f">' + brand() +
      '<h1>Accedi al manuale</h1><p class="muted">Inserisci il numero di cellulare che usi nel gruppo WhatsApp di lavoro. Riceverai un codice di accesso: nessuna password da ricordare.</p>' +
      '<label class="phone-field"><span>' + esc(C.PREFISSO) + '</span><input id="ph" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="333 123 4567" required></label>' +
      (err ? '<p class="err">' + esc(err) + '</p>' : '') +
      '<button class="btn primary wide" type="submit" id="go">Ricevi il codice</button>' +
      '<p class="fine">Accedendo accetti che il tuo numero sia usato solo per l\'accesso al manuale e per registrare la presa visione delle revisioni.</p>' + demo + '</form>';
    var ph = document.getElementById('ph'); ph.focus();
    document.getElementById('f').onsubmit = async function (e) {
      e.preventDefault();
      var p = API.normPhone(ph.value);
      if (p.length < 11) { renderLogin('phone', null, 'Numero non valido.'); return; }
      var b = document.getElementById('go'); b.disabled = true; b.textContent = 'Invio in corso…';
      try { await API.sendCode(p); renderLogin('code', p); }
      catch (x) { renderLogin('phone', null, x.message || 'Invio non riuscito, riprova tra un minuto.'); }
    };
  }

  /* ---------------- Avvio ---------------- */
  function man(id) { return (S.manuali || []).find(function (m) { return m.id === id; }); }
  function pubblicati() { return (S.manuali || []).filter(function (m) { return m.rev; }); }

  /* ---------------- Avvio veloce (v1.3.0) ----------------
     Prima: 10 richieste al database una dopo l'altra, pagina vuota nell'attesa.
     Ora: 2 richieste in parallelo (man_avvio + man_sezioni_attive) e, dalla seconda
     apertura, i manuali compaiono subito dalla copia salvata sul dispositivo;
     intanto si controlla in silenzio se è uscito qualcosa di nuovo. */
  var CACHE_KEY = 'kdocs-cache' + (API.mode === 'email' ? '-' + window.KD_PROGETTO : '');
  try { if (API.mode === 'email') { localStorage.removeItem('kdocs-cache'); localStorage.removeItem('kdocs-auth'); localStorage.removeItem('kdocs-auth-' + window.KD_PROGETTO); } } catch (e) {}  // nomi della 2.0.0, condivisi tra prova e produzione
  function leggiCache() {
    try { var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); return c && c.v === 1 && c.dati && c.dati.me ? c.dati : null; } catch (e) { return null; }
  }
  function scriviCache(d) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ v: 1, salvato: new Date().toISOString(), dati: d })); } catch (e) {}
  }
  function cancellaCache() { try { localStorage.removeItem(CACHE_KEY); } catch (e) {} }
  window.KD_CANCELLA_CACHE = cancellaCache;

  // testo per la ricerca ricavato dall'HTML della sezione (stesso metodo di split.js)
  function testoDa(html) {
    var d = document.createElement('div'); d.innerHTML = html || '';
    Array.prototype.forEach.call(d.querySelectorAll('p,li,td,th,h3,h4,br'), function (el) { el.appendChild(document.createTextNode(' ')); });
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }

  // scarica tutto quello che serve all'apertura, nel formato unico usato da applica()
  async function caricaTutto() {
    if (API.avvio) {
      try {
        var res = await Promise.all([API.avvio(), API.sezioniAttive()]);
        var a = res[0];
        if (!a || !a.me) return { me: null };
        a.sezioni = res[1];
        return a;
      } catch (e) {
        if (!/man_avvio|man_sezioni_attive|PGRST202|Could not find the function/i.test(e.message || '')) throw e;
        // database non ancora aggiornato: modo precedente, ma con le richieste in parallelo
      }
    }
    var me = await API.me();
    if (!me) return { me: null };
    var r2 = await Promise.all([API.manuali(), API.revisioniTutte(), API.allegati ? API.allegati().catch(function () { return []; }) : []]);
    var revs = r2[1].filter(function (r) { return r.attiva; });
    var r3 = await Promise.all(revs.map(function (r) {
      return Promise.all([API.sections(r.id), API.myAck(r.id)]);
    }));
    var sez = [], letture = {};
    revs.forEach(function (r, i) {
      r3[i][0].forEach(function (x) { sez.push({ revisione_id: r.id, sez_id: x.id, parte_id: x.part, numero: x.num, titolo: x.title, intro: x.intro, sub: x.sub, html: x.html, riservata: x.riservata, testo: x.text }); });
      if (r3[i][1]) letture[r.id] = r3[i][1];
    });
    return { me: me, manuali: r2[0], revisioni: revs, letture: letture, allegati: r2[2], sezioni: sez };
  }

  // impronta di ciò che si vede: se cambia, la pagina va ridisegnata
  function impronta(d) {
    return JSON.stringify([d.me && d.me.admin, (d.manuali || []).map(function (m) { return [m.id, m.titolo, m.sottotitolo, m.completo]; }),
      (d.revisioni || []).map(function (r) { return [r.id, r.codice]; }), d.letture || {},
      (d.allegati || []).map(function (x) { return [x.id, x.titolo, x.sez_id, x.stampabile]; }), (d.sezioni || []).length]);
  }

  function applica(d) {
    S.me = d.me;
    S.manuali = (d.manuali || []).slice();
    S.sections = []; S.parts = []; S.byId = {};
    var perRev = {};
    (d.sezioni || []).forEach(function (x) { (perRev[x.revisione_id] = perRev[x.revisione_id] || []).push(x); });
    S.manuali.forEach(function (m) {
      var pre = m.id === 1 ? '' : 'm' + m.id + '-';
      m.rev = (d.revisioni || []).find(function (r) { return r.manuale_id === m.id && r.attiva; }) || null;
      m.parts = []; m.sections = []; m.acked = true;
      if (!m.rev) return;
      m.parts = (m.rev.parti || []).map(function (p) { return Object.assign({}, p, { id: pre + p.id, m: m.id }); });
      m.sections = (perRev[m.rev.id] || []).map(function (r, i) {
        return { id: pre + r.sez_id, part: pre + r.parte_id, num: r.numero, title: r.titolo, intro: r.intro, sub: r.sub || [], html: r.html,
                 text: r.testo != null ? r.testo : testoDa(r.html), riservata: !!r.riservata, m: m.id, i: i };
      });
      m.acked = (d.letture || {})[m.rev.id] || null;
      S.parts = S.parts.concat(m.parts); S.sections = S.sections.concat(m.sections);
    });
    S.sections.forEach(function (x) { S.byId[x.id] = x; });
    if (!S.curM || !man(S.curM)) S.curM = (pubblicati()[0] || S.manuali[0] || {}).id;
    S.att = d.allegati || [];
    S.aree = d.aree || [];
  }
  function mostra() { if (S.recupero) return; watermark(S.me); shell(); route(); avvisaRiv(); }
  // 2.2: all'amministratore si segnala se ci sono documenti da revisionare (una volta per apertura)
  function avvisaRiv() {
    if (!S.me || !S.me.admin || !API.proposte || S._rivAvvisato) return; S._rivAvvisato = true;
    API.proposte().then(function (l) {
      var n = l.filter(function (p) { return p.stato === 'da revisionare'; }).length; S.nRiv = n;
      if (n) toast('📄 ' + (n === 1 ? '1 documento' : n + ' documenti') + ' da revisionare: Gestione → Da revisionare');
    }).catch(function () {});
  }

  function schermataAttesa() {
    if ($app.querySelector('.boot')) return;
    $app.className = 'boot-wrap';
    $app.innerHTML = '<div class="boot">' + brand() + '<div class="boot-spin" aria-hidden="true"></div><p>Apro i manuali…</p></div>';
  }

  async function boot() {
    try {
      var s = await API.session();
      if (!s) { cancellaCache(); return renderLogin('phone'); }
      if (API.devoCambiarePassword && await API.devoCambiarePassword()) return renderNuovaPassword();
      var cache = leggiCache();
      if (cache) { applica(cache); mostra(); } else schermataAttesa();
      var fresh;
      try { fresh = await caricaTutto(); }
      catch (e) {
        if (/JWT|401|PGRST30|non autorizzato|invalid claim|token/i.test((e && e.message) || '')) {
          cancellaCache(); await API.logout(); return renderLogin('phone', null, 'Accesso scaduto: entra di nuovo.');
        }
        if (cache) { toast('Connessione assente o lenta: stai vedendo la copia salvata dei manuali.'); return; }
        throw e;
      }
      if (!fresh.me) {
        cancellaCache(); await API.logout();
        return renderLogin('phone', null, 'Il tuo accesso non è più attivo. Chiedi al tuo responsabile.');
      }
      // la copia salvata non tiene il testo per la ricerca: si ricava dall'HTML
      var daSalvare = Object.assign({}, fresh, { sezioni: (fresh.sezioni || []).map(function (x) { var y = Object.assign({}, x); delete y.testo; return y; }) });
      scriviCache(daSalvare);
      if (!cache) { applica(fresh); mostra(); return; }
      if (impronta(cache) !== impronta(fresh)) { applica(fresh); mostra(); toast('Manuali aggiornati'); }
      else { S.me = fresh.me; S.att = fresh.allegati || []; }
    } catch (x) {
      console.error(x);
      $app.className = 'login-wrap';
      $app.innerHTML = '<div class="login card">' + brand() + '<p class="err">Errore di collegamento. Controlla la connessione e riprova.</p><button class="btn primary wide" id="riprova">Riprova</button></div>';
      document.getElementById('riprova').onclick = function () { schermataAttesa(); boot(); };
    }
  }

  function shell() {
    $app.className = 'shell';
    $app.innerHTML =
      '<header class="top">' +
        '<button class="icon-btn menu-btn" id="menuBtn" aria-label="Indice">☰</button>' +
        '<a href="#/" class="top-brand">' + brand() + '</a>' +
        '<div class="search"><input id="q" type="search" placeholder="Cerca nei manuali (es. allergeni, abbattimento, timbratura)" autocomplete="off"></div>' +
        '<div class="top-right">' +
          '<span class="rev-pill" id="revPill" title="Revisione in vigore del manuale aperto"></span>' +
          '<button class="icon-btn" id="userBtn" aria-label="Profilo">' + esc((S.me.nome || '?').split(' ').map(function (w) { return w[0]; }).join('').slice(0, 2)) + '</button>' +
          '<div class="user-menu" id="userMenu"><div class="um-name">' + esc(S.me.nome) + '</div><div class="um-sub">' + esc(chiSei(S.me)) + (S.me.ruolo ? ' · ' + esc(S.me.ruolo) : '') + '</div>' +
            (S.me.admin ? '<a href="#/gestione" class="um-item">Gestione collaboratori e revisioni</a>' : '') +
            '<a href="#/revisioni" class="um-item">Storico revisioni</a>' +
            (API.mode === 'email' && S.me.kaizen ? '<a href="../" class="um-item">Torna alla App Kaizen</a>' : '') +
            '<button class="um-item" id="logout">Esci</button></div>' +
        '</div>' +
      '</header>' +
      '<div id="ackBar"></div>' +
      '<div class="body"><nav class="side" id="side"></nav><div class="scrim" id="scrim"></div><main class="main" id="main"></main></div>';
    renderSide();
    renderAckBar();
    var q = document.getElementById('q');
    var t;
    q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () {
      var v = q.value.trim();
      if (v.length >= 2) location.hash = '#/cerca/' + encodeURIComponent(v); else if (!v && location.hash.indexOf('#/cerca') === 0) location.hash = '#/';
    }, 220); });
    document.getElementById('menuBtn').onclick = function () { document.body.classList.toggle('nav-open'); };
    document.getElementById('scrim').onclick = function () { document.body.classList.remove('nav-open'); };
    document.getElementById('userBtn').onclick = function (e) { e.stopPropagation(); document.getElementById('userMenu').classList.toggle('open'); };
    document.addEventListener('click', function () { var m = document.getElementById('userMenu'); if (m) m.classList.remove('open'); });
    document.getElementById('logout').onclick = async function () { cancellaCache(); await API.logout(); location.hash = ''; renderLogin('phone'); };
  }

  function renderAckBar() {
    var bar = document.getElementById('ackBar');
    if (!bar) return;
    var pend = pubblicati().filter(function (m) { return !m.acked; });
    if (!pend.length) { bar.innerHTML = ''; return; }
    var txt = pend.length === 1
      ? '<b>' + esc(pend[0].titolo) + '</b>: revisione ' + esc(pend[0].rev.codice) + ' in vigore. Leggi le novità e conferma la presa visione.'
      : '<b>' + pend.length + ' manuali</b> hanno una revisione da confermare.';
    bar.innerHTML = '<div class="ack-bar"><span>' + txt + '</span><button class="btn small primary" id="ackOpen">Leggi e conferma</button></div>';
    document.getElementById('ackOpen').onclick = function () { openAck(pend[0]); };
  }
  function openAck(mm) {
    var r = mm.rev;
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="modal-card"><p class="kicker">' + esc(mm.titolo) + '</p><h2>Revisione ' + esc(r.codice) + '</h2>' +
      '<p class="muted">' + (r.data_doc ? esc(r.data_doc) + ' · ' : '') + 'pubblicata il ' + fmtDate(r.pubblicata_il) + '</p>' +
      '<h3>Cosa cambia</h3><div class="note">' + (r.note ? esc(r.note).replace(/\n/g, '<br>') : 'Nessuna nota.') + '</div>' +
      '<p class="fine">Confermando dichiari di aver letto e compreso il documento «' + esc(mm.titolo) + '» nella revisione in vigore.</p>' +
      '<div class="modal-actions"><button class="btn" id="mClose">Più tardi</button><button class="btn primary" id="mOk">Ho letto e compreso</button></div></div>';
    document.body.appendChild(m);
    m.querySelector('#mClose').onclick = function () { m.remove(); };
    m.querySelector('#mOk').onclick = async function () {
      try {
        await API.ack(r.id); mm.acked = new Date().toISOString(); var cc = leggiCache(); if (cc) { cc.letture = cc.letture || {}; cc.letture[r.id] = mm.acked; scriviCache(cc); } m.remove(); renderAckBar(); toast('Presa visione registrata. Grazie!');
        if (/^#\/(m\/\d+)?$|^$/.test(location.hash)) route();
      } catch (x) { toast('Non riuscito: ' + x.message); }
    };
  }

  function renderSide(activeId, mid) {
    var side = document.getElementById('side'); if (!side) return;
    var act = activeId ? S.byId[activeId] : null;
    if (act) mid = act.m;
    if (mid) S.curM = mid;
    var mm = man(S.curM) || {};
    var pill = document.getElementById('revPill');
    if (pill) { pill.textContent = mm.rev ? 'Rev. ' + mm.rev.codice : ''; pill.style.display = mm.rev ? '' : 'none'; }
    var pubs = pubblicati();
    side.innerHTML =
      (pubs.length > 1 ? '<label class="side-man"><span>Manuale</span><select id="manSel">' + pubs.map(function (x) {
        return '<option value="' + x.id + '"' + (x.id === S.curM ? ' selected' : '') + '>' + esc(x.titolo) + '</option>';
      }).join('') + '</select></label>' : '') +
      ((S.att || []).length ? '<a class="side-att" href="#/allegati">📄 Schede e materiali <span class="muted">' + S.att.length + '</span></a>' : '') +
      '<div class="side-head"><a href="#/m/' + (mm.id || '') + '">Indice</a></div>' +
      (mm.parts || []).map(function (p) {
        var secs = mm.sections.filter(function (s) { return s.part === p.id; });
        if (!secs.length) return '';
        if (secs.length === 1) {
          var s1 = secs[0];
          return '<a class="side-link' + (activeId === s1.id ? ' active' : '') + '" href="#/s/' + s1.id + '">' +
            (s1.num ? '<span class="num">' + esc(s1.num) + '</span>' : '') + '<span>' + esc(s1.num ? s1.title : p.title) + (s1.riservata ? ' 🔒' : '') + '</span></a>';
        }
        var open = act && act.part === p.id;
        return '<details class="part"' + (open ? ' open' : '') + '><summary>' + esc(p.title) + '</summary><ul>' +
          secs.map(function (s) {
            return '<li><a href="#/s/' + s.id + '" class="' + (activeId === s.id ? 'active' : '') + '">' +
              (s.num ? '<span class="num">' + esc(s.num) + '</span>' : '') + '<span>' + esc(s.intro ? 'Introduzione' : s.title) + (s.riservata ? ' 🔒' : '') + '</span></a></li>';
          }).join('') + '</ul></details>';
      }).join('');
    side.insertAdjacentHTML('beforeend', '<p class="by side-by"><a href="javascript:void 0" class="ver-link">Kaizen Docs ' + esc(window.KD_VERSIONE || '') + ' by XAgile</a></p>');
    var sel = document.getElementById('manSel');
    if (sel) sel.onchange = function () { location.hash = '#/m/' + sel.value; };
    if (act) { var a = side.querySelector('a.active'); if (a && a.scrollIntoViewIfNeeded) a.scrollIntoViewIfNeeded(); }
  }

  /* ---------------- Viste ---------------- */
  function route() {
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    document.body.classList.remove('nav-open');
    var main = document.getElementById('main'); if (!main) return;
    main.scrollTop = 0; window.scrollTo(0, 0);
    if (h.indexOf('s/') === 0) return viewSection(h.slice(2));
    if (h.indexOf('m/') === 0) return viewManual(+h.slice(2));
    if (h.indexOf('cerca/') === 0) return viewSearch(h.slice(6));
    var qi = document.getElementById('q'); if (qi && document.activeElement !== qi) qi.value = '';
    if (h === 'gestione' && S.me.admin) return viewAdmin();
    if (h === 'revisioni') return viewRevisions();
    if (h === 'allegati') return viewAllegati();
    if (h.indexOf('allegato/') === 0) { viewAllegati(); return openViewer(+h.slice(9)); }
    viewHome();
  }

  function viewHome() {
    var pubs = pubblicati();
    if (pubs.length <= 1) return viewManual(pubs.length ? pubs[0].id : null);
    renderSide();
    var main = document.getElementById('main');
    main.innerHTML = '<div class="page home">' +
      '<p class="kicker">' + esc(C.NOME_AZIENDA) + '</p><h1>Manuali e procedure</h1>' +
      '<p class="lead">Ciao ' + esc((S.me.nome || '').split(' ')[0]) + '. Qui trovi sempre l\'ultima revisione di ogni manuale: cerca una parola in alto o scegli un manuale.</p>' +
      '<div class="man-list">' + pubs.map(function (m) {
        return '<a class="man-card" href="#/m/' + m.id + '"><span class="man-t">' + esc(m.titolo) + '</span>' +
          (m.sottotitolo ? '<span class="man-s">' + esc(m.sottotitolo) + '</span>' : '') +
          '<span class="man-meta">Rev. ' + esc(m.rev.codice) + (m.rev.data_doc ? ' · ' + esc(m.rev.data_doc) : '') + ' · ' + m.sections.length + ' sezioni</span>' +
          (m.completo === false ? '<span class="man-s">Solo le parti comuni a tutti</span>' : '') +
          '<span class="man-ack">' + (m.acked ? '<span class="tag ok">✓ letto</span>' : '<span class="tag warn">da confermare</span>') + '</span></a>';
      }).join('') + '</div>' +
      ((S.att || []).length ? '<h2 class="toc-title">Schede e materiali</h2>' + attCards(S.att) : '') + '</div>';
  }

  function viewManual(mid) {
    var m = man(mid);
    renderSide(null, m ? m.id : null);
    var main = document.getElementById('main');
    if (!m || !m.rev) { main.innerHTML = '<div class="page"><h1>' + esc(m ? m.titolo : 'Manuale') + '</h1><p>Non ancora pubblicato.</p>' + (S.me.admin ? '<p><a href="#/gestione">Pubblica la prima revisione</a></p>' : '') + '</div>'; return; }
    var quick = m.id === 1 ? ['5-6', '3-2', '6-2', '5-1', '9-1', '7-4'].filter(function (id) { return S.byId[id]; }) : [];
    var att = (S.att || []).filter(function (a) { var x = a.sez_id && S.byId[a.sez_id]; return x && x.m === m.id; });
    main.innerHTML = '<div class="page home">' +
      (pubblicati().length > 1 ? '<div class="crumbs"><a href="#/">Tutti i manuali</a></div>' : '') +
      '<p class="kicker">' + esc(C.NOME_AZIENDA) + (m.sottotitolo ? ' · ' + esc(m.sottotitolo) : '') + '</p><h1>' + esc(m.titolo) + '</h1>' +
      (pubblicati().length > 1 ? '' : '<p class="lead">Ciao ' + esc((S.me.nome || '').split(' ')[0]) + '. Qui trovi sempre l\'ultima revisione del manuale: cerca una parola in alto o scegli un capitolo.</p>') +
      (m.completo === false ? '<p class="note parz">Il manuale non è del tuo reparto: vedi solo le parti comuni a tutti.</p>' : '') +
      '<div class="meta-row"><span>Revisione <b>' + esc(m.rev.codice) + '</b></span>' + (m.rev.data_doc ? '<span>' + esc(m.rev.data_doc) + '</span>' : '') +
      '<span>' + (m.acked ? '✓ Presa visione confermata il ' + fmtDate(m.acked) : '<a href="javascript:void 0" id="ackLink">Conferma la presa visione</a>') + '</span></div>' +
      (quick.length ? '<div class="quick">' + quick.map(function (id) {
        var s = S.byId[id]; return '<a class="quick-card" href="#/s/' + id + '"><span class="num">' + esc(s.num) + '</span>' + esc(s.title) + '</a>';
      }).join('') + '</div>' : '') +
      (att.length ? '<h2 class="toc-title">Schede collegate</h2>' + attCards(att) : '') +
      '<h2 class="toc-title">Indice</h2><div class="toc">' + m.parts.map(function (p) {
        var secs = m.sections.filter(function (s) { return s.part === p.id; });
        if (!secs.length) return '';
        var label = secs.length === 1 && secs[0].num ? '<span><span class="num">' + esc(secs[0].num) + '</span> ' + esc(secs[0].title) + '</span>' : '<span>' + esc(p.title) + '</span>';
        return '<a class="toc-row" href="#/s/' + secs[0].id + '">' + label + '<span class="muted">' + (secs.length === 1 ? (secs[0].riservata ? '🔒' : '') : secs.length + ' sezioni') + '</span></a>';
      }).join('') + '</div></div>';
    var al = document.getElementById('ackLink'); if (al) al.onclick = function () { openAck(m); };
  }

  function viewSection(id) {
    var s = S.byId[id];
    if (!s) return viewHome();
    renderSide(id);
    var part = S.parts.find(function (p) { return p.id === s.part; });
    var mm = man(s.m), prev = mm.sections[s.i - 1], next = mm.sections[s.i + 1];
    var hl = sessionStorageGet('hl');
    var main = document.getElementById('main');
    main.innerHTML = '<article class="page section">' +
      '<div class="crumbs"><a href="#/m/' + mm.id + '">' + esc(mm.titolo) + '</a>' + (part && !(s.num && /^\d{1,2}$/.test(s.num)) ? ' › ' + esc(part.title) : '') + '</div>' +
      '<h1>' + (s.num ? '<span class="num">' + esc(s.num) + '</span> ' : '') + esc(s.intro ? (part ? part.title : s.title) : s.title) + '</h1>' +
      (s.riservata ? '<p><span class="tag warn">Solo amministratori: i collaboratori non vedono questa sezione</span></p>' : '') +
      '<div class="sec-tools"><a class="btn small" id="share" target="_blank" rel="noopener">Condividi su WhatsApp</a><button class="btn small" id="copyLink">Copia link</button></div>' +
      (s.sub.length > 1 ? '<div class="subtoc">' + s.sub.map(function (x) { return '<a href="javascript:void 0" data-sub="' + x.id + '">' + esc(x.title) + '</a>'; }).join('') + '</div>' : '') +
      attCards((S.att || []).filter(function (a) { return a.sez_id === s.id; })) +
      '<div class="content" id="content">' + s.html + '</div>' +
      '<div class="pager">' +
        (prev ? '<a href="#/s/' + prev.id + '" class="pg prev"><small>Precedente</small>' + esc((prev.num ? prev.num + ' ' : '') + prev.title) + '</a>' : '<span></span>') +
        (next ? '<a href="#/s/' + next.id + '" class="pg next"><small>Successivo</small>' + esc((next.num ? next.num + ' ' : '') + next.title) + '</a>' : '<span></span>') +
      '</div></article>';
    var url = location.href.split('#')[0] + '#/s/' + s.id;
    var label = mm.titolo + ' ' + C.NOME_AZIENDA + ' – ' + (s.num ? s.num + ' ' : '') + s.title;
    document.getElementById('share').href = 'https://wa.me/?text=' + encodeURIComponent(label + '\n' + url);
    document.getElementById('copyLink').onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Link copiato'); }, function () { toast('Copia non riuscita'); });
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-sub]'), function (a) {
      a.onclick = function () { var el = document.getElementById(a.getAttribute('data-sub')); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    });
    if (hl) { highlight(document.getElementById('content'), hl); sessionStorageSet('hl', ''); }
  }
  function sessionStorageGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return S['_' + k]; } }
  function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { S['_' + k] = v; } }

  function terms(q) { return fold(q).split(/\s+/).filter(function (t) { return t.length >= 2; }); }
  function highlight(root, q) {
    var ts = terms(q); if (!ts.length) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    var first = null;
    nodes.forEach(function (node) {
      var txt = node.nodeValue, f = fold(txt), hits = [];
      ts.forEach(function (t) { var i = 0; while ((i = f.indexOf(t, i)) >= 0) { hits.push([i, i + t.length]); i += t.length; } });
      if (!hits.length) return;
      hits.sort(function (a, b) { return a[0] - b[0]; });
      var frag = document.createDocumentFragment(), pos = 0;
      hits.forEach(function (h) {
        if (h[0] < pos) return;
        frag.appendChild(document.createTextNode(txt.slice(pos, h[0])));
        var m = document.createElement('mark'); m.textContent = txt.slice(h[0], h[1]); frag.appendChild(m);
        if (!first) first = m;
        pos = h[1];
      });
      frag.appendChild(document.createTextNode(txt.slice(pos)));
      node.parentNode.replaceChild(frag, node);
    });
    if (first) setTimeout(function () { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
  }

  function viewSearch(q) {
    renderSide();
    var input = document.getElementById('q'); if (input && input.value !== q) input.value = q;
    var ts = terms(q);
    var res = S.sections.map(function (s) {
      var ft = fold(s.text), fti = fold((s.num || '') + ' ' + s.title + ' ' + s.sub.map(function (x) { return x.title; }).join(' '));
      var score = 0, all = true;
      ts.forEach(function (t) {
        var c = ft.split(t).length - 1, ct = fti.split(t).length - 1;
        if (!c && !ct) all = false;
        score += c + ct * 15;
      });
      return { s: s, score: all ? score : 0 };
    }).filter(function (r) { return r.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    var main = document.getElementById('main');
    main.innerHTML = '<div class="page"><h1 class="search-h">' + res.length + (res.length === 1 ? ' risultato' : ' risultati') + ' per «' + esc(q) + '»</h1>' +
      (res.length ? '<div class="results">' + res.map(function (r) {
        var s = r.s, part = S.parts.find(function (p) { return p.id === s.part; });
        return '<a class="result" href="#/s/' + s.id + '" data-q="' + esc(q) + '"><div class="r-title">' + (s.num ? '<span class="num">' + esc(s.num) + '</span> ' : '') + esc(s.intro ? part.title : s.title) + '</div>' +
          '<div class="r-part">' + (pubblicati().length > 1 ? esc(man(s.m).titolo) + (part && !/^\d{1,2}$/.test(s.num || '') ? ' › ' : '') : '') + esc(part && !/^\d{1,2}$/.test(s.num || '') ? part.title : '') + '</div><div class="r-snip">' + snippet(s.text, ts) + '</div></a>';
      }).join('') + '</div>' : '<p class="muted">Nessun risultato. Prova con una parola diversa o più corta.</p>') + '</div>';
    Array.prototype.forEach.call(main.querySelectorAll('.result'), function (a) {
      a.addEventListener('click', function () { sessionStorageSet('hl', q); });
    });
  }
  function snippet(text, ts) {
    var f = fold(text), i = -1;
    ts.some(function (t) { i = f.indexOf(t); return i >= 0; });
    if (i < 0) i = 0;
    var a = Math.max(0, i - 70), b = Math.min(text.length, i + 170);
    var part = (a > 0 ? '…' : '') + text.slice(a, b) + (b < text.length ? '…' : '');
    var out = esc(part), fo = fold(part);
    // evidenzia (lavorando sul testo "piegato" per accenti e maiuscole)
    var marks = [];
    ts.forEach(function (t) { var j = 0; while ((j = fo.indexOf(t, j)) >= 0) { marks.push([j, j + t.length]); j += t.length; } });
    if (!marks.length) return out;
    marks.sort(function (x, y) { return x[0] - y[0]; });
    var res = '', pos = 0;
    marks.forEach(function (m) { if (m[0] < pos) return; res += esc(part.slice(pos, m[0])) + '<mark>' + esc(part.slice(m[0], m[1])) + '</mark>'; pos = m[1]; });
    return res + esc(part.slice(pos));
  }

  async function viewRevisions() {
    renderSide();
    var main = document.getElementById('main');
    var revs = await API.revisioniTutte();
    main.innerHTML = '<div class="page"><h1>Storico revisioni</h1><p class="muted">Per ogni manuale è in vigore solo l\'ultima revisione pubblicata.</p>' +
      S.manuali.map(function (m) {
        var rr = revs.filter(function (r) { return r.manuale_id === m.id; });
        if (!rr.length) return '';
        return '<h2 class="toc-title" style="margin-top:26px">' + esc(m.titolo) + '</h2>' + rr.map(function (r) {
          return '<div class="rev-row"><div><b>Rev. ' + esc(r.codice) + '</b> ' + (r.attiva ? '<span class="tag ok">in vigore</span>' : '') + '<div class="muted">' + (r.data_doc ? esc(r.data_doc) + ' · ' : '') + 'pubblicata il ' + fmtDate(r.pubblicata_il) + '</div></div><div class="note">' + (r.note ? esc(r.note).replace(/\n/g, '<br>') : '—') + '</div></div>';
        }).join('');
      }).join('') + '</div>';
  }

  /* ---------------- Schede e materiali (PDF) ---------------- */
  function attCards(list) {
    if (!list.length) return '';
    return '<div class="att-list">' + list.map(function (a) {
      var sec = a.sez_id && S.byId[a.sez_id];
      return '<a class="att-card" href="#/allegato/' + a.id + '"><span class="att-ico">PDF</span><span class="att-txt"><b>' + esc(a.titolo) + '</b>' +
        '<small>' + (sec ? 'Collegata a ' + esc((sec.num ? sec.num + ' ' : '') + sec.title) : 'Materiale generale') +
        (a.stampabile ? ' · stampabile' : '') + (a.solo_admin ? ' · 🔒 solo amministratori' : '') + '</small></span><span class="att-go">Apri</span></a>';
    }).join('') + '</div>';
  }
  function viewAllegati() {
    renderSide();
    var main = document.getElementById('main');
    main.innerHTML = '<div class="page"><h1>Schede e materiali</h1><p class="muted">Documenti da consultare e, dove previsto, da stampare.</p>' +
      ((S.att || []).length ? attCards(S.att) : '<p class="muted">Nessun materiale caricato.</p>') + '</div>';
  }
  var pdfCache = {};
  async function loadPdf(id, get) {
    if (!window.pdfjsLib) {
      await loadScript('vendor/pdf.min.js');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    }
    if (!pdfCache[id]) {
      var b64 = await (get ? get() : API.allegatoDati(id));
      var bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      pdfCache[id] = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    }
    return pdfCache[id];
  }
  async function openViewer(id, x) {  // x: documento non ancora pubblicato { titolo, stampabile, get }
    var a = x || (S.att || []).find(function (y) { return y.id === id; });
    if (!a) return toast('Materiale non disponibile');
    var m = document.createElement('div'); m.className = 'viewer';
    m.innerHTML = '<div class="v-bar"><b>' + esc(a.titolo) + '</b><span class="v-info" id="vInfo">Caricamento…</span>' +
      (a.stampabile ? '<button class="btn small primary" id="vPrint" disabled>Stampa</button>' : '') +
      '<button class="btn small" id="vClose">Chiudi</button></div><div class="v-pages" id="vPages"></div>';
    document.body.appendChild(m); document.body.classList.add('viewer-open');
    function close() { m.remove(); document.body.classList.remove('viewer-open'); if (location.hash.indexOf('#/allegato/') === 0) history.replaceState(null, '', '#/allegati'); }
    m.querySelector('#vClose').onclick = close;
    try {
      var pdf = await loadPdf(id, x && x.get), box = m.querySelector('#vPages');
      m.querySelector('#vInfo').textContent = pdf.numPages + (pdf.numPages === 1 ? ' pagina' : ' pagine');
      var w = Math.min(box.clientWidth - 24, 1100), dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (var n = 1; n <= pdf.numPages; n++) {
        if (!document.body.contains(m)) return;
        var page = await pdf.getPage(n), vp0 = page.getViewport({ scale: 1 }), sc = w / vp0.width, vp = page.getViewport({ scale: sc * dpr });
        var c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; c.style.width = (vp.width / dpr) + 'px';
        box.appendChild(c);
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      }
      var pb = m.querySelector('#vPrint');
      if (pb) { pb.disabled = false; pb.onclick = function () { printPdf(pdf, pb); }; }
    } catch (x) { console.error(x); m.querySelector('#vInfo').textContent = 'Impossibile aprire il documento'; }
  }
  async function printPdf(pdf, btn) {
    btn.disabled = true; btn.textContent = 'Preparazione…';
    var area = document.getElementById('printArea') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'printArea' }));
    area.innerHTML = '';
    for (var n = 1; n <= pdf.numPages; n++) {
      var page = await pdf.getPage(n), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 2200 / Math.max(vp0.width, vp0.height) });
      var c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      var img = new Image(); img.src = c.toDataURL('image/jpeg', 0.92); img.className = vp0.width > vp0.height ? 'land' : 'port';
      area.appendChild(img);
    }
    await new Promise(function (r) { setTimeout(r, 200); });
    document.body.classList.add('printing');
    var done = function () { document.body.classList.remove('printing'); area.innerHTML = ''; btn.disabled = false; btn.textContent = 'Stampa'; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    try { window.print(); } catch (e) { toast('Stampa non disponibile in questa finestra'); }
    setTimeout(function () { if (document.body.classList.contains('printing')) done(); }, 60000);
  }

  /* ---------------- Gestione (amministratori) ---------------- */
  async function viewAdmin(tab) {
    renderSide();
    tab = tab || S._adminTab || 'collab'; S._adminTab = tab;
    var main = document.getElementById('main');
    main.innerHTML = '<div class="page wide"><h1>Gestione</h1><div class="tabs">' +
      '<button data-t="collab" class="' + (tab === 'collab' ? 'on' : '') + '">Collaboratori</button>' +
      '<button data-t="pub" class="' + (tab === 'pub' ? 'on' : '') + '">Pubblica nuova revisione</button>' +
      '<button data-t="att" class="' + (tab === 'att' ? 'on' : '') + '">Schede e materiali</button>' +
      (API.proposte ? '<button data-t="riv" class="' + (tab === 'riv' ? 'on' : '') + '">Da revisionare' + (S.nRiv ? ' (' + S.nRiv + ')' : '') + '</button>' : '') +
      (API.mode === 'email' ? '<button data-t="rep" class="' + (tab === 'rep' ? 'on' : '') + '">Reparti dei manuali</button>' : '') +
      (API.mode === 'codice' ? '<button data-t="cod" class="' + (tab === 'cod' ? 'on' : '') + '">Codice di accesso</button>' : '') + '</div><div id="tabBody">Caricamento…</div></div>';
    Array.prototype.forEach.call(main.querySelectorAll('.tabs button'), function (b) { b.onclick = function () { viewAdmin(b.getAttribute('data-t')); }; });
    if (tab === 'collab') return adminCollab();
    if (tab === 'cod') return adminCodice();
    if (tab === 'rep') return adminReparti();
    if (tab === 'riv') return adminRevisiona();
    if (tab === 'att') return adminAllegati();
    adminPublish();
  }

  async function adminCollab() {
    if (API.mode === 'email') return adminCollabEmail();
    var body = document.getElementById('tabBody');
    var list = await API.collaboratori();
    var pubs = pubblicati(), tot = pubs.length;
    var lists = await Promise.all(pubs.map(function (m) { return API.letture(m.rev.id); }));
    // per ogni collaboratore: manuale -> data della presa visione
    var readBy = {};
    lists.forEach(function (l, k) { l.forEach(function (x) { (readBy[x.collaboratore_id] = readBy[x.collaboratore_id] || {})[pubs[k].id] = x.letto_il; }); });
    function nLetti(id) { return Object.keys(readBy[id] || {}).length; }
    var attivi = list.filter(function (c) { return c.attivo; });
    var letti = attivi.filter(function (c) { return nLetti(c.id) === tot; }).length;
    function sigla(t) { var x = t.replace(/^Manuale (di |operativo di )?/i, ''); return x.charAt(0).toUpperCase() + x.slice(1); }
    function cellaLetture(c) {
      if (!c.attivo) return '';
      var r = readBy[c.id] || {}, n = nLetti(c.id);
      if (tot === 1) return n ? '<span class="tag ok">✓ ' + fmtDate(r[pubs[0].id]) + '</span>' : '<span class="tag warn">da confermare</span>';
      return '<span class="tag ' + (n === tot ? 'ok' : 'warn') + '">' + (n === tot ? '✓ ' : '') + n + ' / ' + tot + '</span>' +
        '<div class="pv-list">' + pubs.map(function (m) {
          return '<div class="pv' + (r[m.id] ? ' ok' : '') + '">' + (r[m.id] ? '✓ ' : '○ ') + esc(sigla(m.titolo)) + ' · Rev. ' + esc(m.rev.codice) + (r[m.id] ? ' · ' + fmtDate(r[m.id]) : ' · da confermare') + '</div>';
        }).join('') + '</div>';
    }
    body.innerHTML =
      '<div class="stats"><div><b>' + attivi.length + '</b><span>collaboratori attivi</span></div><div><b>' + letti + ' / ' + attivi.length + '</b><span>hanno confermato ' + (tot === 1 ? 'la revisione in vigore' : 'tutti i ' + tot + ' manuali in vigore') + '</span></div></div>' +
      '<form class="add-row" id="addF"><input id="aN" placeholder="Nome e cognome" required><input id="aP" type="tel" placeholder="Cellulare (es. 333 123 4567)" required>' +
      '<select id="aR"><option value="">Ruolo…</option>' + ['S1', 'S2', 'S3', 'S4', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3', 'PROD', 'Pizzeria', 'Lavaggio', 'Amministrazione'].map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select>' +
      '<label class="chk"><input type="checkbox" id="aA"> amministratore</label><button class="btn primary">Aggiungi</button></form>' +
      '<div class="tbl"><table class="admin-t"><thead><tr><th>Nome</th><th>Cellulare</th><th>Ruolo</th><th>Ultimo accesso</th><th>Prese visione</th><th>Accesso</th></tr></thead><tbody>' +
      list.map(function (c) {
        return '<tr class="' + (c.attivo ? '' : 'off') + '"><td>' + esc(c.nome) + (c.admin ? ' <span class="tag">admin</span>' : '') + '</td><td>' + esc(fmtPhone(c.telefono)) + '</td><td>' + esc(c.ruolo || '') + '</td>' +
          '<td>' + fmtDate(c.ultimo_accesso, true) + '</td><td>' + cellaLetture(c) + '</td>' +
          '<td><button class="btn small ' + (c.attivo ? 'danger' : '') + '" data-id="' + c.id + '" data-on="' + (c.attivo ? 0 : 1) + '">' + (c.attivo ? 'Disattiva' : 'Riattiva') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="fine">Disattivando un collaboratore l\'accesso viene bloccato subito: il database non gli restituisce più il manuale, anche se ha ancora il link aperto.</p>';
    document.getElementById('addF').onsubmit = async function (e) {
      e.preventDefault();
      var tel = API.normPhone(document.getElementById('aP').value);
      if (tel.length < 11) return toast('Numero non valido');
      try {
        await API.saveCollaboratore({ nome: document.getElementById('aN').value.trim(), telefono: tel, ruolo: document.getElementById('aR').value, admin: document.getElementById('aA').checked });
        toast('Collaboratore aggiunto'); adminCollab();
      } catch (x) { toast(/duplicate|già/i.test(x.message) ? 'Numero già presente' : x.message); }
    };
    Array.prototype.forEach.call(body.querySelectorAll('button[data-id]'), function (b) {
      b.onclick = async function () {
        var on = b.getAttribute('data-on') === '1';
        if (!on && !(await ask('Disattivare l\'accesso di questo collaboratore? Non potrà più aprire il manuale.', 'Disattiva'))) return;
        var id = b.getAttribute('data-id'); id = isNaN(+id) ? id : +id;
        await API.setAttivo(id, on); adminCollab();
      };
    });
  }

  /* --- 2.0: collaboratori con email e reparto. Le persone della App Kaizen compaiono da sole;
     gli altri (fuori dal Kaizen) si aggiungono qui. L'account (email + password provvisoria)
     si crea in Supabase, Authentication > Add user. --- */
  async function adminCollabEmail() {
    var body = document.getElementById('tabBody');
    var list = await API.collaboratori();
    var pubs = pubblicati(), tot = pubs.length;
    var lists = await Promise.all(pubs.map(function (m) { return API.letture(m.rev.id); }));
    var readBy = {};
    lists.forEach(function (l, k) { l.forEach(function (x) { (readBy[x.collaboratore_id] = readBy[x.collaboratore_id] || {})[pubs[k].id] = x.letto_il; }); });
    var attivi = list.filter(function (c) { return c.attivo; });
    var letti = attivi.filter(function (c) { return Object.keys(readBy[c.id] || {}).length === tot; }).length;
    function opzReparti(sel) { return '<option value="">— nessun reparto —</option>' + (S.aree || []).map(function (a) { return '<option' + (a === sel ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join(''); }
    function livello(c) {
      if (c.admin || c.kaizen_admin) return '<span class="tag">amministratore</span>';
      if (c.referente) return '<span class="tag ok">referente · tutti i reparti</span>';
      return '<span class="tag muted-tag">collaboratore</span>';
    }
    body.innerHTML =
      '<div class="stats"><div><b>' + attivi.length + '</b><span>collaboratori attivi</span></div><div><b>' + letti + ' / ' + attivi.length + '</b><span>hanno confermato tutti i manuali in vigore</span></div></div>' +
      '<details class="howto"><summary>Chi vede cosa</summary><ul>' +
        '<li><b>Amministratore</b>: vede tutto ed è l\'unico che pubblica (gli amministratori della App Kaizen lo sono anche qui).</li>' +
        '<li><b>Referente</b> (lettera A, R o A/R nella Matrice RACI): vede i manuali di tutti i reparti.</li>' +
        '<li><b>Collaboratore</b>: vede i manuali del suo reparto e le parti comuni a tutti. Per chi usa la App Kaizen contano anche le aree dove ha una lettera nella Matrice.</li></ul>' +
        '<p>Le persone della App Kaizen compaiono qui da sole ed entrano con lo stesso account. Per chi è fuori dal Kaizen: aggiungilo qui sotto, poi crea il suo account in Supabase (Authentication → Add user, con l\'email e una password provvisoria) e comunicagli la password: al primo accesso sceglierà la sua.</p></details>' +
      '<form class="add-row" id="addF"><input id="aN" placeholder="Nome e cognome" required><input id="aE" type="email" placeholder="Email" required>' +
      '<input id="aR" placeholder="Ruolo (es. Lavaggio)"><select id="aRep">' + opzReparti('') + '</select>' +
      '<label class="chk"><input type="checkbox" id="aA"> amministratore</label><button class="btn primary">Aggiungi</button></form>' +
      '<div class="tbl"><table class="admin-t"><thead><tr><th>Nome</th><th>Email</th><th>Reparto</th><th>Vede</th><th>Ultimo accesso</th><th>Prese visione</th><th>Accesso</th></tr></thead><tbody>' +
      list.map(function (c) {
        var n = Object.keys(readBy[c.id] || {}).length;
        return '<tr class="' + (c.attivo ? '' : 'off') + '"><td>' + esc(c.nome) + (c.kaizen ? ' <span class="tag">App Kaizen</span>' : '') + (c.ruolo ? '<div class="muted" style="font-size:12px">' + esc(c.ruolo) + '</div>' : '') + '</td>' +
          '<td>' + esc(c.email) + '</td>' +
          '<td><select data-rep="' + c.id + '">' + opzReparti(c.reparto || '') + '</select></td>' +
          '<td>' + livello(c) + '</td><td>' + fmtDate(c.ultimo_accesso, true) + '</td>' +
          '<td>' + (c.attivo ? '<span class="tag ' + (n === tot ? 'ok' : 'warn') + '">' + (n === tot ? '✓ ' : '') + n + ' / ' + tot + '</span>' : '') + '</td>' +
          '<td><button class="btn small ' + (c.attivo ? 'danger' : '') + '" data-id="' + c.id + '" data-on="' + (c.attivo ? 0 : 1) + '">' + (c.attivo ? 'Disattiva' : 'Riattiva') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="fine">Disattivando un collaboratore l\'accesso ai manuali viene bloccato subito, anche se ha ancora il sito aperto. Non cambia niente nella App Kaizen.</p>';
    document.getElementById('addF').onsubmit = async function (e) {
      e.preventDefault();
      try {
        await API.saveCollaboratore({ nome: document.getElementById('aN').value.trim(), email: document.getElementById('aE').value.trim(), ruolo: document.getElementById('aR').value.trim(),
          reparto: document.getElementById('aRep').value, admin: document.getElementById('aA').checked });
        toast('Collaboratore aggiunto: ora crea il suo account in Supabase'); adminCollabEmail();
      } catch (x) { toast(x.message); }
    };
    Array.prototype.forEach.call(body.querySelectorAll('select[data-rep]'), function (sel) {
      sel.onchange = async function () {
        var c = list.find(function (x) { return String(x.id) === sel.getAttribute('data-rep'); });
        try { await API.saveCollaboratore({ id: c.id, nome: c.nome, email: c.email, ruolo: c.ruolo, reparto: sel.value, admin: c.admin }); c.reparto = sel.value; toast('Reparto salvato'); }
        catch (x) { toast(x.message); sel.value = c.reparto || ''; }
      };
    });
    Array.prototype.forEach.call(body.querySelectorAll('button[data-id]'), function (b) {
      b.onclick = async function () {
        var on = b.getAttribute('data-on') === '1';
        if (!on && !(await ask('Disattivare l\'accesso ai manuali di questo collaboratore?', 'Disattiva'))) return;
        try { await API.setAttivo(+b.getAttribute('data-id'), on); adminCollabEmail(); } catch (x) { toast(x.message); }
      };
    });
  }

  /* --- 2.2: documenti proposti dal responsabile alla chiusura di una storia (App Kaizen).
     L'amministratore li apre, poi li valida e pubblica tra le schede oppure li rimanda indietro con una nota
     (il responsabile riceve un promemoria nella App Kaizen). --- */
  function opzSezioni(sel) {
    return '<option value="">— nessuna (solo elenco generale) —</option>' + pubblicati().map(function (m) {
      return '<optgroup label="' + esc(m.titolo) + '">' + m.sections.map(function (x) {
        return '<option value="' + esc(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + esc((x.num ? x.num + ' ' : '') + (x.intro ? 'Parte – ' + x.title : x.title)) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
  }
  async function adminRevisiona() {
    var body = document.getElementById('tabBody');
    var list; try { list = await API.proposte(); } catch (x) { body.innerHTML = '<p class="err">Elenco non disponibile: ' + esc(x.message) + '</p>'; return; }
    var da = list.filter(function (p) { return p.stato === 'da revisionare'; }), fatte = list.filter(function (p) { return p.stato !== 'da revisionare'; });
    S.nRiv = da.length;
    var b = document.querySelector('.tabs button[data-t="riv"]'); if (b) b.textContent = 'Da revisionare' + (da.length ? ' (' + da.length + ')' : '');
    function testa(p) {
      return '<b>' + esc(p.titolo) + '</b><div class="muted" style="font-size:13px">Dalla storia ' + esc(p.storia) + (p.storia_titolo ? ' – ' + esc(p.storia_titolo) : '') +
        ' · proposto da ' + esc(p.proposto_da) + ' il ' + fmtDate(p.creato_il, true) + ' · ' + esc(p.nome_file) + ' · ' + Math.round(p.dimensione / 1024) + ' KB</div>' +
        (p.nota ? '<div class="note" style="margin-top:6px">' + esc(p.nota) + '</div>' : '');
    }
    body.innerHTML = '<p>Qui arrivano i PDF che il responsabile allega quando chiude una storia nella App Kaizen. Aprili, poi <b>validali e pubblicali</b> tra le schede oppure <b>rimandali indietro</b> con una nota: il responsabile riceve un promemoria nella App.</p>' +
      (da.length ? da.map(function (p) {
        return '<div class="pub riv" data-riv="' + p.id + '">' + testa(p) +
          '<p><button class="btn small" data-apri="' + p.id + '">Apri il PDF</button></p>' +
          '<label>Titolo della scheda<input data-k="titolo" value="' + esc(p.titolo) + '"></label>' +
          '<label>Collega alla sezione<select data-k="sez">' + opzSezioni('') + '</select></label>' +
          '<label class="chk"><input type="checkbox" data-k="stamp" checked> stampabile</label> <label class="chk"><input type="checkbox" data-k="adm"> 🔒 solo amministratori</label>' +
          '<p><button class="btn primary small" data-ok="' + p.id + '">✓ Valida e pubblica</button> <button class="btn small" data-no="' + p.id + '">Rimanda indietro</button></p>' +
          '<div data-k="rim" hidden><label>Che cosa va sistemato (arriva al responsabile)<textarea data-k="nota" rows="3"></textarea></label><p><button class="btn small danger" data-nok="' + p.id + '">Rimanda con questa nota</button></p></div></div>';
      }).join('') : '<p class="muted">Nessun documento da revisionare.</p>') +
      (fatte.length ? '<h2 class="toc-title" style="margin-top:28px">Già decisi</h2><div class="tbl"><table class="admin-t"><thead><tr><th>Documento</th><th>Storia</th><th>Esito</th></tr></thead><tbody>' +
        fatte.map(function (p) {
          return '<tr><td>' + esc(p.titolo) + '<div class="muted" style="font-size:12px">' + esc(p.proposto_da) + ' · ' + fmtDate(p.creato_il) + '</div></td><td>' + esc(p.storia) + '</td><td>' +
            (p.stato === 'pubblicata' ? '<span class="tag ok">✓ pubblicato</span>' : '<span class="tag warn">rimandato</span>' + (p.esito_nota ? '<div class="muted" style="font-size:12px">' + esc(p.esito_nota) + '</div>' : '')) +
            '<div class="muted" style="font-size:12px">' + esc(p.deciso_da || '') + ' · ' + fmtDate(p.deciso_il) + '</div></td></tr>';
        }).join('') + '</tbody></table></div>' : '');
    function box(id) { return body.querySelector('[data-riv="' + id + '"]'); }
    function val(id, k) { return box(id).querySelector('[data-k="' + k + '"]'); }
    Array.prototype.forEach.call(body.querySelectorAll('[data-apri]'), function (b) {
      b.onclick = function () {
        var id = +b.getAttribute('data-apri'), p = da.find(function (x) { return x.id === id; });
        openViewer('p' + id, { titolo: p.titolo + ' (da revisionare)', stampabile: false, get: function () { return API.propostaDati(id); } });
      };
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-ok]'), function (b) {
      b.onclick = async function () {
        var id = +b.getAttribute('data-ok'), t = val(id, 'titolo').value.trim();
        if (!t) return toast('Scrivi il titolo della scheda');
        if (!(await ask('Pubblicare «' + t + '» tra le schede? Lo vedranno ' + (val(id, 'adm').checked ? 'solo gli amministratori' : 'tutti i collaboratori') + '.', 'Pubblica'))) return;
        try {
          await API.propostaPubblica(id, { titolo: t, sez_id: val(id, 'sez').value, stampabile: val(id, 'stamp').checked, solo_admin: val(id, 'adm').checked });
          toast('Documento pubblicato'); cancellaCache(); S.att = await API.allegati(); renderSide(); adminRevisiona();
        } catch (x) { toast(x.message); }
      };
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-no]'), function (b) {
      b.onclick = function () { var r = val(+b.getAttribute('data-no'), 'rim'); r.hidden = false; r.querySelector('textarea').focus(); };
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-nok]'), function (b) {
      b.onclick = async function () {
        var id = +b.getAttribute('data-nok'), n = val(id, 'nota').value.trim();
        if (!n) return toast('Scrivi che cosa va sistemato');
        try { await API.propostaRimanda(id, n); toast('Rimandato: il responsabile riceve un promemoria'); adminRevisiona(); }
        catch (x) { toast(x.message); }
      };
    });
  }

  /* --- 2.0: per ogni manuale, i reparti che lo vedono e le parti comuni a tutti --- */
  function adminReparti() {
    var body = document.getElementById('tabBody');
    body.innerHTML = '<p>Scegli per ogni manuale i reparti che lo vedono. I referenti (A o R nella Matrice) e gli amministratori vedono comunque tutto. ' +
      'Le parti segnate come <b>comuni</b> le vedono tutti i collaboratori, di qualsiasi reparto.</p>' +
      S.manuali.map(function (m) {
        var rep = m.reparti || [], com = m.parti_comuni || [], parti = (m.rev && m.rev.parti) || [];
        return '<div class="pub rep-man" data-man="' + m.id + '"><h2 class="toc-title">' + esc(m.titolo) + '</h2>' +
          '<p class="fine">Reparti</p><div class="chips">' + (S.aree || []).map(function (a) {
            return '<label class="chk"><input type="checkbox" data-area="' + esc(a) + '"' + (rep.indexOf(a) >= 0 ? ' checked' : '') + '> ' + esc(a) + '</label>';
          }).join('') + '</div>' +
          (parti.length ? '<p class="fine">Parti comuni a tutti</p><div class="chips">' + parti.map(function (p) {
            return '<label class="chk"><input type="checkbox" data-parte="' + esc(p.id) + '"' + (com.indexOf(p.id) >= 0 ? ' checked' : '') + '> ' + esc((p.num ? p.num + ' · ' : '') + (p.title || p.id)) + '</label>';
          }).join('') + '</div>' : '<p class="muted">Le parti si potranno scegliere dopo la prima pubblicazione.</p>') +
          '<p><button class="btn primary small" data-salva="' + m.id + '">Salva</button></p></div>';
      }).join('');
    Array.prototype.forEach.call(body.querySelectorAll('[data-salva]'), function (b) {
      b.onclick = async function () {
        var box = body.querySelector('[data-man="' + b.getAttribute('data-salva') + '"]'), m = man(+b.getAttribute('data-salva'));
        var rep = Array.prototype.filter.call(box.querySelectorAll('[data-area]'), function (x) { return x.checked; }).map(function (x) { return x.getAttribute('data-area'); });
        var com = Array.prototype.filter.call(box.querySelectorAll('[data-parte]'), function (x) { return x.checked; }).map(function (x) { return x.getAttribute('data-parte'); });
        try { await API.saveReparti(m.id, rep, com); m.reparti = rep; m.parti_comuni = com; cancellaCache(); toast('Reparti di «' + m.titolo + '» salvati'); }
        catch (x) { toast(x.message); }
      };
    });
  }

  async function adminAllegati() {
    var body = document.getElementById('tabBody');
    S.att = await API.allegati();
    var opts = '<option value="">— nessuna (solo elenco generale) —</option>' + pubblicati().map(function (m) {
      return '<optgroup label="' + esc(m.titolo) + '">' + m.sections.map(function (x) {
        return '<option value="' + esc(x.id) + '">' + esc((x.num ? x.num + ' ' : '') + (x.intro ? 'Parte – ' + x.title : x.title)) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    body.innerHTML = '<div class="pub">' +
      '<p>Carica un PDF (scheda, poster, formazione). I collaboratori lo vedono dentro il sito; se è stampabile compare il pulsante Stampa. Non c\'è un pulsante per scaricare il file. Per un PowerPoint, salvalo prima come PDF (File → Esporta → PDF).</p>' +
      '<label class="file"><input type="file" id="aFile" accept="application/pdf,.pdf"><span id="aName">Scegli il PDF…</span></label>' +
      '<label>Titolo<input id="aTit" placeholder="Es. I 14 allergeni – poster A4"></label>' +
      '<label>Collega alla sezione<select id="aSez">' + opts + '</select></label>' +
      '<label class="chk"><input type="checkbox" id="aStamp" checked> stampabile</label>' +
      '<label class="chk"><input type="checkbox" id="aAdm"> 🔒 solo amministratori</label>' +
      '<p><button class="btn primary" id="aGo">Carica</button></p></div>' +
      '<h2 class="toc-title" style="margin-top:28px">Materiali caricati</h2>' +
      (S.att.length ? '<div class="tbl"><table class="admin-t"><thead><tr><th>Titolo</th><th>Sezione</th><th>Stampabile</th><th>Visibile a</th><th></th></tr></thead><tbody>' +
        S.att.map(function (a) {
          var sec = a.sez_id && S.byId[a.sez_id];
          return '<tr><td><a href="#/allegato/' + a.id + '">' + esc(a.titolo) + '</a><div class="muted" style="font-size:12px">' + esc(a.nome_file) + ' · ' + Math.round(a.dimensione / 1024) + ' KB</div></td>' +
            '<td>' + (sec ? esc(sec.num || sec.title) : '—') + '</td><td>' + (a.stampabile ? 'sì' : 'no') + '</td><td>' + (a.solo_admin ? '🔒 amministratori' : 'tutti') + '</td>' +
            '<td><button class="btn small" data-tog="' + a.id + '">' + (a.solo_admin ? 'Rendi visibile a tutti' : 'Solo amministratori') + '</button> <button class="btn small danger" data-del="' + a.id + '">Elimina</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="muted">Nessun materiale.</p>');
    var file = null;
    document.getElementById('aFile').onchange = function (e) {
      file = e.target.files[0]; if (!file) return;
      document.getElementById('aName').textContent = file.name;
      var t = document.getElementById('aTit'); if (!t.value) t.value = file.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ');
    };
    document.getElementById('aGo').onclick = async function () {
      if (!file) return toast('Scegli un file PDF');
      if (!/\.pdf$/i.test(file.name)) return toast('Serve un file PDF');
      if (file.size > 10 * 1024 * 1024) return toast('File troppo grande (massimo 10 MB)');
      var b = this; b.disabled = true; b.textContent = 'Caricamento…';
      try {
        var buf = new Uint8Array(await file.arrayBuffer()), bin = '', CH = 0x8000;
        for (var i = 0; i < buf.length; i += CH) bin += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
        await API.saveAllegato({ titolo: document.getElementById('aTit').value.trim() || file.name, sez_id: document.getElementById('aSez').value,
          nome_file: file.name, dati: btoa(bin), stampabile: document.getElementById('aStamp').checked, solo_admin: document.getElementById('aAdm').checked });
        toast('Materiale caricato'); S.att = await API.allegati(); renderSide(); adminAllegati();
      } catch (x) { toast('Caricamento non riuscito: ' + x.message); b.disabled = false; b.textContent = 'Carica'; }
    };
    Array.prototype.forEach.call(body.querySelectorAll('[data-del]'), function (b) {
      b.onclick = async function () {
        if (!(await ask('Eliminare questo materiale? Sparirà per tutti.', 'Elimina'))) return;
        await API.deleteAllegato(+b.getAttribute('data-del')); delete pdfCache[+b.getAttribute('data-del')]; S.att = await API.allegati(); renderSide(); adminAllegati();
      };
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-tog]'), function (b) {
      b.onclick = async function () {
        var a = S.att.find(function (x) { return x.id === +b.getAttribute('data-tog'); });
        await API.saveAllegato({ id: a.id, titolo: a.titolo, sez_id: a.sez_id, stampabile: a.stampabile, solo_admin: !a.solo_admin });
        adminAllegati();
      };
    });
  }

  function adminCodice() {
    var body = document.getElementById('tabBody');
    var url = location.href.split('#')[0];
    body.innerHTML = '<div class="pub">' +
      '<p>Tutti i collaboratori entrano con il proprio numero di cellulare e con questo codice comune. Il codice è salvato cifrato: neanche dal database si può rileggere, quindi annotalo quando lo cambi.</p>' +
      '<p class="fine">Cambiando il codice, chi ha già fatto l\'accesso resta collegato. Per togliere l\'accesso a una persona usa "Disattiva" nella scheda Collaboratori.</p>' +
      '<label>Nuovo codice (almeno 6 cifre o lettere)<input id="nc" inputmode="numeric" maxlength="20" autocomplete="off"></label>' +
      '<button class="btn primary" id="ncGo">Salva il nuovo codice</button>' +
      '<div id="ncShare"></div></div>';
    document.getElementById('ncGo').onclick = async function () {
      var v = document.getElementById('nc').value.trim();
      if (!(await ask('Impostare il codice di accesso «' + v + '»?', 'Salva'))) return;
      try {
        await API.setCodice(v);
        toast('Codice aggiornato');
        var msg = (C.PRODOTTO || 'Kaizen Docs') + ' · ' + C.NOME_AZIENDA + ' – manuali e procedure\n' + url + '\nAccedi con il tuo numero di cellulare e il codice: ' + v;
        document.getElementById('ncShare').innerHTML = '<p class="fine">Messaggio pronto per il gruppo WhatsApp:</p><div class="note">' + esc(msg).replace(/\n/g, '<br>') + '</div><p><a class="btn small" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">Invia su WhatsApp</a></p>';
      } catch (x) { toast(x.message); }
    };
  }

  function adminPublish() {
    var body = document.getElementById('tabBody');
    body.innerHTML = '<div class="pub">' +
      '<label>Manuale<select id="pMan">' + S.manuali.map(function (m) { return '<option value="' + m.id + '"' + (m.id === S.curM ? ' selected' : '') + '>' + esc(m.titolo) + (m.rev ? ' (in vigore Rev. ' + esc(m.rev.codice) + ')' : ' (non ancora pubblicato)') + '</option>'; }).join('') +
        '<option value="new">+ Nuovo manuale…</option></select></label>' +
      '<div id="pNew" style="display:none"><label>Titolo del nuovo manuale<input id="pNT"></label><label>Sottotitolo (facoltativo)<input id="pNS" placeholder="Es. Cucina · Pizzeria"></label></div>' +
      '<p>Carica il file Word del manuale. I titoli diventano l\'indice: Parti con stile Titolo 1 e paragrafi numerati con Titolo 2, oppure capitoli numerati «01 Titolo». Il sito si aggiorna per tutti e chiede a ciascuno la presa visione.</p>' +
      '<label class="file"><input type="file" id="docx" accept=".docx"><span id="fname">Scegli il file .docx…</span></label>' +
      '<div id="prev"></div></div>';
    document.getElementById('pMan').onchange = function () { document.getElementById('pNew').style.display = this.value === 'new' ? '' : 'none'; };
    document.getElementById('docx').onchange = async function (e) {
      var f = e.target.files[0]; if (!f) return;
      document.getElementById('fname').textContent = f.name;
      var prev = document.getElementById('prev'); prev.innerHTML = '<p class="muted">Conversione in corso…</p>';
      try {
        if (!window.mammoth) await loadScript('vendor/mammoth.browser.min.js');
        var buf = await f.arrayBuffer();
        var r = await window.mammoth.convertToHtml({ arrayBuffer: buf });
        var man = window.splitManual(r.value, document);
        var fromName = (f.name.match(/rev[ _.-]*(\d+(?:[._]\d+)?)/i) || [])[1];
        var cod = (fromName || man.meta.revisione || '').replace('_', '.');
        prev.innerHTML = '<div class="pub-sum"><div><b>' + man.parts.length + '</b> parti</div><div><b>' + man.sections.length + '</b> sezioni</div><div><b>' + Math.round(man.sections.reduce(function (a, s) { return a + s.text.split(' ').length; }, 0) / 100) / 10 + 'k</b> parole</div></div>' +
          ((fromName && man.meta.revisione && fromName.replace('_', '.') !== man.meta.revisione) ? '<p class="warn-box">Attenzione: il nome del file indica la revisione ' + esc(fromName) + ', ma la copertina del documento riporta «Revisione ' + esc(man.meta.revisione) + '». Controlla prima di pubblicare.</p>' : '') +
          '<label>Numero revisione<input id="pCod" value="' + esc(cod) + '" required></label>' +
          '<label>Cosa cambia (verrà mostrato a tutti prima della conferma)<textarea id="pNote" rows="4" placeholder="Es. Aggiornato il protocollo allergeni (5.6); nuova check-list di chiusura (9.3)."></textarea></label>' +
          '<details class="pub-index"><summary>Controlla l\'indice generato</summary><ul>' + man.sections.map(function (s) { return '<li>' + esc((s.num ? s.num + ' ' : '') + (s.intro ? '[' + s.title + ']' : s.title)) + '</li>'; }).join('') + '</ul></details>' +
          '<button class="btn primary" id="pGo">Pubblica la revisione</button>';
        document.getElementById('pGo').onclick = async function () {
          var codice = document.getElementById('pCod').value.trim();
          if (!codice) return toast('Indica il numero di revisione');
          if (!(await ask('Pubblicare la revisione ' + codice + '? Sostituirà quella in vigore per tutti i collaboratori.', 'Pubblica'))) return;
          try {
            var mv = document.getElementById('pMan').value, mid = +mv;
            if (mv === 'new') {
              var nt = document.getElementById('pNT').value.trim();
              if (!nt) return toast('Scrivi il titolo del nuovo manuale');
              mid = await API.saveManuale(null, nt, document.getElementById('pNS').value.trim());
            }
            await API.publish({ codice: codice, data_doc: man.meta.data, note: document.getElementById('pNote').value.trim() }, man, mid);
            S.curM = mid;
            toast('Revisione ' + codice + ' pubblicata'); cancellaCache(); boot().then(function () { location.hash = '#/m/' + S.curM; });
          } catch (x) { toast('Pubblicazione non riuscita: ' + x.message); }
        };
      } catch (x) { console.error(x); prev.innerHTML = '<p class="err">File non leggibile: ' + esc(x.message) + '</p>'; }
    };
  }
  function loadScript(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }

  /* ---------------- Versione ---------------- */
  async function leggiVersione() {
    var r = await fetch('versione.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('versione non disponibile');
    return await r.json();
  }
  async function mostraNovita() {
    var v; try { v = await leggiVersione(); } catch (e) { return toast('Informazioni sulla versione non disponibili'); }
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="modal-card"><p class="kicker">Kaizen Docs by XAgile</p><h2>Versione ' + esc(window.KD_VERSIONE || v.versione) + '</h2>' +
      '<div class="nov">' + (v.storico || []).map(function (x) {
        return '<h3>' + esc(x.versione) + ' · ' + esc(x.data) + '</h3><ul>' + x.novita.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
      }).join('') + '</div><div class="modal-actions"><button class="btn primary" id="nvOk">Chiudi</button></div></div>';
    document.body.appendChild(m);
    m.querySelector('#nvOk').onclick = function () { m.remove(); };
  }
  async function controllaVersione() {
    try {
      var v = await leggiVersione();
      if (v.versione && window.KD_VERSIONE && v.versione !== window.KD_VERSIONE && !document.getElementById('upBar')) {
        var b = document.createElement('div'); b.id = 'upBar'; b.className = 'up-bar';
        b.innerHTML = '<span>È disponibile Kaizen Docs <b>' + esc(v.versione) + '</b>.</span><button class="btn small primary">Aggiorna</button>';
        b.querySelector('button').onclick = function () { location.reload(); };
        document.body.appendChild(b);
      }
    } catch (e) {}
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.ver-link')) { e.preventDefault(); mostraNovita(); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) controllaVersione(); });
  setInterval(controllaVersione, 15 * 60 * 1000);
  setTimeout(controllaVersione, 3000);

  /* ---------------- Avvio ---------------- */
  protect();
  window.addEventListener('hashchange', function () { if (S.me) route(); });
  // ricontrollo periodico: se il collaboratore viene disattivato, la sessione si chiude
  setInterval(async function () { if (!S.me || API.demo) return; try { if (!(await API.me())) { cancellaCache(); await API.logout(); S.me = null; renderLogin('phone', null, 'Il tuo accesso non è più attivo.'); } } catch (e) {} }, 10 * 60 * 1000);
  boot();
})();