/* Pizarra de Pronósticos — «Mejores estadísticas».
   Tendencias de los últimos 10 partidos de cada equipo (todas las competiciones) y de hasta 10 cruces directos (H2H),
   combinadas con el modelo de la app. Ordena por fuerza estadística, no solo por probabilidad.
   Datos: stats.json (se descarga al abrir la pestaña). Un dato que falta no cuenta como cero: se excluye. */
(function () {
  'use strict';
  let STATS = null, loading = null, loadErr = '';
  UI.bs = { sport: '', lgs: new Set(), cats: new Set(), minHit: 0, minN: 0, minP: 0, max: 30, safe: false, n: 10, per: 1, pmin: 0, open: new Set(), msg: '', bad: false };

  /* categorías: sc = alcance de la etiqueta (p partido · t total · e equipo · j jugador) */
  const BS_CATS = {
    futbol: [
      { id: 'res', n: 'Ganador (resultado final)', f: ['res'], sc: 'p' }, { id: 'dc', n: 'Doble oportunidad', f: ['dc'], sc: 'p' },
      { id: 'g', n: 'Goles totales del partido', f: ['g'], sc: 't' }, { id: 'gt', n: 'Goles de un equipo', f: ['gh', 'ga'], sc: 'e' },
      { id: 'btts', n: 'Ambos marcan sí / no', f: ['btts'], sc: 'p' },
      { id: 'c', n: 'Córners totales del partido', f: ['c'], sc: 't' }, { id: 'ct', n: 'Córners de un equipo', f: ['ch', 'ca'], sc: 'e' },
      { id: 'k', n: 'Tarjetas totales del partido', f: ['k'], sc: 't' }, { id: 'kt', n: 'Tarjetas de un equipo', f: ['kh', 'ka'], sc: 'e' },
      { id: 's', n: 'Tiros a puerta totales del partido', f: ['s'], sc: 't' }, { id: 'st', n: 'Tiros a puerta de un equipo', f: ['sh', 'sa'], sc: 'e' },
      { id: 'f', n: 'Faltas totales del partido', f: ['f'], sc: 't' }, { id: 'ft', n: 'Faltas de un equipo', f: ['fh', 'fa'], sc: 'e' }],
    baloncesto: [
      { id: 'ml', n: 'Ganador', f: ['ml'], sc: 'p' }, { id: 't', n: 'Puntos totales del partido', f: ['t'], sc: 't' },
      { id: 'tt', n: 'Puntos de un equipo', f: ['th', 'ta'], sc: 'e' },
      { id: 'pp', n: 'Puntos de un jugador', f: ['pp'], sc: 'j' }, { id: 'pa', n: 'Asistencias de un jugador', f: ['pa'], sc: 'j' },
      { id: 'pr', n: 'Rebotes de un jugador', f: ['pr'], sc: 'j' }, { id: 'p3', n: 'Triples de un jugador', f: ['p3'], sc: 'j' }]
  };
  const SPORT_SRC = { futbol: ['futbol'], baloncesto: ['nba', 'ncaab'] };
  /* posición de cada dato en el historial: [fecha, liga, local, visitante, nombre local, nombre visitante, goles/puntos, córners, tarjetas, tiros, faltas] */
  const IX = { g: 6, c: 7, k: 8, s: 9, f: 10 };
  const stOf = fa => fa === 't' || fa === 'th' || fa === 'ta' ? 'g' : fa[0];
  const PLX = { pp: 5, pa: 6, pr: 7, p3: 8 };       // jugador: [partido, fecha, equipo, rival, min, puntos, asistencias, rebotes, triples]
  const UNITS = { g: 'goles', c: 'córners', k: 'tarjetas', s: 'tiros a puerta', f: 'faltas', t: 'puntos' };
  const W_MODEL = .4, W_H2H = .3, W_FORM = .3, K_H2H = 6, K_FORM = 10;   // pesos y fuerza de la base (editables)
  const kindOf = fa => isPl(fa) ? 'j' : ['res', 'dc', 'btts', 'ml'].includes(fa) ? 'p' : fa.length === 1 ? 't' : 'e';
  const median = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2 };
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const sdOf = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) };
  const fmt1 = x => x == null ? '—' : fmt(x, Math.abs(x) >= 100 ? 0 : 1);
  const dshort = d => { const [y, m, dd] = d.split('-'); return `${+dd}/${+m}/${y.slice(2)}` };

  function loadStats() {
    if (STATS || loading) return loading;
    loading = fetch('stats.json?v=' + encodeURIComponent((DATA && DATA.generated) || Date.now()), { cache: 'no-store' })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json() })
      .then(j => { STATS = j; settleLog(); if (tab === 'stats') renderStats() })
      .catch(e => { loadErr = 'No se pudo cargar el historial (' + e.message + '). Revisa la conexión.'; loading = null; if (tab === 'stats') renderStats() });
    return loading;
  }

  /* ---------- evidencia de una selección ---------- */
  function outcome(m, T) { const g = m[IX.g]; if (!g) return null; const own = T === m[2] ? g[0] : g[1], opp = T === m[2] ? g[1] : g[0]; return own > opp ? 'W' : own < opp ? 'L' : 'D' }
  const tot = (m, st) => m[IX[st]] ? m[IX[st]][0] + m[IX[st]][1] : null;
  const own = (m, st, T) => m[IX[st]] ? (T === m[2] ? m[IX[st]][0] : m[IX[st]][1]) : null;
  const allowed = (m, st, T) => m[IX[st]] ? (T === m[2] ? m[IX[st]][1] : m[IX[st]][0]) : null;
  function histP(hc, side, L) { if (!hc) return null; const [lo, c] = hc; let n = 0, o = 0; c.forEach((x, i) => { n += x; if (lo + i > L) o += x }); return n ? (side === 'O' ? o / n : (n - o) / n) : null }

  /* devuelve las muestras y la base para [familia, lado, línea] en el partido f */
  function samples(S, f, x) {
    const [fa, side, L] = x, X = S.fx[f.id]; if (!X) return null;
    const A = X.h, B = X.a, M = id => S.m[id], kind = kindOf(fa);
    const b = S.base[f.lid] || null, out = { kind, groups: [], h2: [], base: null, unit: '' };
    const line = v => v == null ? null : (side === 'O' || side[0] === 'O') ? v > L : v < L;
    const teamRows = (ids, T) => ids.map(M).filter(Boolean).map(m => ({ m, T }));
    if (kind === 't' || kind === 'e') {
      const st = stOf(fa); out.unit = UNITS[fa === 't' || fa === 'th' || fa === 'ta' ? 't' : st];
      if (kind === 't') {
        out.groups = [{ name: f.h, role: 'total de sus partidos', rows: teamRows(X.f[0], A).map(r => ({ ...r, v: tot(r.m, st) })) },
                      { name: f.a, role: 'total de sus partidos', rows: teamRows(X.f[1], B).map(r => ({ ...r, v: tot(r.m, st) })) }];
        out.h2 = X.h2.map(M).filter(Boolean).map(m => ({ m, T: A, v: tot(m, st) }));
        out.base = b && b[st] ? histP(b[st][0], side, L) : null;
      } else {
        const home = fa[1] === 'h', Xt = home ? A : B, Yt = home ? B : A, Xn = home ? f.h : f.a, Yn = home ? f.a : f.h;
        out.team = Xn;
        out.groups = [{ name: Xn, role: 'lo que hace en sus partidos', rows: teamRows(X.f[home ? 0 : 1], Xt).map(r => ({ ...r, v: own(r.m, st, Xt) })) },
                      { name: Yn, role: 'lo que permite al rival', rows: teamRows(X.f[home ? 1 : 0], Yt).map(r => ({ ...r, v: allowed(r.m, st, Yt) })) }];
        out.h2 = X.h2.map(M).filter(Boolean).map(m => ({ m, T: Xt, v: own(m, st, Xt) }));
        out.base = b && b[st] ? histP(b[st][home ? 1 : 2], side, L) : null;
      }
      for (const g of out.groups) g.rows.forEach(r => r.hit = line(r.v));
      out.h2.forEach(r => r.hit = line(r.v));
      out.line = true;
    } else if (kind === 'p') {
      const res = b && b.res, n = res ? res[0] + res[1] + res[2] : 0;
      let hA, hB, base = null;   // aciertos desde el punto de vista de cada equipo
      if (fa === 'res' || fa === 'ml') {
        if (side === 'H') { hA = o => o === 'W'; hB = o => o === 'L'; base = n ? (fa === 'ml' ? res[0] / (res[0] + res[2]) : res[0] / n) : null }
        else if (side === 'A') { hA = o => o === 'L'; hB = o => o === 'W'; base = n ? (fa === 'ml' ? res[2] / (res[0] + res[2]) : res[2] / n) : null }
        else { hA = hB = o => o === 'D'; base = n ? res[1] / n : null }
      } else if (fa === 'dc') {
        if (side === '1X') { hA = o => o !== 'L'; hB = o => o !== 'W'; base = n ? (res[0] + res[1]) / n : null }
        else if (side === 'X2') { hA = o => o !== 'W'; hB = o => o !== 'L'; base = n ? (res[1] + res[2]) / n : null }
        else { hA = hB = o => o !== 'D'; base = n ? (res[0] + res[2]) / n : null }
      } else if (fa === 'btts') {
        const bt = m => { const g = m[IX.g]; return g ? ((g[0] > 0 && g[1] > 0) === (side === 'Y')) : null };
        out.groups = [{ name: f.h, role: 'sus partidos', rows: teamRows(X.f[0], A).map(r => ({ ...r, hit: bt(r.m), v: tot(r.m, 'g') })) },
                      { name: f.a, role: 'sus partidos', rows: teamRows(X.f[1], B).map(r => ({ ...r, hit: bt(r.m), v: tot(r.m, 'g') })) }];
        out.h2 = X.h2.map(M).filter(Boolean).map(m => ({ m, T: A, hit: bt(m), v: tot(m, 'g') }));
        out.base = b && b.btts != null && n ? (side === 'Y' ? b.btts / n : 1 - b.btts / n) : null;
        return out;
      }
      out.groups = [{ name: f.h, role: 'sus resultados', rows: teamRows(X.f[0], A).map(r => { const o = outcome(r.m, A); return { ...r, o, hit: o == null ? null : hA(o) } }) },
                    { name: f.a, role: 'sus resultados', rows: teamRows(X.f[1], B).map(r => { const o = outcome(r.m, B); return { ...r, o, hit: o == null ? null : hB(o) } }) }];
      out.h2 = X.h2.map(M).filter(Boolean).map(m => { const o = outcome(m, A); return { m, T: A, o, hit: o == null ? null : hA(o) } });
      out.base = base;
    } else {   // jugador
      const name = plName(side), rows = (S.pl[name] || []).slice().sort((p, q) => q[1].localeCompare(p[1])), ix = PLX[fa];
      if (!rows.length) return null;
      const team = rows[0][2], opp = team === A ? B : team === B ? A : null;
      out.unit = PL_UNIT[fa]; out.player = name; out.oppId = opp; out.team = team === A ? f.h : f.a; out.opp = team === A ? f.a : f.h;
      const mk = r => ({ p: r, v: r[ix], hit: line(r[ix]) });
      out.groups = [{ name, role: 'últimos partidos que jugó', rows: rows.slice(0, 10).map(mk) }];
      out.h2 = opp ? rows.filter(r => r[3] === opp).slice(0, 10).map(mk) : [];
      out.line = true;
    }
    return out;
  }

  /* probabilidad ajustada y fuerza estadística */
  function assess(S, f, x) {
    const ev = samples(S, f, x); if (!ev) return null;
    const [fa, side, L, pm] = x;
    const pb = ev.base != null ? ev.base : pm;
    const fr = ev.groups.flatMap(g => g.rows).filter(r => r.hit != null), h2 = ev.h2.filter(r => r.hit != null);
    const nF = fr.length, hF = fr.filter(r => r.hit).length, nH = h2.length, hH = h2.filter(r => r.hit).length;
    const pF = nF ? (hF + K_FORM * pb) / (nF + K_FORM) : null, pH = nH ? (hH + K_H2H * pb) / (nH + K_H2H) : null;
    let w = W_MODEL, s = W_MODEL * pm;
    if (pH != null) { w += W_H2H; s += W_H2H * pH } if (pF != null) { w += W_FORM; s += W_FORM * pF }
    const p = Math.min(.99, s / w);
    // líneas: el promedio de las muestras tiene que estar cerca de la línea (nada de colas «seguras» lejanas)
    const vals = [...ev.groups.flatMap(g => g.rows), ...ev.h2].map(r => r.v).filter(v => typeof v === 'number');
    let mu = null, sd = null, supp = 0;
    if (ev.line) {
      if (vals.length < 3) return null;
      mu = mean(vals); sd = sdOf(vals) || 1;
      const tol = Math.max(1, .8 * Math.sqrt(Math.max(mu, 0)));   // córners ≈10 → 7,5–12,5 · faltas ≈24 → 20,5–27,5 · goles ≈2,7 → 1,5–3,5
      if (Math.abs(L - mu) > tol) return null;
      const dir = side[0] === 'O' ? 1 : -1;
      supp = Math.max(-1, Math.min(1, dir * (mu - L) / sd));
    } else supp = Math.max(-1, Math.min(1, ((hF + hH) / Math.max(1, nF + nH) - .5) * 2));
    const comps = [pm, pH, pF].filter(v => v != null), agree = 1 - Math.min(1, (Math.max(...comps) - Math.min(...comps)) / .25);
    const sample = Math.min(1, nF / 20) * .6 + Math.min(1, nH / 10) * .4;
    const rec5 = ev.groups.flatMap(g => g.rows.slice(0, 5)).filter(r => r.hit != null), rate = nF ? hF / nF : 0;
    const rec = rec5.length ? Math.max(-1, Math.min(1, (rec5.filter(r => r.hit).length / rec5.length - rate) * 3)) : 0;
    const gr = ev.groups.map(g => { const r = g.rows.filter(z => z.hit != null); return r.length ? r.filter(z => z.hit).length / r.length : null }).filter(v => v != null);
    const both = ev.kind === 'j' ? .5 : gr.length === 2 && gr.every(v => v >= .6) ? 1 : 0;
    const triv = Math.max(0, p - .92) * 3;
    const score = p + .08 * agree + .06 * sample + .05 * supp + .03 * rec + .04 * both - triv;
    return { ev, p, pm, pH, pF, pb, base: ev.base, nF, hF, nH, hH, mu, sd, score, raw: (nF + nH) ? (hF + hH) / (nF + nH) : 0 };
  }

  /* ---------- candidatos con los filtros actuales ---------- */
  function filterOk() { const b = UI.bs; return !!(b.sport && b.lgs.size && b.cats.size) }
  function allItems() {
    const b = UI.bs; if (!STATS || !filterOk()) return null;
    const now = Date.now(), fams = new Set(), out = [];
    for (const c of BS_CATS[b.sport]) if (b.cats.has(c.id)) c.f.forEach(fa => fams.add(fa));
    for (const f of allFx()) {
      if (!SPORT_SRC[b.sport].includes(f.src) || !b.lgs.has(f.src + '|' + f.lg) || Date.parse(f.t) <= now || !dayOk(f.t)) continue;
      const S = STATS.sports[f.src]; if (!S || !S.fx[f.id]) continue;
      const dudosos = new Set((f.pl || []).filter(x => x[6]).map(x => x[1]));
      for (const x of f.m) {
        const fa = x[0]; if (!fams.has(fa)) continue;
        if (isPl(fa) && dudosos.has(plName(x[1]))) continue;
        if (isExcl(keyOf(f), fa, x[1], x[2])) continue;
        const a = assess(S, f, x); if (!a) continue;
        const minN = Math.max(isPl(fa) ? 5 : 6, b.minN);
        if (a.nF < minN || a.raw < b.minHit || a.p < b.minP) continue;
        if (!b.safe && (a.p > .97 || 1 / a.p < 1.03)) continue;   // líneas muy seguras: solo si se piden
        out.push({ f, x, a, S, key: keyOf(f) + '|' + fa + '|' + x[1] });
      }
    }
    return out.sort((p, q) => q.a.score - p.a.score);
  }
  /* para el combo y para «Quitar y reemplazar» */
  window.bsCandidates = function () {
    const it = allItems(); if (!it) return null;
    return it.map(i => ({ f: i.f, x: i.x, extra: { gen: 'stats', adj: Math.round(i.a.p * 1000) / 1000 } }));
  };

  /* ---------- registro: foto de cada sugerencia antes del partido y su resultado después ---------- */
  const LOGK = 'pizarra-bs-log';
  const readLog = () => { try { return JSON.parse(localStorage.getItem(LOGK) || '{}') || {} } catch (_) { return {} } };
  const writeLog = l => { try { localStorage.setItem(LOGK, JSON.stringify(l)) } catch (_) { } };
  function snapshot(items) {
    const L = readLog(), now = Date.now(); let ch = false;
    for (const it of items) {
      const id = legKey(keyOf(it.f), it.x[0], it.x[1], it.x[2]);
      if (L[id] || Date.parse(it.f.t) <= now) continue;
      L[id] = { src: it.f.src, id: it.f.id, fa: it.x[0], s: it.x[1], L: it.x[2], p: Math.round(it.a.p * 1000) / 1000, t: it.f.t, d: now }; ch = true;
    }
    for (const [k, v] of Object.entries(L)) if (Date.parse(v.t) < now - 45 * 864e5) { delete L[k]; ch = true }
    if (ch) writeLog(L);
  }
  function settleLog() {
    if (!STATS) return; const L = readLog(), now = Date.now(); let ch = false;
    for (const v of Object.values(L)) {
      if (v.r != null || Date.parse(v.t) > now - 3 * 3600e3) continue;
      const S = STATS.sports[v.src]; if (!S) continue;
      let r;
      if (isPl(v.fa)) { const g = (S.recp || {})[v.id]; if (!g) continue; const st = g[plName(v.s)]; const val = st ? st[{ pp: 0, pa: 1, pr: 2, p3: 3 }[v.fa]] : null; r = val == null ? null : (v.s[0] === 'O' ? val > v.L : val < v.L) }
      else { const rc = (S.rec || {})[v.id]; if (!rc) continue; const xx = { g: rc[0], c: rc[1], k: rc[2], s: rc[3], f: rc[4] }; try { r = settleJS(v.fa, v.s, v.L, xx) } catch (_) { r = null } }
      v.r = r == null ? 'void' : r ? 1 : 0; ch = true;
    }
    if (ch) writeLog(L);
  }
  function accHTML() {
    const L = Object.values(readLog()), done = L.filter(v => v.r === 0 || v.r === 1), pend = L.filter(v => v.r == null).length;
    const bands = [[.6, .7], [.7, .8], [.8, .9], [.9, 1.01]], by = new Map();
    for (const v of done) { const g = GROUP[v.fa] || v.fa; if (!by.has(g)) by.set(g, bands.map(() => [0, 0])); const bi = bands.findIndex(([lo, hi]) => v.p >= lo && v.p < hi); if (bi >= 0) { by.get(g)[bi][0]++; by.get(g)[bi][1] += v.r } }
    const cell = ([n, h]) => n ? `${h}/${n} <small>(${Math.round(h / n * 100)}%)</small>` : '—';
    return `<details class="bsacc"><summary>Acierto real de «Mejores estadísticas» (${done.length} resueltas${pend ? `, ${pend} pendientes` : ''})</summary>
      <p class="hint">La app guarda en este dispositivo una foto de cada sugerencia mostrada antes del partido y, cuando termina, marca si acertó.</p>
      ${done.length ? `<div class="tscroll"><table class="mkt"><thead><tr><th>Mercado</th>${bands.map(([lo, hi]) => `<th class="n">${Math.round(lo * 100)}–${Math.min(100, Math.round(hi * 100))}%</th>`).join('')}</tr></thead><tbody>
        ${[...by].map(([g, c]) => `<tr><td>${esc(g)}</td>${c.map(x => `<td class="n">${cell(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="hint">Todavía no hay sugerencias resueltas: vuelve después de los partidos.</p>'}</details>`;
  }

  /* ---------- pintar ---------- */
  const scopeTxt = (f, x, a) => { const k = kindOf(x[0]); return k === 't' ? 'Total del partido' : k === 'e' ? 'Equipo: ' + a.ev.team : k === 'j' ? `Jugador: ${plName(x[1])} (${a.ev.team})` : 'Resultado del partido' };
  function evLine(g, a) {
    const r = g.rows.filter(z => z.hit != null), h = r.filter(z => z.hit).length, v = r.map(z => z.v).filter(z => typeof z === 'number');
    const mins = a.ev.kind === 'j' ? mean(r.map(z => z.p[4]).filter(Boolean)) : null;
    return `<b>${esc(g.name)}</b> (${esc(g.role)}): <b>${h}/${r.length}</b>${v.length && a.ev.kind !== 'p' ? ` · promedio ${fmt1(mean(v))}` : ''}${mins ? ` · ${Math.round(mins)} min` : ''}${g.rows.length > r.length ? ` <small>(${g.rows.length - r.length} sin dato)</small>` : ''}`;
  }
  function h2Line(a, lbl) {
    const r = a.ev.h2.filter(z => z.hit != null);
    if (!r.length) return a.ev.kind === 'j' ? `Contra ${esc(a.ev.opp || 'este rival')}: sin partidos jugados en el historial.` : 'H2H: no se han enfrentado en el historial disponible (4 años en fútbol, 3 en baloncesto).';
    const v = r.map(z => z.v).filter(z => typeof z === 'number'), ds = a.ev.kind === 'j' ? r.map(z => z.p[1]) : r.map(z => z.m[0]);
    return `${a.ev.kind === 'j' ? `Contra ${esc(a.ev.opp)} (solo partidos que jugó)` : 'H2H'}: <b>${r.filter(z => z.hit).length}/${r.length}</b> con «${esc(lbl)}»${v.length && a.ev.kind !== 'p' ? ` · promedio ${fmt1(mean(v))}` : ''} <small>(${dshort(ds[ds.length - 1])} – ${dshort(ds[0])}${r.length < 10 ? ` · solo ${r.length} ${r.length === 1 ? 'cruce' : 'cruces'}: pesa menos` : ''})</small>`;
  }
  const lgName = (S, lid) => (S.lg && S.lg[lid]) || '';
  const score = m => m[IX.g] ? `${m[IX.g][0]}-${m[IX.g][1]}` : '—';
  const mark = h => h == null ? '<span class="nd">sin dato</span>' : h ? '<span class="ok">✓</span>' : '<span class="no">✗</span>';
  function h2Detail(it) {
    const { a, S, f } = it, ev = a.ev;
    if (ev.kind === 'j') return `<table class="mkt"><thead><tr><th>Fecha</th><th>Rival</th><th class="n">Min</th><th class="n">${esc(ev.unit)}</th><th></th></tr></thead><tbody>${ev.h2.map(r => `<tr><td>${dshort(r.p[1])}</td><td>${esc(ev.opp)}</td><td class="n">${r.p[4]}</td><td class="n">${r.v ?? '—'}</td><td>${mark(r.hit)}</td></tr>`).join('') || '<tr><td colspan="5">Sin partidos contra este rival.</td></tr>'}</tbody></table>`;
    const ms = ev.h2.map(r => r.m), A = S.fx[f.id].h;
    let sum = '';
    if (ms.length) {
      const wdl = T => { const o = ms.map(m => outcome(m, T)); return `${o.filter(x => x === 'W').length}G ${o.filter(x => x === 'D').length}E ${o.filter(x => x === 'L').length}P` };
      const stats = (f.src === 'futbol' ? ['g', 'c', 'k', 's', 'f'] : ['g']).map(st => {
        const t = ms.map(m => tot(m, st)).filter(v => v != null); if (!t.length) return '';
        const ha = ms.map(m => own(m, st, A)).filter(v => v != null), aw = ms.map(m => allowed(m, st, A)).filter(v => v != null);
        const nm = f.src === 'futbol' ? UNITS[st] : 'puntos';
        return `<li><b>${nm[0].toUpperCase() + nm.slice(1)}</b>: total prom ${fmt1(mean(t))} (mediana ${fmt1(median(t))}) · ${esc(f.h)} ${fmt1(mean(ha))} (med ${fmt1(median(ha))}) · ${esc(f.a)} ${fmt1(mean(aw))} (med ${fmt1(median(aw))})${t.length < ms.length ? ` <small>· ${t.length} de ${ms.length} con dato</small>` : ''}</li>`;
      }).join('');
      sum = `<ul class="bssum"><li><b>${esc(f.h)}</b>: ${wdl(A)} · <b>${esc(f.a)}</b>: ${wdl(S.fx[f.id].a)}</li>${stats}<li>Cruce más reciente: ${dshort(ms[0][0])} · más antiguo: ${dshort(ms[ms.length - 1][0])}</li></ul>`;
    }
    return sum + `<div class="tscroll"><table class="mkt"><thead><tr><th>Fecha</th><th>Competición</th><th>Local</th><th>Visitante</th><th class="n">Marcador</th><th class="n">Dato</th><th></th></tr></thead><tbody>
      ${ev.h2.map(r => `<tr><td>${dshort(r.m[0])}</td><td>${esc(lgName(S, r.m[1]))}</td><td>${esc(r.m[4])}</td><td>${esc(r.m[5])}</td><td class="n">${score(r.m)}</td><td class="n">${ev.kind === 'p' ? (r.o ? { W: 'gana ' + esc(f.h), L: 'gana ' + esc(f.a), D: 'empate' }[r.o] : '—') : (r.v ?? '—')}</td><td>${mark(r.hit)}</td></tr>`).join('') || '<tr><td colspan="7">No se han enfrentado en el historial disponible.</td></tr>'}</tbody></table></div>`;
  }
  function formDetail(it) {
    const { a, S } = it, ev = a.ev;
    return ev.groups.map(g => `<h5>${esc(g.name)} · ${esc(g.role)}</h5><div class="tscroll"><table class="mkt"><thead><tr><th>Fecha</th>${ev.kind === 'j' ? '<th>Rival</th><th class="n">Min</th>' : '<th>Competición</th><th>Partido</th><th class="n">Marcador</th>'}<th class="n">Dato</th><th></th></tr></thead><tbody>
      ${g.rows.map(r => ev.kind === 'j' ? `<tr><td>${dshort(r.p[1])}</td><td>${esc(teamName(S, r.p[3]))}</td><td class="n">${r.p[4]}</td><td class="n">${r.v ?? '—'}</td><td>${mark(r.hit)}</td></tr>`
        : `<tr><td>${dshort(r.m[0])}</td><td>${esc(lgName(S, r.m[1]))}</td><td>${esc(r.m[4])} – ${esc(r.m[5])}</td><td class="n">${score(r.m)}</td><td class="n">${ev.kind === 'p' && r.o ? { W: 'ganó', L: 'perdió', D: 'empate' }[r.o] : (r.v ?? '—')}</td><td>${mark(r.hit)}</td></tr>`).join('')}</tbody></table></div>`).join('');
  }
  function teamName(S, id) { if (!S._names) { S._names = {}; for (const m of Object.values(S.m)) { S._names[m[2]] = m[4]; S._names[m[3]] = m[5] } } return S._names[id] || '—' }

  function card(it, idx, rest) {
    const { f, x, a } = it, lbl = label(f, x[0], x[1], x[2]), inS = SLIP.some(l => l.id === legKey(keyOf(f), x[0], x[1], x[2]));
    const o = UI.bs.open, kh = 'h|' + it.key, kf = 'f|' + it.key, kr = 'r|' + it.key;
    return `<article class="bscard" style="--c:${gc(GROUP[x[0]])}">
      <div class="bsm"><span>${esc(SPORT_LABEL(f))} · ${esc(dayName(dayKey(f.t)).split(' · ')[0])} · ${esc(timeStr(f.t))}</span><b>${esc(f.h)} – ${esc(f.a)}</b></div>
      <div class="bssel"><span class="scope">${esc(scopeTxt(f, x, a))}</span><b>${esc(lbl)}</b></div>
      <ul class="bsev"><li>${h2Line(a, lbl)}</li>${a.ev.groups.map(g => `<li>${evLine(g, a)}</li>`).join('')}</ul>
      <div class="bsp"><span>Modelo ${pct1(a.pm)}</span><span>H2H ${a.pH != null ? pct1(a.pH) : '—'}</span><span>Forma ${a.pF != null ? pct1(a.pF) : '—'}</span>
        <b>→ Ajustada ${pct1(a.p)} · cuota justa ${cuo(a.p)}</b><span class="fz" title="Combina probabilidad, acuerdo entre H2H, forma y modelo, tamaño de muestra, distancia del promedio a la línea, rachas recientes y si lo apoyan los dos equipos">Fuerza ${Math.round(a.score * 100)}</span></div>
      <div class="bsbtn"><button type="button" data-bso="${esc(kh)}" aria-expanded="${o.has(kh)}">Ver H2H</button><button type="button" data-bso="${esc(kf)}" aria-expanded="${o.has(kf)}">Ver forma reciente</button>
        <button type="button" class="${inS ? 'on' : ''}" data-bsadd="${idx}">${inS ? '✓ En Mi combo' : '+ Agregar a Mi combo'}</button></div>
      ${o.has(kh) ? `<div class="bsdet">${h2Detail(it)}</div>` : ''}${o.has(kf) ? `<div class="bsdet">${formDetail(it)}</div>` : ''}
      ${rest.length ? `<details class="bsmore"${o.has(kr) ? ' open' : ''} data-bsr="${esc(kr)}"><summary>+ ${rest.length} ${rest.length === 1 ? 'línea más' : 'líneas más'} de este mercado</summary>${rest.map(r => `<div class="bsrow"><span>${esc(label(r.f, r.x[0], r.x[1], r.x[2]))}</span><span>H2H ${r.a.hH}/${r.a.nH} · forma ${r.a.hF}/${r.a.nF} · <b>${pct1(r.a.p)}</b> · ${cuo(r.a.p)}</span><button type="button" class="lnk" data-bsadd="${UI._bsAll.indexOf(r)}">${SLIP.some(l => l.id === legKey(keyOf(r.f), r.x[0], r.x[1], r.x[2])) ? '✓' : '+'}</button></div>`).join('')}</details>` : ''}
    </article>`;
  }

  window.renderStats = function () {
    const el = $('statsec'); if (!el) return;
    if (!STATS) { el.innerHTML = `<div class="bshead"><h2>Mejores estadísticas</h2><p>${esc(loadErr || 'Cargando el historial de partidos…')}</p></div>`; if (!loadErr) loadStats(); return }
    const b = UI.bs, sp = b.sport, lgs = sp ? sportLeagues(sp) : [];
    const opts = (id, cur, list) => `<select id="${id}">${list.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    let items = null, groups = [];
    if (filterOk()) {
      items = allItems(); UI._bsAll = items;
      const seen = new Map();   // mejor línea por partido, mercado y lado; las demás al desplegar
      for (const it of items) { const g = seen.get(it.key); if (g) g.rest.push(it); else { const n = { it, rest: [] }; seen.set(it.key, n); groups.push(n) } }
      groups = groups.slice(0, b.max);
      snapshot(groups.map(g => g.it));
    }
    el.innerHTML = `<div class="bshead"><h2>Mejores estadísticas</h2>
        <p>Busca tendencias fuertes con los <b>últimos 10 partidos de cada equipo en todas las competiciones</b> y los <b>últimos 10 cruces directos (H2H)</b>, y las cruza con el modelo de la app. Ordena por <b>fuerza estadística</b>, no solo por probabilidad. Ajustada = 40% modelo + 30% H2H + 30% forma, con las rachas moderadas hacia lo normal (un 10/10 nunca es 100%).</p></div>
      <div class="bsfil">
        <fieldset class="cbtypes"><legend>Deporte</legend><div class="cbsports">${[['futbol', 'Fútbol'], ['baloncesto', 'Baloncesto']].map(([v, t]) => `<label class="cbt"><input type="radio" name="bssp" data-bssp="${v}"${sp === v ? ' checked' : ''}> ${t}</label>`).join('')}</div></fieldset>
        ${dayPickerHTML()}
        ${sp ? `<fieldset class="cbtypes"><legend>Ligas (${lgs.filter(c => b.lgs.has(c.k)).length} de ${lgs.length}) · <button type="button" class="lnk" data-bslall>Todas</button> · <button type="button" class="lnk" data-bslnone>Ninguna</button></legend><div class="cblgs">${lgs.map(c => `<label class="cbt"><input type="checkbox" data-bslg="${esc(c.k)}"${b.lgs.has(c.k) ? ' checked' : ''}> ${esc(c.name)} <small>${c.n}</small></label>`).join('') || '<p class="hint">No hay partidos próximos en los días elegidos.</p>'}</div></fieldset>
        <fieldset class="cbtypes"><legend>Categorías de mercado</legend>${BS_CATS[sp].map(c => `<label class="cbt"><input type="checkbox" data-bscat="${c.id}"${b.cats.has(c.id) ? ' checked' : ''}> ${esc(c.n)}</label>`).join('')}
          ${sp === 'futbol' ? '<p class="hint">Goles por jugador: ESPN no da las apariciones ni los minutos de cada jugador de fútbol, así que no se puede analizar sin inventar datos.</p>' : '<p class="hint">Jugadores: solo NBA (la NCAA no trae estadísticas por jugador).</p>'}</fieldset>` : ''}
        <div class="cbrow">
          <label class="f" for="bsminhit">Acierto histórico mínimo${opts('bsminhit', b.minHit, [[0, 'Sin mínimo'], [.6, '60 %'], [.7, '70 %'], [.8, '80 %'], [.9, '90 %']])}</label>
          <label class="f" for="bsminn">Muestra mínima (partidos)${opts('bsminn', b.minN, [[0, 'Sin mínimo'], [8, '8'], [10, '10'], [15, '15'], [20, '20']])}</label>
          <label class="f" for="bsminp">Probabilidad ajustada mínima${opts('bsminp', b.minP, [[0, 'Sin mínimo'], [.6, '60 %'], [.7, '70 %'], [.75, '75 %'], [.8, '80 %'], [.85, '85 %'], [.9, '90 %']])}</label>
          <label class="f" for="bsmax">Máximo de resultados${opts('bsmax', b.max, [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [100, '100']])}</label></div>
        <label class="cbt"><input type="checkbox" id="bssafe"${b.safe ? ' checked' : ''}> Incluir líneas muy seguras (más de 97 % o cuota justa menor de 1.03)</label>
      </div>
      ${filterOk() ? `<details class="builder bsbuild"${b.bopen ? ' open' : ''} id="bsbuilder"><summary>★ Armar combo con mejores estadísticas</summary><div class="bgrid">
          <div class="cbrow"><label class="f" for="bsn">Cuántas líneas<input type="number" id="bsn" min="2" max="50" value="${b.n}" inputmode="numeric"></label>
          <label class="f" for="bsper">Máximo por partido${opts('bsper', b.per, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(v => [v, v === 1 ? '1 (partidos distintos)' : 'Hasta ' + v]))}</label>
          <label class="f" for="bspmin">Probabilidad ajustada mínima por línea${opts('bspmin', b.pmin, [[0, 'Sin mínimo'], [.6, '60 %'], [.7, '70 %'], [.75, '75 %'], [.8, '80 %'], [.85, '85 %'], [.9, '90 %']])}</label></div>
          <button type="button" class="btn2 big" data-bsbuild>Armar combo de ${b.n} líneas</button>
          <p class="hint ${b.bad ? 'bad' : ''}" id="bsmsg">${esc(b.msg || 'Elige las tendencias más fuertes que cumplan los filtros, respetando la coherencia del mismo partido, la casa elegida en Mi combo y las líneas excluidas. Reemplaza el combo actual.')}</p></div></details>` : ''}
      <div class="bsres">${!sp ? '<p class="hint">Elige un deporte para empezar.</p>' : !b.lgs.size ? '<p class="hint">Marca al menos una liga.</p>' : !b.cats.size ? '<p class="hint">Marca al menos una categoría de mercado.</p>'
        : groups.length ? `<p class="hint">${groups.length} ${groups.length === 1 ? 'tendencia' : 'tendencias'} (de ${items.length} líneas que cumplen los filtros). Las cuotas son justas según este cálculo, sin el margen de la casa.</p>` + groups.map(g => card(g.it, items.indexOf(g.it), g.rest)).join('')
        : '<p class="hint">Ninguna línea cumple los filtros con evidencia suficiente. Prueba a bajar los mínimos, marcar más ligas o categorías, o más días.</p>'}</div>
      ${accHTML()}`;
  };

  function bsBuild() {
    const b = UI.bs, list = window.bsCandidates();
    const say = (m, bad) => { b.msg = m; b.bad = !!bad; const e = $('bsmsg'); if (e) { e.textContent = m; e.classList.toggle('bad', !!bad) } };
    if (!list) { say('Elige deporte, ligas y categorías.', true); return }
    const N = Math.max(2, Math.min(50, b.n | 0)), PER = Math.max(1, Math.min(10, b.per | 0));
    const pool = list.filter(c => c.extra.adj >= b.pmin), legs = [];
    const fam = c => isPl(c.x[0]) ? 'j|' + plName(c.x[1]) : ['res', 'dc', 'ml'].includes(c.x[0]) ? 'res' : c.x[0] === 'btts' ? 'g' : stOf(c.x[0]);
    for (const pass of [0, 1]) {   // 1.ª pasada: sin repetir la misma estadística en un partido (p. ej. córners totales + córners de un equipo)
      for (const c of pool) {
        if (legs.length >= N) break;
        if (!canAdd(c, legs, PER)) continue;
        if (pass === 0 && legs.some(l => l.k === keyOf(c.f) && fam({ x: [l.fa, l.s] }) === fam(c))) continue;
        legs.push(legFromCand(c));
      }
    }
    if (!legs.length) { say('No hay líneas que cumplan esos filtros.', true); return }
    SLIP = legs; UI.repMsg = ''; UI.slipSort = 'group';
    const P = legs.reduce((a, l) => a * l.adj, 1), nm = new Set(legs.map(l => l.k)).size;
    say((legs.length < N ? `Pediste ${N} líneas; con estos filtros solo hay ${legs.length}. ` : `Combo de ${legs.length} líneas armado. `) + `${nm} partido${nm === 1 ? '' : 's'}. Probabilidad combinada (ajustada): ${pctP(P)} · cuota justa ${fairF(P)}.`, legs.length < N);
    saveSlip(); UI.slipOpen = true; paintSlip(); renderStats();
  }

  /* ---------- eventos ---------- */
  document.addEventListener('change', e => {
    if (tab !== 'stats') return; const t = e.target, b = UI.bs;
    if (t.dataset.bssp) { if (b.sport !== t.dataset.bssp) { b.sport = t.dataset.bssp; b.lgs = new Set(); b.cats = new Set() } }
    else if (t.dataset.bslg) t.checked ? b.lgs.add(t.dataset.bslg) : b.lgs.delete(t.dataset.bslg);
    else if (t.dataset.bscat) t.checked ? b.cats.add(t.dataset.bscat) : b.cats.delete(t.dataset.bscat);
    else if (t.id === 'bsminhit') b.minHit = +t.value; else if (t.id === 'bsminn') b.minN = +t.value; else if (t.id === 'bsminp') b.minP = +t.value;
    else if (t.id === 'bsmax') b.max = +t.value; else if (t.id === 'bssafe') b.safe = t.checked;
    else if (t.id === 'bsper') { b.per = +t.value; return } else if (t.id === 'bspmin') { b.pmin = +t.value; return }
    else if (t.id === 'bsn') { b.n = Math.max(2, Math.min(50, +t.value || 10)); const bt = document.querySelector('[data-bsbuild]'); if (bt) bt.textContent = `Armar combo de ${b.n} líneas`; return }
    else return;
    const y = scrollY; renderStats(); scrollTo(0, y);
  });
  document.addEventListener('toggle', e => { if (e.target.id === 'bsbuilder') UI.bs.bopen = e.target.open; const r = e.target.dataset && e.target.dataset.bsr; if (r) e.target.open ? UI.bs.open.add(r) : UI.bs.open.delete(r) }, true);
  document.addEventListener('click', e => {
    if (tab !== 'stats') return; const b = UI.bs;
    const o = e.target.closest('[data-bso]'); if (o) { const k = o.dataset.bso; b.open.has(k) ? b.open.delete(k) : b.open.add(k); const y = scrollY; renderStats(); scrollTo(0, y); return }
    const ad = e.target.closest('[data-bsadd]'); if (ad) {
      const it = (UI._bsAll || [])[+ad.dataset.bsadd]; if (!it) return;
      const id = legKey(keyOf(it.f), it.x[0], it.x[1], it.x[2]), i = SLIP.findIndex(l => l.id === id);
      if (i >= 0) SLIP.splice(i, 1); else SLIP.push(legFromCand({ f: it.f, x: it.x, extra: { gen: 'stats', adj: Math.round(it.a.p * 1000) / 1000 } }));
      saveSlip(); paintSlip(); const y = scrollY; renderStats(); scrollTo(0, y); return
    }
    if (e.target.closest('[data-bslall]') || e.target.closest('[data-bslnone]')) { const all = !!e.target.closest('[data-bslall]'); for (const c of sportLeagues(b.sport)) all ? b.lgs.add(c.k) : b.lgs.delete(c.k); renderStats(); return }
    if (e.target.closest('[data-bsbuild]')) { bsBuild(); return }
  });
  if (tab === 'stats' && typeof DATA !== 'undefined' && DATA) renderStats();
})();
