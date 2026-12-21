/* Converte l'HTML prodotto da mammoth (dal .docx del manuale) in sezioni navigabili.
   Usato sia nel browser (pagina di pubblicazione revisione) sia in Node (build demo). */
(function (root) {
  function clean(t) { return (t || '').replace(/\s+/g, ' ').trim(); }
  function slug(t) {
    return clean(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  }
  function stripTocNum(t) { return clean(t).replace(/\s*\d+$/, ''); }

  function splitManual(html, doc) {
    var box = doc.createElement('div');
    box.innerHTML = html;

    // 1. Indice originale: serve solo a recuperare i titoli delle Parti mancanti come titolo. Poi va eliminato.
    var tocTitles = {};
    Array.prototype.slice.call(box.querySelectorAll('p')).forEach(function (p) {
      var a = p.querySelector('a[href^="#"]');
      if (a && clean(p.textContent) === clean(a.textContent) && /\t\d+\s*$|\s\d+\s*$/.test(a.textContent)) {
        var t = stripTocNum(a.textContent);
        var m = t.match(/^Parte (\d+)/);
        if (m) tocTitles[m[1]] = t;
        p.remove();
      }
    });
    // ancore inutili
    Array.prototype.slice.call(box.querySelectorAll('a[id]')).forEach(function (a) { if (!a.textContent) a.remove(); });

    // 2. Normalizza i titoli
    Array.prototype.slice.call(box.querySelectorAll('h1,h2,h3,h4,h5,h6')).forEach(function (h) {
      var t = clean(h.textContent);
      if (!t) { h.remove(); return; }
      if (/^Chi:/.test(t) || (t.length > 90 && !/^\d/.test(t))) {
        var p = doc.createElement('p'); p.innerHTML = '<strong>' + h.innerHTML + '</strong>';
        h.replaceWith(p); return;
      }
    });
    // documenti senza stili Titolo: i capitoli "01 Titolo" diventano titoli di primo livello
    if (!box.querySelector('h1,h2')) {
      Array.prototype.slice.call(box.querySelectorAll('p')).forEach(function (p) {
        var t = clean(p.textContent);
        if (/^\d{2}\s+[A-ZÀ-Ü][^.]{3,80}$/.test(t)) { var h = doc.createElement('h1'); h.textContent = t; p.replaceWith(h); }
      });
    }
    // paragrafi in grassetto che sono in realtà titoli numerati (es. "9.5 ...")
    Array.prototype.slice.call(box.querySelectorAll('p')).forEach(function (p) {
      var t = clean(p.textContent);
      var s = p.querySelector('strong');
      if (s && clean(s.textContent) === t && /^\d+\.\d+ [A-ZÀ-Ü]/.test(t) && t.length < 90) {
        var h = doc.createElement('h2'); h.textContent = t; p.replaceWith(h);
      }
    });
    // tabelle: solo la prima riga è intestazione
    Array.prototype.slice.call(box.querySelectorAll('table')).forEach(function (tb) {
      var rows = tb.querySelectorAll('tr');
      for (var i = 1; i < rows.length; i++) {
        Array.prototype.slice.call(rows[i].querySelectorAll('th')).forEach(function (th) {
          var td = doc.createElement('td'); td.innerHTML = th.innerHTML; th.replaceWith(td);
        });
      }
      var wrap = doc.createElement('div'); wrap.className = 'tbl'; tb.parentNode.insertBefore(wrap, tb); wrap.appendChild(tb);
    });

    // 3. Taglio in Parti (h1) e paragrafi (h2)
    var meta = { revisione: null, data: null };
    var parts = [], sections = [];
    var curPart = { num: '0', title: 'Introduzione', id: 'introduzione' };
    parts.push(curPart);
    var cur = { part: curPart.id, num: '', title: 'Il manuale', id: 'il-manuale', nodes: [] };
    sections.push(cur);
    var usedIds = {};
    function uid(id) { var b = id, n = 2; while (usedIds[id]) id = b + '-' + (n++); usedIds[id] = 1; return id; }
    uid('il-manuale');

    Array.prototype.slice.call(box.childNodes).forEach(function (node) {
      var tag = node.nodeName;
      var t = clean(node.textContent);
      if (!meta.revisione) {
        var mr = t.match(/(?:Revisione|Versione) (\d+(?:\.\d+)?)\s*·\s*([^·]+)/i);
        if (mr) { meta.revisione = mr[1]; meta.data = clean(mr[2]); }
      }
      var numM = t.match(/^(\d+)\.(\d+)\s+(.*)$/);
      if (tag === 'H1') {
        var pm = t.match(/^Parte (\d+)\s*[–-]\s*(.*)$/);
        var cm = !pm && t.match(/^(\d{1,2})\s+(.+)$/);
        if (cm) {
          curPart = { num: cm[1], title: t, id: uid('cap-' + cm[1]) };
          parts.push(curPart);
          cur = { part: curPart.id, num: cm[1], title: clean(cm[2]), id: uid(cm[1]), nodes: [], intro: true, cap: true };
          sections.push(cur);
          return;
        }
        curPart = { num: pm ? pm[1] : 'A', title: t, id: uid(slug(pm ? 'parte-' + pm[1] : t)) };
        parts.push(curPart);
        cur = { part: curPart.id, num: '', title: pm ? clean(pm[2]) : t, id: uid(curPart.id + '-intro'), nodes: [], intro: true };
        sections.push(cur);
        return;
      }
      if (tag === 'H2') {
        if (numM && numM[1] !== curPart.num) {
          var pt = tocTitles[numM[1]] || ('Parte ' + numM[1]);
          curPart = { num: numM[1], title: pt, id: uid('parte-' + numM[1]) };
          parts.push(curPart);
        }
        cur = { part: curPart.id, num: numM ? numM[1] + '.' + numM[2] : '', title: numM ? clean(numM[3]) : t,
                id: uid(numM ? numM[1] + '-' + numM[2] : slug(t)), nodes: [] };
        sections.push(cur);
        return;
      }
      cur.nodes.push(node);
    });

    var out = sections.map(function (s) {
      var div = doc.createElement('div');
      s.nodes.forEach(function (n) { div.appendChild(n); });
      var sub = Array.prototype.slice.call(div.querySelectorAll('h3')).map(function (h, i) {
        var id = s.id + '--' + (i + 1); h.id = id; return { id: id, title: clean(h.textContent) };
      });
      var tdiv = div.cloneNode(true);
      Array.prototype.slice.call(tdiv.querySelectorAll('p,li,td,th,h3,h4,br')).forEach(function (el) { el.appendChild(doc.createTextNode(' ')); });
      return { id: s.id, part: s.part, num: s.num, title: s.title, intro: !!s.intro && !s.cap, sub: sub,
               html: div.innerHTML, text: clean(tdiv.textContent) };
    }).filter(function (s) { return s.text || !s.intro || s.num; });
    // sezione d'introduzione vuota di una Parte: la eliminiamo
    // la copertina (prime righe) resta nella sezione "Il manuale"
    return { meta: meta, parts: parts.filter(function (p) { return out.some(function (s) { return s.part === p.id; }); }), sections: out };
  }

  if (typeof module !== 'undefined') module.exports = splitManual;
  else root.splitManual = splitManual;
})(this);
