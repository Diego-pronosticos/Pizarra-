/* Pizarra de Pronósticos — motor de evidencia y vista «Mejores estadísticas».
   Antes de sugerir CUALQUIER línea (aquí, en el sugeridor de Mi combo, en las selecciones de cada partido y en la ★ mejor opción)
   se analizan los últimos 10 partidos de cada equipo (todas las competiciones) y hasta 10 cruces directos (H2H).
   Una línea sin evidencia suficiente nunca se sugiere sola: solo se puede añadir a mano y sale marcada «sin evidencia suficiente».
   Datos: stats.json (se descarga al abrir la app). Un dato que falta no cuenta como cero: se excluye. */
(function () {
  'use strict';
  let STATS = null, loading = null, loadErr = '';
  const MEMO = new Map();
  UI.bs = { sp: '', goal: '', lgs: new Set(), cats: new Set(), minHit: 0, minN: 0, minP: 0, maxP: 1, max: 10, safe: false, sort: 'fz', onlyConf: false,
    n: 3, per: 1, pmin: 0, plTypes: 1, target: 0, seguro: false, h2open: false, open: new Set(), msg: '', bad: false, adv: false };

  /* categorías por deporte: sc = alcance de la etiqueta (p partido · t total · e equipo · j jugador) */
  const BS_CATS = {
    futbol: [
      { id: 'res', n: 'Ganador (resultado final)', f: ['res', 'dnb'] }, { id: 'dc', n: 'Doble oportunidad', f: ['dc'] },
      { id: 'g', n: 'Goles totales del partido', f: ['g'] }, { id: 'gt', n: 'Goles de un equipo', f: ['gh', 'ga'] },
      { id: 'btts', n: 'Ambos marcan sí / no', f: ['btts'] },
      { id: 'c', n: 'Córners totales del partido', f: ['c'] }, { id: 'ct', n: 'Córners de un equipo', f: ['ch', 'ca'] },
      { id: 'k', n: 'Tarjetas totales del partido', f: ['k'] }, { id: 'kt', n: 'Tarjetas de un equipo', f: ['kh', 'ka'] },
      { id: 's', n: 'Tiros a puerta totales del partido', f: ['s'] }, { id: 'st', n: 'Tiros a puerta de un equipo', f: ['sh', 'sa'] },
      { id: 'f', n: 'Faltas totales del partido', f: ['f'] }, { id: 'ft', n: 'Faltas de un equipo', f: ['fh', 'fa'] }],
    baloncesto: [
      { id: 'ml', n: 'Ganador', f: ['ml'] }, { id: 'sp', n: 'Hándicap (spread)', f: ['sp'] }, { id: 't', n: 'Puntos totales del partido', f: ['t'] },
      { id: 'tt', n: 'Puntos de un equipo', f: ['th', 'ta'] },
      { id: 'pp', n: 'Puntos de un jugador (NBA)', f: ['pp'] }, { id: 'pa', n: 'Asistencias de un jugador (NBA)', f: ['pa'] },
      { id: 'pr', n: 'Rebotes de un jugador (NBA)', f: ['pr'] }, { id: 'p3', n: 'Triples de un jugador (NBA)', f: ['p3'] }],
    americano: [
      { id: 'ml', n: 'Ganador', f: ['ml'] }, { id: 'sp', n: 'Hándicap (spread)', f: ['sp'] }, { id: 't', n: 'Puntos totales del partido', f: ['t'] },
      { id: 'tt', n: 'Puntos de un equipo', f: ['th', 'ta'] }]
  };
  const NO_DATA = {
    americano: 'Mitades y cuartos, yardas y touchdowns por jugador: ESPN no trae esos datos en el historial que descarga la app, así que no se pueden analizar sin inventar. Solo se analizan ganador, hándicap, puntos totales y puntos por equipo.',
    futbol: 'Goles por jugador: ESPN no da las apariciones ni los minutos de cada jugador de fútbol, así que no se puede analizar sin inventar datos.',
    baloncesto: 'Jugadores: solo NBA (la NCAA no trae estadísticas por jugador).'
  };
  const TENIS_CATS = ['Ganador del partido', 'Número de sets (al mejor de 3 o de 5)', 'Total de juegos', 'Hándicap de juegos y de sets', 'Habrá tiebreak', 'Aces', 'Dobles faltas', 'Quiebres de servicio'];
  const SPORT_SRC = { futbol: ['futbol'], americano: ['nfl', 'ncaaf'], baloncesto: ['nba', 'ncaab'] };
  /* objetivos sencillos (paso 2). Editables: cats 'all' = todas las categorías del deporte */
  const SEGURO = { id: 'seguro', n: 'Lo más seguro', d: 'Perfil «Seguro real»: líneas con 85–96 % ajustado que salieron al menos 8 de cada 10 veces, solo confirmadas en la casa.', cats: 'all', seguro: true };
  const COMBO3 = { id: 'combo3', n: 'Armarme un combo de 3', d: 'Arma ya un combo de 3 líneas con las tendencias más fuertes, en 3 partidos distintos.', cats: 'all', combo: 3 };
  const GOALS = {
    futbol: [SEGURO, { id: 'corners', n: 'Solo córners', d: 'Córners del partido y de cada equipo: para cada partido, la línea más alta que todavía tiene una racha fuerte.', cats: ['c', 'ct'] },
      { id: 'goles', n: 'Solo goles', d: 'Goles del partido, de cada equipo y «ambos marcan».', cats: ['g', 'gt', 'btts'] },
      { id: 'ucl', n: 'Champions hoy + mañana', d: 'Todos los mercados de la Champions League de hoy y mañana.', cats: 'all', days: '01', lg: /^(UEFA )?Champions League$/i }, COMBO3],
    baloncesto: [SEGURO, { id: 'pts', n: 'Solo puntos totales', d: 'Puntos del partido y de cada equipo.', cats: ['t', 'tt'] },
      { id: 'jug', n: 'Jugadores NBA', d: 'Puntos, asistencias, rebotes y triples de cada jugador.', cats: ['pp', 'pa', 'pr', 'p3'] }, COMBO3],
    americano: [SEGURO, { id: 'pts', n: 'Solo puntos totales', d: 'Puntos del partido y de cada equipo.', cats: ['t', 'tt'] },
      { id: 'gan', n: 'Ganador y hándicap', d: 'Quién gana y por cuánto.', cats: ['ml', 'sp'] }, COMBO3]
  };
  /* posición de cada dato en el historial: [fecha, liga, local, visitante, nombre local, nombre visitante, goles/puntos, córners, tarjetas, tiros, faltas] */
  const IX = { g: 6, c: 7, k: 8, s: 9, f: 10 };
  const stOf = fa => fa === 't' || fa === 'th' || fa === 'ta' || fa === 'sp' ? 'g' : fa[0];
  const PLX = { pp: 5, pa: 6, pr: 7, p3: 8 };       // jugador: [partido, fecha, equipo, rival, min, puntos, asistencias, rebotes, triples]
  const UNITS = { g: 'goles', c: 'córners', k: 'tarjetas', s: 'tiros a puerta', f: 'faltas', t: 'puntos' };
  const W_MODEL = .4, W_H2H = .3, W_FORM = .3, K_H2H = 6, K_FORM = 10;   // pesos y fuerza de la base (editables)
  const STRONG = .8;     // racha fuerte: salió al menos 8 de cada 10 veces (escalera de líneas)
  const kindOf = fa => isPl(fa) ? 'j' : ['res', 'dc', 'btts', 'ml', 'dnb'].includes(fa) ? 'p' : fa.length === 1 ? 't' : 'e';
  const minNOf = fa => isPl(fa) ? 5 : 6;  // evidencia mínima: partidos analizados de forma reciente
  const median = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2 };
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const sdOf = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) };
  const fmt1 = x => x == null ? '—' : fmt(x, Math.abs(x) >= 100 ? 0 : 1);
  const dshort = d => { const [y, m, dd] = d.split('-'); return `${+dd}/${+m}/${y.slice(2)}` };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v | 0));
  const r3 = p => Math.round(p * 1000) / 1000;
  const HIST_TXT = '4 años en fútbol y fútbol americano, 3 en baloncesto';

  function loadStats() {
    if (STATS) return Promise.resolve(STATS);
    if (loading) return loading;
    loadErr = '';
    loading = fetch('stats.json?v=' + encodeURIComponent((DATA && DATA.generated) || ''), { cache: 'no-store' })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json() })
      .then(j => { STATS = j; MEMO.clear(); loading = null; settleLog(); refresh(); return j })
      .catch(e => { loadErr = 'No se pudo cargar el historial (' + e.message + '). Sin él la app no sugiere ninguna línea: revisa la conexión y recarga.'; loading = null; refresh(); return null });
    return loading;
  }
  function refresh() { if (typeof DATA === 'undefined' || !DATA) return; render(); paintSlip() }

  /* ---------- evidencia de una selección ---------- */
  function outcome(m, T) { const g = m[IX.g]; if (!g) return null; const own = T === m[2] ? g[0] : g[1], opp = T === m[2] ? g[1] : g[0]; return own > opp ? 'W' : own < opp ? 'L' : 'D' }
  const tot = (m, st) => m[IX[st]] ? m[IX[st]][0] + m[IX[st]][1] : null;
  const own = (m, st, T) => m[IX[st]] ? (T === m[2] ? m[IX[st]][0] : m[IX[st]][1]) : null;
  const allowed = (m, st, T) => m[IX[st]] ? (T === m[2] ? m[IX[st]][1] : m[IX[st]][0]) : null;
  const margin = (m, T) => { const g = m[IX.g]; return g ? (T === m[2] ? g[0] - g[1] : g[1] - g[0]) : null };
  function histP(hc, side, L) { if (!hc) return null; const [lo, c] = hc; let n = 0, o = 0; c.forEach((x, i) => { n += x; if (lo + i > L) o += x }); return n ? (side === 'O' ? o / n : (n - o) / n) : null }

  /* devuelve las muestras y la base para [familia, lado, línea] en el partido f */
  function samples(S, f, x) {
    const [fa, side, L] = x, X = S.fx[f.id]; if (!X) return null;
    const A = X.h, B = X.a, M = id => S.m[id], kind = fa === 'sp' ? 'e' : kindOf(fa);
    const b = S.base[f.lid] || null, out = { kind, groups: [], h2: [], base: null, unit: '' };
    const line = v => v == null ? null : (side === 'O' || side[0] === 'O') ? v > L : v < L;
    const teamRows = (ids, T) => ids.map(M).filter(Boolean).map(m => ({ m, T }));
    if (fa === 'sp') {   // hándicap: margen del equipo (puntos a favor − en contra) mayor que la línea
      const home = side === 'H', Xt = home ? A : B, Yt = home ? B : A, Xn = home ? f.h : f.a, Yn = home ? f.a : f.h;
      out.team = Xn; out.unit = 'puntos de diferencia';
      out.groups = [{ name: Xn, role: 'su diferencia de puntos', rows: teamRows(X.f[home ? 0 : 1], Xt).map(r => ({ ...r, v: margin(r.m, Xt) })) },
                    { name: Yn, role: 'la diferencia que dejó a sus rivales', rows: teamRows(X.f[home ? 1 : 0], Yt).map(r => { const v = margin(r.m, Yt); return { ...r, v: v == null ? null : -v } }) }];
      out.h2 = X.h2.map(M).filter(Boolean).map(m => ({ m, T: Xt, v: margin(m, Xt) }));
      const hc = b && b.mg; out.base = hc ? (home ? histP(hc, 'O', L) : histP(hc, 'U', -L)) : null;
      for (const g of out.groups) g.rows.forEach(r => r.hit = r.v == null ? null : r.v > L);
      out.h2.forEach(r => r.hit = r.v == null ? null : r.v > L);
      out.line = true; out.dir = 1;
      return out;
    }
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
      out.line = true; out.dir = side === 'O' ? 1 : -1;
    } else if (kind === 'p') {
      const res = b && b.res, n = res ? res[0] + res[1] + res[2] : 0;
      let hA, hB, base = null;   // aciertos desde el punto de vista de cada equipo (null = anulada)
      if (fa === 'res' || fa === 'ml') {
        if (side === 'H') { hA = o => o === 'W'; hB = o => o === 'L'; base = n ? (fa === 'ml' ? res[0] / (res[0] + res[2]) : res[0] / n) : null }
        else if (side === 'A') { hA = o => o === 'L'; hB = o => o === 'W'; base = n ? (fa === 'ml' ? res[2] / (res[0] + res[2]) : res[2] / n) : null }
        else { hA = hB = o => o === 'D'; base = n ? res[1] / n : null }
      } else if (fa === 'dnb') {   // empate no válido: el empate anula
        const nd = res ? res[0] + res[2] : 0;
        if (side === 'H') { hA = o => o === 'D' ? null : o === 'W'; hB = o => o === 'D' ? null : o === 'L'; base = nd ? res[0] / nd : null }
        else { hA = o => o === 'D' ? null : o === 'L'; hB = o => o === 'D' ? null : o === 'W'; base = nd ? res[2] / nd : null }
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
      } else return null;
      out.groups = [{ name: f.h, role: 'sus resultados', rows: teamRows(X.f[0], A).map(r => { const o = outcome(r.m, A); return { ...r, o, hit: o == null ? null : hA(o) } }) },
                    { name: f.a, role: 'sus resultados', rows: teamRows(X.f[1], B).map(r => { const o = outcome(r.m, B); return { ...r, o, hit: o == null ? null : hB(o) } }) }];
      out.h2 = X.h2.map(M).filter(Boolean).map(m => { const o = outcome(m, A); return { m, T: A, o, hit: o == null ? null : hA(o) } });
      out.base = base;
    } else if (kind === 'j') {
      const name = plName(side), rows = ((S.pl || {})[name] || []).slice().sort((p, q) => q[1].localeCompare(p[1])), ix = PLX[fa];
      if (!rows.length) return null;
      const team = rows[0][2], opp = team === A ? B : team === B ? A : null;
      out.unit = PL_UNIT[fa]; out.player = name; out.oppId = opp; out.team = team === A ? f.h : f.a; out.opp = team === A ? f.a : f.h;
      const mk = r => ({ p: r, v: r[ix], hit: line(r[ix]) });
      out.groups = [{ name, role: 'últimos partidos que jugó', rows: rows.slice(0, 10).map(mk) }];
      out.h2 = opp ? rows.filter(r => r[3] === opp).slice(0, 10).map(mk) : [];
      out.line = true; out.dir = side[0] === 'O' ? 1 : -1;
    } else return null;   // goleador y otros mercados sin historial: sin evidencia
    return out;
  }

  /* zona realista: la línea tiene que estar cerca del promedio de las muestras (nada de «menos de 33,5 faltas») */
  const tolFor = (fa, mu, sd) => fa === 'sp' ? Math.max(3.5, .45 * (sd || 8)) : Math.max(1.5, 1.1 * Math.sqrt(Math.max(Math.abs(mu), 0)));

  /* probabilidad ajustada y fuerza estadística */
  function assess(S, f, x) {
    const ev = samples(S, f, x); if (!ev) return null;
    const [fa, , L, pm] = x;
    const pb = ev.base != null ? ev.base : pm;
    const fr = ev.groups.flatMap(g => g.rows).filter(r => r.hit != null), h2 = ev.h2.filter(r => r.hit != null);
    const nF = fr.length, hF = fr.filter(r => r.hit).length, nH = h2.length, hH = h2.filter(r => r.hit).length;
    const pF = nF ? (hF + K_FORM * pb) / (nF + K_FORM) : null, pH = nH ? (hH + K_H2H * pb) / (nH + K_H2H) : null;
    let w = W_MODEL, s = W_MODEL * pm;
    if (pH != null) { w += W_H2H; s += W_H2H * pH } if (pF != null) { w += W_FORM; s += W_FORM * pF }
    const p = Math.min(.99, s / w);
    const vals = [...ev.groups.flatMap(g => g.rows), ...ev.h2].map(r => r.v).filter(v => typeof v === 'number');
    let mu = null, sd = null, supp = 0, zone = true;
    if (ev.line) {
      if (vals.length < 3) return null;
      mu = mean(vals); sd = sdOf(vals) || 1;
      if (Math.abs(L - mu) > tolFor(fa, mu, sd)) zone = false;
      supp = Math.max(-1, Math.min(1, ev.dir * (mu - L) / sd));
    } else supp = Math.max(-1, Math.min(1, ((hF + hH) / Math.max(1, nF + nH) - .5) * 2));
    const comps = [pm, pH, pF].filter(v => v != null), agree = 1 - Math.min(1, (Math.max(...comps) - Math.min(...comps)) / .25);
    const sample = Math.min(1, nF / 20) * .6 + Math.min(1, nH / 10) * .4;
    const rec5 = ev.groups.flatMap(g => g.rows.slice(0, 5)).filter(r => r.hit != null), rate = nF ? hF / nF : 0;
    const rec = rec5.length ? Math.max(-1, Math.min(1, (rec5.filter(r => r.hit).length / rec5.length - rate) * 3)) : 0;
    const gr = ev.groups.map(g => { const r = g.rows.filter(z => z.hit != null); return r.length ? r.filter(z => z.hit).length / r.length : null }).filter(v => v != null);
    const both = ev.kind === 'j' ? .5 : gr.length === 2 && gr.every(v => v >= .6) ? 1 : 0;
    const triv = Math.max(0, p - .92) * 3;
    const score = p + .08 * agree + .06 * sample + .05 * supp + .03 * rec + .04 * both - triv;
    const ok = zone && nF >= minNOf(fa);
    return { ev, p, pm, pH, pF, pb, base: ev.base, nF, hF, nH, hH, mu, sd, score, zone, ok, raw: (nF + nH) ? (hF + hH) / (nF + nH) : 0 };
  }
  /* con memoria: la misma línea no se recalcula al repintar */
  function getA(f, x) {
    if (!STATS) return null;
    const k = f.src + '|' + f.id + '|' + x[0] + '|' + x[1] + '|' + x[2] + '|' + x[3];
    if (MEMO.has(k)) return MEMO.get(k);
    const S = STATS.sports[f.src], a = S && S.fx && S.fx[f.id] ? assess(S, f, x) : null;
    MEMO.set(k, a); return a;
  }
  const evOk = (f, x) => { const a = getA(f, x); return !!(a && a.ok) };
  const fxOf = k => allFx().find(x => keyOf(x) === k);

  /* ---------- textos de evidencia (para Mi combo, la ficha del partido y las tarjetas) ---------- */
  function shortTxt(f, x) {
    if (!STATS) return loadErr ? '<span class="noev">Sin análisis: no se pudo cargar el historial</span>' : '<span class="noev">Analizando últimos 10 + H2H…</span>';
    const a = getA(f, x);
    if (!a || !a.ok) return `<span class="noev">Sin evidencia suficiente${a && !a.zone ? ' (línea lejos del promedio)' : ''}</span>`;
    return `<span class="evs">Últimos 10: <b>${a.hF}/${a.nF}</b> · H2H: <b>${a.nH ? a.hH + '/' + a.nH : 'sin cruces'}</b>${a.mu != null ? ` · promedio ${fmt1(a.mu)}` : ''} · ajustada <b>${pct1(a.p)}</b></span>`;
  }
  function legEv(l) {
    if (l.manual) return '<span class="noev">Sin evidencia suficiente · tu estimación</span>';
    const f = fxOf(l.k); if (!f) return '';
    return shortTxt(f, [l.fa, l.s, l.L, l.p]);
  }
  function legDetail(l) {
    if (l.manual || !STATS) return '';
    const f = fxOf(l.k); if (!f) return '';
    const x = f.m.find(m => m[0] === l.fa && m[1] === l.s && String(m[2]) === String(l.L)) || [l.fa, l.s, l.L, l.p];
    const a = getA(f, x); if (!a) return '';
    const it = { f, x, a, S: STATS.sports[f.src] };
    return `<div class="bsdet">${breakdown(a)}<h5>H2H</h5>${h2Detail(it)}<h5>Forma reciente</h5>${formDetail(it)}</div>`;
  }

  /* ---------- ficha del partido: forma (últimos 10, todas las competiciones) y H2H (últimos 10 cruces) ---------- */
  function formSection(f) {
    const S = STATS && STATS.sports[f.src], X = S && S.fx && S.fx[f.id]; if (!X) return '';
    const soc = f.src === 'futbol';
    const res = o => o === 'W' ? [soc ? 'V' : 'G', 'w'] : o === 'L' ? [soc ? 'D' : 'P', 'l'] : ['E', 'd'];
    const opp = (m, T) => T === m[2] ? 'vs ' + m[5] : 'en ' + m[4];
    const sc = (m, T) => { const g = m[IX.g]; return g ? (T === m[2] ? `${g[0]}-${g[1]}` : `${g[1]}-${g[0]}`) : '—' };
    const team = (name, ids, T) => {
      const ms = ids.map(id => S.m[id]).filter(Boolean);
      if (!ms.length) return { row: `<div class="frow"><span class="fnm">${esc(name)}</span><span class="fnone">Sin partidos en el historial</span></div>`, list: '' };
      const o = ms.map(m => outcome(m, T)), gf = ms.reduce((a, m) => a + (own(m, 'g', T) || 0), 0), ga = ms.reduce((a, m) => a + (allowed(m, 'g', T) || 0), 0);
      const W = o.filter(v => v === 'W').length, D = o.filter(v => v === 'D').length, L = o.filter(v => v === 'L').length;
      return {
        row: `<div class="frow"><span class="fnm">${esc(name)}</span><span class="fchips">${ms.slice().reverse().map(m => { const [l, c] = res(outcome(m, T)); return `<span class="fchip ${c}" title="${esc(dshort(m[0]))} · ${esc(opp(m, T))} · ${sc(m, T)}">${l}</span>` }).join('')}</span>
          <span class="fsum">${soc ? `${W}V ${D}E ${L}D` : `${W}G ${L}P`} · ${gf}-${ga}</span></div>`,
        list: `<div><b>${esc(name)}</b>${ms.map(m => { const [l, c] = res(outcome(m, T)); return `<div class="fres"><span class="fchip ${c} sm">${l}</span><span>${sc(m, T)} ${esc(opp(m, T))}</span><small>${esc(dshort(m[0]))} · ${esc(lgName(S, m[1]))}</small></div>` }).join('')}</div>`
      };
    };
    const a = team(f.h, X.f[0], X.h), b = team(f.a, X.f[1], X.a);
    const n = Math.max(X.f[0].length, X.f[1].length);
    const h2 = X.h2.map(id => S.m[id]).filter(Boolean);
    let h2html;
    if (!h2.length) h2html = `<p class="fnone">Sin cruces anteriores en el historial disponible (${HIST_TXT}).</p>`;
    else {
      const stats = (soc ? ['g', 'c', 'k', 's', 'f'] : ['g']).map(st => { const t = h2.map(m => tot(m, st)).filter(v => v != null); return t.length ? `${soc ? UNITS[st] : 'puntos'} ${fmt1(mean(t))}` : '' }).filter(Boolean).join(' · ');
      const wdl = T => { const o = h2.map(m => outcome(m, T)); return soc ? `${o.filter(x => x === 'W').length}V ${o.filter(x => x === 'D').length}E ${o.filter(x => x === 'L').length}D` : `${o.filter(x => x === 'W').length}G ${o.filter(x => x === 'L').length}P` };
      h2html = `<p class="hint">${esc(f.h)}: ${wdl(X.h)} · ${esc(f.a)}: ${wdl(X.a)} · Promedio por partido: ${esc(stats)}</p>
        <div class="h2h">${h2.map(m => { const g = m[IX.g], wn = g ? (g[0] > g[1] ? m[4] : g[0] < g[1] ? m[5] : null) : null;
          return `<div class="hrow"><small>${esc(dshort(m[0]))} · ${esc(lgName(S, m[1]))}</small><span>${esc(m[4])} <b>${g ? g[0] + '-' + g[1] : '—'}</b> ${esc(m[5])}</span><span class="hw">${g ? (wn ? 'Ganó ' + esc(wn) : 'Empate') : ''}</span></div>` }).join('')}</div>`;
    }
    return `<div class="dsec">Forma reciente <small class="fhint">últimos ${n || 10} de cada equipo · todas las competiciones · el más reciente a la derecha</small></div>
      <div class="form">${a.row}${b.row}</div>
      <details class="flist"><summary>Ver resultados</summary><div class="fcols">${a.list}${b.list}</div></details>
      <div class="dsec">H2H: últimos 10 cruces <small class="fhint">${h2.length} ${h2.length === 1 ? 'cruce' : 'cruces'} en el historial</small></div>${h2html}`;
  }

  /* ---------- casa: ¿existe la línea? ---------- */
  const houseOf = (fa, L) => typeof lineHouse === 'function' ? lineHouse(fa, L, UI.cb.book) : { st: '?', txt: '' };

  /* ---------- análisis de la vista con los filtros actuales ---------- */
  const STEPS = [
    { id: 'pos', t: 'Líneas posibles (días, ligas y categorías elegidos)' },
    { id: 'ev', t: 'Con evidencia suficiente (últimos 10 + H2H y línea realista)', fixed: true },
    { id: 'hit', t: 'Acierto histórico mínimo' },
    { id: 'n', t: 'Muestra mínima' },
    { id: 'p', t: 'Probabilidad ajustada (mínima y máxima)' },
    { id: 'safe', t: 'Fuera las muy seguras (más de 97 %)' },
    { id: 'house', t: 'Disponible en la casa elegida' },
    { id: 'ex', t: 'Fuera las líneas excluidas y los jugadores en duda' }];
  const dem = (x) => (x[0] === 'sp' || x[1] === 'O' || String(x[1])[0] === 'O') ? x[2] : -x[2];   // cuanto mayor, más exigente
  function sortVal(i) { const s = UI.bs.sort; return s === 'p' ? i.a.p : s === 'hit' ? i.a.raw + i.a.p / 100 : i.a.score }
  function analyze() {
    const b = UI.bs, sp = tab; if (!STATS || !BS_CATS[sp] || !b.cats.size) return null;
    const fams = new Set(); for (const c of BS_CATS[sp]) if (b.cats.has(c.id)) c.f.forEach(fa => fams.add(fa));
    const now = Date.now(), cnt = STEPS.map(() => ({ n: 0, m: new Set() })), items = [];
    for (const f of allFx()) {
      if (!SPORT_SRC[sp].includes(f.src) || (b.lgs.size && !b.lgs.has(f.src + '|' + f.lg)) || Date.parse(f.t) <= now || !dayOk(f.t)) continue;
      const dud = new Set((f.pl || []).filter(x => x[6]).map(x => x[1])), k = keyOf(f);
      for (const x of f.m) {
        const fa = x[0]; if (!fams.has(fa)) continue;
        let st = 0; const pass = () => { cnt[st].n++; cnt[st].m.add(k); st++ };
        pass();
        const a = getA(f, x); if (!a || !a.ok) continue; pass();
        if (a.raw < b.minHit) continue; pass();
        if (a.nF < b.minN) continue; pass();
        if (a.p < b.minP || a.p > b.maxP) continue; pass();
        if (!b.safe && a.p > .97) continue; pass();
        const hs = houseOf(fa, x[2]); if (hs.st === 'no' || (b.onlyConf && hs.st !== 'si')) continue; pass();
        if (isExcl(k, fa, x[1], x[2]) || (isPl(fa) && dud.has(plName(x[1])))) continue; pass();
        items.push({ f, x, a, hs, S: STATS.sports[f.src], key: k + '|' + fa + '|' + x[1] });
      }
    }
    /* escalera: por partido, mercado y lado, la línea más exigente que todavía tiene una racha fuerte (≥ 8 de 10); si ninguna, la de más fuerza */
    const by = new Map();
    for (const it of items) { if (!by.has(it.key)) by.set(it.key, []); by.get(it.key).push(it) }
    const strong = Math.max(b.minHit, STRONG), groups = [];
    for (const [key, list] of by) {
      let best = null, why = 'score';
      if (typeof list[0].x[2] === 'number' && list[0].x[0] !== 'sc') {
        const s = list.slice().sort((p, q) => dem(q.x) - dem(p.x)).find(i => i.a.raw >= strong);
        if (s) { best = s; why = 'ladder' }
      }
      if (!best) best = list.reduce((p, q) => q.a.score > p.a.score ? q : p);
      groups.push({ key, best, list, why });
    }
    groups.sort((p, q) => sortVal(q.best) - sortVal(p.best));
    items.sort((p, q) => sortVal(q) - sortVal(p));
    return { items, groups, cnt };
  }
  /* para «Quitar y reemplazar»: el mismo orden que el armador */
  function pool(A) {
    const first = A.groups.map(g => g.best), rest = A.items.filter(i => !first.includes(i));
    return [...first, ...rest].filter(i => i.a.p >= UI.bs.pmin);
  }
  window.bsCandidates = function () {
    const A = analyze(); if (!A) return null;
    return pool(A).map(i => ({ f: i.f, x: i.x, extra: { gen: 'stats', adj: r3(i.a.p) } }));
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
      L[id] = { src: it.f.src, id: it.f.id, fa: it.x[0], s: it.x[1], L: it.x[2], p: r3(it.a.p), t: it.f.t, d: now }; ch = true;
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

  /* ---------- piezas de las tarjetas ---------- */
  const scopeTxt = (f, x, a) => { const k = x[0] === 'sp' ? 'e' : kindOf(x[0]); return k === 't' ? 'Total del partido' : k === 'e' ? 'Equipo: ' + a.ev.team : k === 'j' ? `Jugador: ${plName(x[1])} (${a.ev.team})` : 'Resultado del partido' };
  const sentence = (f, x) => { const l = label(f, x[0], x[1], x[2]); return kindOf(x[0]) === 't' ? `${l} en el partido (sumando los dos equipos)` : l };
  function evLine(g, a) {
    const r = g.rows.filter(z => z.hit != null), h = r.filter(z => z.hit).length, v = r.map(z => z.v).filter(z => typeof z === 'number');
    const mins = a.ev.kind === 'j' ? mean(r.map(z => z.p[4]).filter(Boolean)) : null;
    return `<b>${esc(g.name)}</b> (${esc(g.role)}): <b>${h}/${r.length}</b>${v.length && a.ev.kind !== 'p' ? ` · promedio ${fmt1(mean(v))}` : ''}${mins ? ` · ${Math.round(mins)} min` : ''}${g.rows.length > r.length ? ` <small>(${g.rows.length - r.length} sin dato o anuladas)</small>` : ''}`;
  }
  function h2Line(a, lbl) {
    const r = a.ev.h2.filter(z => z.hit != null);
    if (!r.length) return a.ev.kind === 'j' ? `Contra ${esc(a.ev.opp || 'este rival')}: sin partidos jugados en el historial.` : `H2H: sin cruces anteriores en el historial disponible (${HIST_TXT}).`;
    const v = r.map(z => z.v).filter(z => typeof z === 'number'), ds = a.ev.kind === 'j' ? r.map(z => z.p[1]) : r.map(z => z.m[0]);
    return `${a.ev.kind === 'j' ? `Contra ${esc(a.ev.opp)} (solo partidos que jugó)` : 'H2H'}: <b>${r.filter(z => z.hit).length}/${r.length}</b> con «${esc(lbl)}»${v.length && a.ev.kind !== 'p' ? ` · promedio ${fmt1(mean(v))}` : ''} <small>(${dshort(ds[ds.length - 1])} – ${dshort(ds[0])}${r.length < 10 ? ` · solo ${r.length} ${r.length === 1 ? 'cruce' : 'cruces'}: pesa menos` : ''})</small>`;
  }
  const lgName = (S, lid) => (S.lg && S.lg[lid]) || '';
  const score = m => m[IX.g] ? `${m[IX.g][0]}-${m[IX.g][1]}` : '—';
  const mark = h => h == null ? '<span class="nd">sin dato</span>' : h ? '<span class="ok">✓ salió</span>' : '<span class="no">✗ no salió</span>';
  function h2Detail(it) {
    const { a, S, f } = it, ev = a.ev;
    if (ev.kind === 'j') return ev.h2.length ? `<div class="tscroll"><table class="mkt"><thead><tr><th>Fecha</th><th>Rival</th><th class="n">Min</th><th class="n">${esc(ev.unit)}</th><th></th></tr></thead><tbody>${ev.h2.map(r => `<tr><td>${dshort(r.p[1])}</td><td>${esc(ev.opp)}</td><td class="n">${r.p[4]}</td><td class="n">${r.v ?? '—'}</td><td>${mark(r.hit)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fnone">Sin partidos contra este rival en el historial.</p>';
    const ms = ev.h2.map(r => r.m), A = S.fx[f.id].h;
    if (!ms.length) return `<p class="fnone">Sin cruces anteriores en el historial disponible (${HIST_TXT}).</p>`;
    const wdl = T => { const o = ms.map(m => outcome(m, T)); return `${o.filter(x => x === 'W').length}G ${o.filter(x => x === 'D').length}E ${o.filter(x => x === 'L').length}P` };
    const stats = (f.src === 'futbol' ? ['g', 'c', 'k', 's', 'f'] : ['g']).map(st => {
      const t = ms.map(m => tot(m, st)).filter(v => v != null); if (!t.length) return '';
      const ha = ms.map(m => own(m, st, A)).filter(v => v != null), aw = ms.map(m => allowed(m, st, A)).filter(v => v != null);
      const nm = f.src === 'futbol' ? UNITS[st] : 'puntos';
      return `<li><b>${nm[0].toUpperCase() + nm.slice(1)}</b>: total prom ${fmt1(mean(t))} (mediana ${fmt1(median(t))}) · ${esc(f.h)} ${fmt1(mean(ha))} · ${esc(f.a)} ${fmt1(mean(aw))}${t.length < ms.length ? ` <small>· ${t.length} de ${ms.length} con dato</small>` : ''}</li>`;
    }).join('');
    return `<ul class="bssum"><li><b>${esc(f.h)}</b>: ${wdl(A)} · <b>${esc(f.a)}</b>: ${wdl(S.fx[f.id].a)}</li>${stats}</ul><div class="tscroll"><table class="mkt"><thead><tr><th>Fecha</th><th>Competición</th><th>Local</th><th>Visitante</th><th class="n">Marcador</th><th class="n">Dato</th><th></th></tr></thead><tbody>
      ${ev.h2.map(r => `<tr><td>${dshort(r.m[0])}</td><td>${esc(lgName(S, r.m[1]))}</td><td>${esc(r.m[4])}</td><td>${esc(r.m[5])}</td><td class="n">${score(r.m)}</td><td class="n">${ev.kind === 'p' ? (r.o ? { W: 'gana ' + esc(f.h), L: 'gana ' + esc(f.a), D: 'empate' }[r.o] : '—') : (r.v ?? '—')}</td><td>${mark(r.hit)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function formDetail(it) {
    const { a, S } = it, ev = a.ev;
    return ev.groups.map(g => `<h5>${esc(g.name)} · ${esc(g.role)}</h5>${g.rows.length ? `<div class="tscroll"><table class="mkt"><thead><tr><th>Fecha</th>${ev.kind === 'j' ? '<th>Rival</th><th class="n">Min</th>' : '<th>Competición</th><th>Partido</th><th class="n">Marcador</th>'}<th class="n">Dato</th><th></th></tr></thead><tbody>
      ${g.rows.map(r => ev.kind === 'j' ? `<tr><td>${dshort(r.p[1])}</td><td>${esc(teamName(S, r.p[3]))}</td><td class="n">${r.p[4]}</td><td class="n">${r.v ?? '—'}</td><td>${mark(r.hit)}</td></tr>`
        : `<tr><td>${dshort(r.m[0])}</td><td>${esc(lgName(S, r.m[1]))}</td><td>${esc(r.m[4])} – ${esc(r.m[5])}</td><td class="n">${score(r.m)}</td><td class="n">${ev.kind === 'p' && r.o ? { W: 'ganó', L: 'perdió', D: 'empate' }[r.o] : (r.v ?? '—')}</td><td>${mark(r.hit)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fnone">Sin partidos en el historial.</p>'}`).join('');
  }
  function teamName(S, id) { if (!S._names) { S._names = {}; for (const m of Object.values(S.m)) { S._names[m[2]] = m[4]; S._names[m[3]] = m[5] } } return S._names[id] || '—' }
  const breakdown = a => `<div class="bsp"><span>Modelo ${pct1(a.pm)}</span><span>H2H ${a.pH != null ? pct1(a.pH) : '—'}</span><span>Forma ${a.pF != null ? pct1(a.pF) : '—'}</span>
    <b>→ Ajustada ${pct1(a.p)} · cuota justa ${cuo(a.p)}</b><span class="fz">Fuerza ${Math.round(a.score * 100)}</span><span>Muestra ${a.nF}${a.nF > 10 ? ` (${a.ev.groups.map(g => g.rows.filter(r => r.hit != null).length).join(' + ')})` : ''} + ${a.nH} H2H</span></div>`;
  /* escalera de líneas del mismo mercado (todas, también las que no pasan): así se ve por qué se eligió una */
  function ladderHTML(f, x, chosen) {
    const lines = f.m.filter(m => m[0] === x[0] && m[1] === x[1] && typeof m[2] === 'number').sort((p, q) => p[2] - q[2]);
    if (lines.length < 2) return '';
    return `<h5>Escalera de líneas</h5><div class="tscroll"><table class="mkt"><thead><tr><th>Línea</th><th class="n">Últimos 10</th><th class="n">H2H</th><th class="n">Salió</th><th class="n">Ajustada</th><th>Estado</th></tr></thead><tbody>
      ${lines.map(m => { const a = getA(f, m), on = m[2] === chosen;
        const st = !a ? 'sin evidencia' : !a.zone ? 'lejos del promedio' : !a.ok ? 'muestra corta' : on ? '<b>★ elegida</b>' : a.p > .97 ? 'demasiado segura' : a.raw >= STRONG ? 'racha fuerte' : 'racha floja';
        return `<tr${on ? ' class="in"' : ''}><td>${esc(label(f, m[0], m[1], m[2]))}</td><td class="n">${a ? a.hF + '/' + a.nF : '—'}</td><td class="n">${a && a.nH ? a.hH + '/' + a.nH : '—'}</td><td class="n">${a ? Math.round(a.raw * 100) + '%' : '—'}</td><td class="n">${a ? pct1(a.p) : '—'}</td><td>${st}</td></tr>` }).join('')}</tbody></table></div>
      <p class="hint">Se elige la línea más exigente (la más alta en «más de», la más baja en «menos de») que todavía salió al menos ${Math.round(Math.max(UI.bs.minHit, STRONG) * 100)} de cada 100 veces (racha fuerte) y no pasa del 97 %. Si ninguna tiene racha fuerte, la de más fuerza.</p>`;
  }

  function card(g, idx) {
    const it = g.best, { f, x, a } = it, lbl = label(f, x[0], x[1], x[2]), inS = SLIP.some(l => l.id === legKey(keyOf(f), x[0], x[1], x[2]));
    const o = UI.bs.open, km = 'm|' + it.key, hits = a.hF + a.hH, nn = a.nF + a.nH;
    return `<article class="bscard" style="--c:${gc(GROUP[x[0]])}">
      <div class="bsm"><span>${esc(SPORT_LABEL(f))} · ${esc(dayName(dayKey(f.t)).split(' · ')[0])} · ${esc(timeStr(f.t))}</span><b>${esc(f.h)} – ${esc(f.a)}</b></div>
      <div class="bssel"><span class="scope">${esc(scopeTxt(f, x, a))}</span><b>${esc(sentence(f, x))}</b></div>
      <p class="bsfact">Salió <b>${hits} de ${nn} veces</b> (últimos 10 de cada equipo: ${a.hF}/${a.nF} · H2H: ${a.nH ? a.hH + '/' + a.nH : 'sin cruces'}).${a.mu != null ? ` Promedio ${fmt1(a.mu)} ${esc(a.ev.unit)}.` : ''} Probabilidad ajustada <b>${pct1(a.p)}</b> · cuota justa ${cuo(a.p)}.${g.why === 'ladder' && g.list.length > 1 ? ` <span class="tag">${(x[0] === 'sp' || String(x[1])[0] === 'O') ? 'Línea más alta' : 'Línea más baja'} con racha fuerte</span>` : ''}</p>
      <p class="bshouse">${esc(it.hs.txt)}</p>
      <div class="bsbtn"><button type="button" class="${inS ? 'on' : ''}" data-bsadd="${idx}">${inS ? '✓ En Mi combo (quitar)' : 'Añadir a Mi combo'}</button>
        <button type="button" data-bso="${esc(km)}" aria-expanded="${o.has(km)}">${o.has(km) ? 'Ver menos' : 'Ver más'}</button></div>
      ${o.has(km) ? `<div class="bsdet"><ul class="bsev"><li>${h2Line(a, lbl)}</li>${a.ev.groups.map(gg => `<li>${evLine(gg, a)}</li>`).join('')}</ul>${breakdown(a)}${ladderHTML(f, x, x[2])}
        ${UI.bs.h2open ? `<h5>H2H</h5>${h2Detail(it)}<h5>Forma reciente</h5>${formDetail(it)}` : `<details><summary>Ver H2H y forma reciente partido a partido</summary><h5>H2H</h5>${h2Detail(it)}<h5>Forma reciente</h5>${formDetail(it)}</details>`}</div>` : ''}
    </article>`;
  }

  const GLOSS = `<details class="bsgloss"><summary>¿Qué significa cada término?</summary><dl>
    <dt>Últimos 10 + H2H</dt><dd>Antes de sugerir cualquier línea, la app mira los últimos 10 partidos de cada equipo (en todas las competiciones) y hasta 10 enfrentamientos directos entre los dos (H2H). Sin esa evidencia, no sugiere la línea.</dd>
    <dt>Muestra</dt><dd>Cuántos partidos se analizaron de forma reciente. Suma los dos equipos: muestra 20 = 10 partidos de uno + 10 del otro. Los cruces H2H se cuentan aparte.</dd>
    <dt>Ajustada</dt><dd>La probabilidad final: 40 % el modelo de la app, 30 % el H2H y 30 % la forma reciente. Las rachas se moderan hacia lo normal: un 10 de 10 nunca da 100 %.</dd>
    <dt>Fuerza</dt><dd>Nota para ordenar: suma la probabilidad ajustada, si el modelo, el H2H y la forma están de acuerdo, el tamaño de la muestra, lo lejos que está el promedio de la línea, la racha reciente y si los dos equipos lo apoyan. Resta si la línea es casi segura (paga casi nada).</dd>
    <dt>Escalera de líneas</dt><dd>Para córners, goles, puntos, etc., se prueban todas las líneas (por ejemplo de 5,5 a 14,5 córners) y se elige la más alta que todavía salió al menos 8 de cada 10 veces.</dd>
    <dt>Cuota justa</dt><dd>1 ÷ probabilidad, en decimal como en BetPlay. Es la del cálculo, sin el margen de la casa: la casa suele pagar algo menos.</dd>
    <dt>Colchón de valor</dt><dd>Margen extra que exiges para decir que una cuota «tiene valor». Con 5 %, la casa debe pagar al menos la cuota justa + 5 %.</dd>
    <dt>Combinable</dt><dd>Si la casa deja poner ese mercado en un combo: <b>✓ sí</b> (comprobado) · <b>✗ no</b> (la casa no lo tiene o no deja combinarlo) · <b>? sin confirmar</b> (no se ha comprobado).</dd>
    <dt>Disponible en la casa</dt><dd>Si la casa suele ofrecer esa línea exacta. «Confirmada» = comprobado; «habitual, sin confirmar» = suele estar pero no se ha comprobado; «no la tiene» = fuera de su rango. La lista se edita en LINEAS_CASA.</dd>
    <dt>Líneas excluidas</dt><dd>Las que quitaste en esta sesión. No vuelven a salir al regenerar el combo ni al cambiar la cantidad de líneas. Se pueden restaurar desde Mi combo.</dd>
    <dt>No está en la casa</dt><dd>Botón de cada línea de Mi combo: la quita, la excluye (si es de un jugador, a todo el jugador en ese partido) y pone otra que sí cumpla los filtros.</dd>
    <dt>Sin evidencia suficiente</dt><dd>La línea no tiene al menos 6 partidos recientes analizados (5 en jugadores) o está demasiado lejos del promedio. Solo se puede añadir a mano.</dd></dl></details>`;

  const opts = (id, cur, list) => `<select id="${id}">${list.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const sameDays = arr => arr.length === UI.days.size && arr.every(d => UI.days.has(d));
  const cntTxt = c => c ? `quedan ${c.n.toLocaleString('es-ES')} ${c.n === 1 ? 'línea' : 'líneas'} en ${c.m.size} ${c.m.size === 1 ? 'partido' : 'partidos'}` : '';
  function limiter(A) {
    let worst = null;
    for (let i = 2; i < STEPS.length; i++) { const d = A.cnt[i - 1].n - A.cnt[i].n; if (d > 0 && (!worst || d > worst.d)) worst = { i, d } }
    const evd = A.cnt[0].n - A.cnt[1].n;
    return { worst, evd };
  }

  window.renderStats = function () {
    const el = $('statsec'); if (!el) return;
    const sp = tab, b = UI.bs;
    if (b.sp !== sp) { b.sp = sp; b.goal = ''; b.cats = new Set(); b.lgs = new Set(); b.msg = ''; b.open = new Set() }
    const sportBtns = `<div class="segs">${[['futbol', 'Fútbol'], ['americano', 'Fútbol americano'], ['baloncesto', 'Baloncesto'], ['tenis', 'Tenis']].map(([v, t]) => `<a class="seg" href="#${v}" aria-current="${sp === v}">${t}</a>`).join('')}</div>`;
    const head = `<div class="bshead"><h2>Mejores estadísticas</h2><p>En 3 pasos. Antes de sugerir una línea, la app analiza siempre los <b>últimos 10 partidos de cada equipo</b> (todas las competiciones) y hasta <b>10 cruces directos (H2H)</b>. Es una herramienta de análisis: no apuesta ni maneja dinero.</p><span class="evbadge">Análisis real: últimos 10 + H2H</span></div>`;
    if (sp === 'tenis') {
      el.innerHTML = head + `<ol class="steps"><li class="stp"><h3><span class="num">1</span> Deporte y día</h3>${sportBtns}</li>
        <li class="stp"><h3><span class="num">2</span> Tenis</h3><p>No hay partidos de tenis ahora: la temporada ATP y WTA terminó y vuelve en enero. Además, ESPN no trae en el historial que descarga la app los juegos, aces, dobles faltas ni quiebres de cada partido, así que hoy no se pueden analizar sin inventar datos.</p>
        <p class="hint">Cuando haya datos, estas serán las categorías (con superficie, torneo y si es al mejor de 3 o de 5 sets):</p><ul class="bsev">${TENIS_CATS.map(c => `<li>${esc(c)} <small>(sin datos)</small></li>`).join('')}</ul></li></ol>${GLOSS}`;
      return;
    }
    if (!STATS) { el.innerHTML = head + `<p class="hint">${esc(loadErr || 'Analizando el historial de partidos (últimos 10 + H2H)…')}</p>`; if (!loadErr) loadStats(); return }
    const goals = GOALS[sp] || [], lgs = sportLeagues(sp), A = b.goal && b.cats.size ? analyze() : null;
    UI._bsA = A; UI._bsAll = A ? A.groups : [];
    const dsel = UI.days.size > 0;
    const dayBtn = (v, t, arr) => `<button type="button" class="seg" data-dq="${v}" aria-pressed="${sameDays(arr)}">${t}</button>`;
    const d01 = [dayPlus(0), dayPlus(1)], uclOk = allFx().some(f => f.src === 'futbol' && /^(UEFA )?Champions League$/i.test(f.lg) && Date.parse(f.t) > Date.now() && d01.includes(dayKey(f.t)));
    let step3;
    if (!dsel) step3 = '<p class="hint">Primero elige el día en el paso 1.</p>';
    else if (!b.goal) step3 = '<p class="hint">Ahora elige qué buscas en el paso 2.</p>';
    else if (!A) step3 = '<p class="hint">Marca al menos una categoría en «Ajustes avanzados».</p>';
    else {
      const G = A.groups.slice(0, b.max); snapshot(G.map(g => g.best));
      const lim = limiter(A);
      step3 = G.length ? `<p class="hint">${A.groups.length} ${A.groups.length === 1 ? 'tendencia' : 'tendencias'} en ${new Set(A.groups.map(g => keyOf(g.best.f))).size} partidos${A.groups.length > G.length ? ` · se muestran las ${G.length} mejores (cámbialo en «Máximo de resultados»)` : ''}. Ordenadas por ${({ fz: 'fuerza', p: 'probabilidad ajustada', hit: 'acierto histórico' })[b.sort]}.</p>` + G.map((g, i) => card(g, i)).join('')
        : `<p class="hint">Ninguna línea cumple con evidencia suficiente. ${A.cnt[0].n ? (lim.worst ? `Lo que más quita: «${STEPS[lim.worst.i].t}» (−${lim.worst.d}). ` : '') + (lim.evd ? `${lim.evd} líneas no tienen evidencia suficiente (últimos 10 + H2H) o están lejos del promedio. ` : '') + 'Cambia el objetivo, elige más días o abre «Ajustes avanzados».' : 'No hay partidos de este deporte en los días elegidos.'}</p>`;
    }
    const adv = A ? advHTML(A, lgs) : (b.goal ? advHTML(null, lgs) : '');
    el.innerHTML = head + `<ol class="steps">
      <li class="stp"><h3><span class="num">1</span> Deporte y día</h3>${sportBtns}
        <div class="segs">${dayBtn('0', 'Hoy', [dayPlus(0)])}${dayBtn('1', 'Mañana', [dayPlus(1)])}${dayBtn('01', 'Hoy + mañana', [dayPlus(0), dayPlus(1)])}</div>
        ${dsel && !sameDays([dayPlus(0)]) && !sameDays([dayPlus(1)]) && !sameDays([dayPlus(0), dayPlus(1)]) ? `<p class="hint">Días elegidos: ${esc([...UI.days].sort().map(d => dayName(d).split(' · ')[0]).join(' + '))} (en Ajustes avanzados).</p>` : ''}</li>
      <li class="stp"><h3><span class="num">2</span> ¿Qué buscas?</h3><div class="segs goals">${goals.map(g => { const off = g.id === 'ucl' && !uclOk; return `<button type="button" class="seg" data-bsgoal="${g.id}" aria-pressed="${b.goal === g.id}"${off ? ' disabled title="No hay partidos de Champions hoy ni mañana"' : ''}>${esc(g.n)}</button>` }).join('')}</div>
        ${b.goal ? `<p class="hint">${esc((goals.find(g => g.id === b.goal) || { d: 'Selección personalizada en Ajustes avanzados.' }).d)}</p>` : ''}</li>
      <li class="stp"><h3><span class="num">3</span> Elige tus líneas</h3>${step3}
        ${A ? `<div class="bsquick"><button type="button" class="btn2 big" data-bsbuild>Armar combo de ${b.n} ${b.n === 1 ? 'línea' : 'líneas'}</button><span class="hint">Cuántas líneas y cuántas por partido: en «Ajustes avanzados».</span></div><p class="hint ${b.bad ? 'bad' : ''}" id="bsmsg" role="status">${esc(b.msg)}</p>` : ''}</li></ol>
      ${adv}${GLOSS}${accHTML()}`;
  };

  function advHTML(A, lgs) {
    const b = UI.bs, sp = tab, c = i => A ? `<small class="cnt">${cntTxt(A.cnt[i])}</small>` : '';
    const lim = A ? limiter(A) : null;
    const field = (lbl, ctl, why, i) => `<div class="advf"><label class="f">${lbl}${ctl}</label><small>${why}</small>${i != null ? c(i) : ''}</div>`;
    const perOpts = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 15, 20, 30, 40, 50].map(v => [v, v === 1 ? '1 (partidos distintos)' : 'Hasta ' + v]);
    return `<details class="bsadv" id="bsadv"${b.adv ? ' open' : ''}><summary>Ajustes avanzados</summary><div class="advgrid">
      ${A ? `<p class="advsum">${A.cnt[0].n.toLocaleString('es-ES')} líneas posibles → <b>${cntTxt(A.cnt[STEPS.length - 1])}</b> (${A.groups.length} tendencias).${lim.worst ? ` Lo que más quita: <b>«${esc(STEPS[lim.worst.i].t)}»</b> (−${lim.worst.d.toLocaleString('es-ES')}).` : ''}${lim.evd ? ` ${lim.evd.toLocaleString('es-ES')} no tienen evidencia suficiente (eso no se puede quitar).` : ''}</p>
        <details class="funnel"><summary>Ver cuánto quita cada filtro</summary><ol>${STEPS.map((s, i) => `<li><span>${esc(s.t)}</span><b>${cntTxt(A.cnt[i])}</b>${i ? `<small>${A.cnt[i - 1].n - A.cnt[i].n ? '−' + (A.cnt[i - 1].n - A.cnt[i].n).toLocaleString('es-ES') : 'no quita nada'}</small>` : ''}</li>`).join('')}</ol></details>` : ''}
      <div class="advf">${dayPickerHTML()}<small>Elige uno o varios días (vacío = próximos días).</small></div>
      <fieldset class="cbtypes"><legend>Ligas (${b.lgs.size ? lgs.filter(x => b.lgs.has(x.k)).length + ' marcadas' : 'ninguna marcada = todas'}) · <button type="button" class="lnk" data-bslnone>Todas</button></legend><div class="cblgs">${lgs.map(x => `<label class="cbt"><input type="checkbox" data-bslg="${esc(x.k)}"${b.lgs.has(x.k) ? ' checked' : ''}> ${esc(x.name)} <small>${x.n}</small></label>`).join('') || '<p class="hint">No hay partidos próximos en los días elegidos.</p>'}</div></fieldset>
      <fieldset class="cbtypes"><legend>Categorías de mercado</legend>${BS_CATS[sp].map(x => `<label class="cbt"><input type="checkbox" data-bscat="${x.id}"${b.cats.has(x.id) ? ' checked' : ''}> ${esc(x.n)}</label>`).join('')}<p class="hint">${esc(NO_DATA[sp] || '')}</p></fieldset>
      <div class="advbox"><b>Perfil «Seguro real»</b><p class="hint">8–12 líneas, 85–96 % ajustado por línea, acierto histórico mínimo 80 %, máximo 2 por partido, fuera las de más de 97 % y solo líneas confirmadas en la casa. Para en la cantidad pedida o al llegar a la probabilidad combinada objetivo.</p>
        <button type="button" class="btn2" data-bsseguro>${b.seguro ? '✓ Perfil Seguro real aplicado' : 'Aplicar perfil Seguro real'}</button>
        ${field('Probabilidad combinada objetivo', opts('bstarget', b.target, [[0, 'Sin objetivo'], [.6, '60 %'], [.5, '50 %'], [.4, '40 %'], [.3, '30 %'], [.25, '25 %'], [.2, '20 %'], [.15, '15 %'], [.1, '10 %']]), 'El armador deja de añadir líneas antes de que el combo baje de este valor.')}</div>
      <div class="advrow">
        ${field('Acierto histórico mínimo', opts('bsminhit', b.minHit, [[0, 'Sin mínimo'], [.6, '60 %'], [.7, '70 %'], [.8, '80 %'], [.9, '90 %']]), 'Cuántas veces salió la línea en los últimos 10 + H2H.', 2)}
        ${field('Muestra mínima (partidos)', opts('bsminn', b.minN, [[0, 'Sin mínimo'], [8, '8'], [10, '10'], [15, '15'], [20, '20 (10 + 10)']]), 'Partidos recientes analizados sumando los dos equipos (muestra 20 = 10 + 10).', 3)}
        ${field('Probabilidad ajustada mínima', opts('bsminp', b.minP, [[0, 'Sin mínimo'], [.6, '60 %'], [.7, '70 %'], [.75, '75 %'], [.8, '80 %'], [.85, '85 %'], [.9, '90 %']]), 'Modelo + H2H + forma, moderado hacia lo normal.', null)}
        ${field('Probabilidad ajustada máxima', opts('bsmaxp', b.maxP, [[1, 'Sin máximo'], [.96, '96 %'], [.95, '95 %'], [.9, '90 %']]), 'Quita líneas que pagan casi nada.', 4)}
        ${field('Líneas muy seguras', `<label class="cbt"><input type="checkbox" id="bssafe"${b.safe ? ' checked' : ''}> Incluir más de 97 %</label>`, 'Por defecto fuera: casi no pagan y engordan el combo.', 5)}
        ${field('Casa', opts('bsbook', UI.cb.book, [['any', 'Cualquier casa'], ['kalshi', 'Kalshi'], ['betplay', 'BetPlay']]), 'Solo líneas que existen en esa casa; con «Cualquier casa», en al menos una.', null)}
        ${field('Solo confirmadas', `<label class="cbt"><input type="checkbox" id="bsconf"${b.onlyConf ? ' checked' : ''}> Solo líneas confirmadas en la casa</label>`, 'Sin marcar también salen las habituales sin confirmar (dice cuáles).', 6)}
        ${field('Líneas excluidas', `<span class="hint">${EXCL.size ? EXCL.size + ' en esta sesión' : 'Ninguna'}</span>`, 'Las que quitaste; se restauran en Mi combo.', 7)}
        ${field('Colchón de valor', opts('bscush', UI.cushion, [[0, '0 % (sin colchón)'], [.02, '2 %'], [.05, '5 % (recomendado)'], [.08, '8 %'], [.1, '10 % (más exigente)']]), 'Margen extra que exiges para decir que una cuota tiene valor (en Mi combo).', null)}
        ${field('Ordenar por', opts('bssort', b.sort, [['fz', 'Fuerza (recomendado)'], ['p', 'Probabilidad ajustada'], ['hit', 'Acierto histórico']]), 'La fuerza combina probabilidad, acuerdo, muestra y racha.', null)}
        ${field('Máximo de resultados', opts('bsmax', b.max, [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [100, '100'], [1000, 'Todos']]), 'Cuántas tarjetas se muestran en el paso 3.', null)}
        ${field('H2H detallado', `<label class="cbt"><input type="checkbox" id="bsh2"${b.h2open ? ' checked' : ''}> Abrir las tablas al pulsar «Ver más»</label>`, 'Muestra partido a partido el H2H y la forma.', null)}
      </div>
      <div class="advbox"><b>Armar combo</b><div class="advrow">
        ${field('Cuántas líneas', `<input type="number" id="bsn" min="2" max="100" value="${b.n}" inputmode="numeric">`, 'De 2 a 100. Nunca se rellena con líneas repetidas, excluidas ni triviales.', null)}
        ${field('Máximo por partido', opts('bsper', b.per, perOpts), 'Hasta 50 líneas del mismo partido (una por mercado).', null)}
        ${field('Tipos de mercado por jugador', opts('bspl', b.plTypes, [[1, '1'], [2, '2'], [3, '3'], [4, '4 (puntos, asistencias, rebotes y triples)']]), 'Cuántos mercados distintos del mismo jugador.', null)}
        ${field('Probabilidad ajustada mínima por línea', opts('bspmin', b.pmin, [[0, 'Sin mínimo'], [.6, '60 %'], [.7, '70 %'], [.75, '75 %'], [.8, '80 %'], [.85, '85 %'], [.9, '90 %']]), 'Solo para el combo.', null)}</div></div>
      <div class="advbox"><b>Selección manual</b><p class="hint">Para añadir una línea que la app no sugiere (sale marcada «sin evidencia suficiente»): abre Mi combo → «Añadir una selección que no está en la app», o pulsa «Añadir» en «Todos los partidos».</p><button type="button" class="btn3" data-bsmanual>Abrir Mi combo</button></div>
    </div></details>`;
  }

  function say(m, bad) { const b = UI.bs; b.msg = m; b.bad = !!bad; const e = $('bsmsg'); if (e) { e.textContent = m; e.classList.toggle('bad', !!bad) } }
  function bsBuild() {
    const b = UI.bs, A = analyze();
    if (!A) { say('Elige el día y qué buscas (pasos 1 y 2) para armar el combo.', true); return }
    if (SLIP.length && !confirm(`Ya tienes un combo con ${SLIP.length} ${SLIP.length === 1 ? 'línea' : 'líneas'}. ¿Reemplazarlo por uno nuevo?`)) return;
    const N = clamp(b.n, 2, 100), PER = clamp(b.per, 1, 50), list = pool(A), legs = [];
    const fam = x => isPl(x[0]) ? 'j|' + plName(x[1]) : ['res', 'dc', 'ml', 'dnb', 'sp'].includes(x[0]) ? 'res' : x[0] === 'btts' ? 'g' : stOf(x[0]);
    let P = 1, stopT = false;
    for (const pass of [0, 1]) {   // 1.ª pasada: sin repetir la misma estadística en un partido (p. ej. córners totales + córners de un equipo)
      for (const it of list) {
        if (legs.length >= N || stopT) break;
        const c = { f: it.f, x: it.x, extra: { gen: 'stats', adj: r3(it.a.p) } }, k = keyOf(it.f);
        if (!canAdd(c, legs, PER)) continue;
        if (pass === 0 && legs.some(l => l.k === k && fam([l.fa, l.s]) === fam(it.x))) continue;
        if (isPl(it.x[0]) && legs.filter(l => l.k === k && isPl(l.fa) && plName(l.s) === plName(it.x[1])).length >= b.plTypes) continue;
        if (b.target && legs.length >= 2 && P * it.a.p < b.target) { stopT = true; break }
        legs.push(legFromCand(c)); P *= it.a.p;
      }
    }
    if (!legs.length) { say('No hay líneas que cumplan esos filtros (ni de la casa elegida). Prueba otro objetivo o más días.', true); return }
    SLIP = legs; UI.repMsg = ''; UI.slipSort = 'group'; UI.cb.msg = '';
    const nm = new Set(legs.map(l => l.k)).size;
    let m = `Combo de ${legs.length} ${legs.length === 1 ? 'línea' : 'líneas'} en ${nm} ${nm === 1 ? 'partido' : 'partidos'}. Probabilidad combinada (ajustada): ${pctP(P)} · cuota justa ${fairF(P)}.`;
    if (stopT) m = `Se paró en ${legs.length} líneas para no bajar de la probabilidad combinada objetivo (${pctP(b.target)}). ` + m;
    else if (legs.length < N) {
      const byM = new Map(); for (const it of list) { const k = keyOf(it.f); if (!byM.has(k)) byM.set(k, new Set()); byM.get(k).add(famKeyG(it.x[0], it.x[1], it.x[2])) }
      const cap = [...byM.values()].reduce((a, s) => a + Math.min(PER, s.size), 0), lim = limiter(A);
      m = `Pediste ${N}; salen ${legs.length}. Lo que limita: ${byM.size} ${byM.size === 1 ? 'partido' : 'partidos'} con líneas válidas y máximo ${PER} por partido, una línea por mercado (como mucho ${cap})${UI.cb.book !== 'any' ? `, solo mercados combinables en ${houseName()}` : ''}, sin líneas que se contradicen${lim.worst ? ` y el filtro «${STEPS[lim.worst.i].t}»` : ''}. No se rellena con repetidas, excluidas ni triviales. ` + m;
    }
    if (b.seguro && N > 12) {
      const ps = list.slice(0, N).map(i => i.a.p), est = ps.reduce((a, p) => a * p, 1);
      m += ` Ojo: con 85–96 % por línea, ${N} líneas dejan la combinada en ≈ ${pctP(est)}. Llegar a 20–30 líneas solo es posible bajando la probabilidad por línea o añadiendo líneas triviales, y la app no lo hace sola.`;
    }
    say(m, legs.length < N && !stopT);
    saveSlip(); UI.slipOpen = true; paintSlip(); renderStats();
  }

  function applyGoal(id) {
    const b = UI.bs, g = (GOALS[tab] || []).find(x => x.id === id); if (!g) return;
    Object.assign(b, { goal: id, minHit: 0, minN: 0, minP: 0, maxP: 1, safe: false, onlyConf: false, seguro: false, per: 1, target: 0, msg: '', bad: false, open: new Set() });
    b.cats = new Set(g.cats === 'all' ? BS_CATS[tab].map(c => c.id) : g.cats); b.lgs = new Set();
    if (g.days === '01') { UI.days = new Set([dayPlus(0), dayPlus(1)]); document.querySelectorAll('.daypick').forEach(el => { el.outerHTML = dayPickerHTML() }) }
    if (g.lg) b.lgs = new Set(sportLeagues(tab).filter(c => g.lg.test(c.name)).map(c => c.k));
    if (g.seguro) seguro(); else b.n = g.combo || 3;
    renderStats();
    if (g.combo) bsBuild();
  }
  function seguro() { Object.assign(UI.bs, { seguro: true, n: 10, minHit: .8, minP: .85, maxP: .96, per: 2, safe: false, onlyConf: true }) }

  /* ---------- API para el resto de la app ---------- */
  window.EV = {
    ready: loadStats, loaded: () => !!STATS, failed: () => !STATS && !!loadErr, get: getA, ok: evOk, short: shortTxt, leg: legEv, legDetail, form: formSection,
    reload() { STATS = null; MEMO.clear(); return loadStats() }
  };

  /* ---------- eventos ---------- */
  const repaint = () => { const y = scrollY; renderStats(); scrollTo(0, y) };
  document.addEventListener('change', e => {
    if (UI.view !== 'stats') return; const t = e.target, b = UI.bs;
    if (t.dataset.bslg) t.checked ? b.lgs.add(t.dataset.bslg) : b.lgs.delete(t.dataset.bslg);
    else if (t.dataset.bscat) { t.checked ? b.cats.add(t.dataset.bscat) : b.cats.delete(t.dataset.bscat); b.goal = b.goal || 'custom' }
    else if (t.id === 'bsminhit') { b.minHit = +t.value; b.seguro = false } else if (t.id === 'bsminn') b.minN = +t.value;
    else if (t.id === 'bsminp') { b.minP = +t.value; b.seguro = false } else if (t.id === 'bsmaxp') { b.maxP = +t.value; b.seguro = false }
    else if (t.id === 'bsmax') b.max = +t.value; else if (t.id === 'bssafe') b.safe = t.checked; else if (t.id === 'bsconf') b.onlyConf = t.checked;
    else if (t.id === 'bssort') b.sort = t.value; else if (t.id === 'bsh2') b.h2open = t.checked;
    else if (t.id === 'bsbook') { UI.cb.book = t.value; paintSlip() }
    else if (t.id === 'bscush') { UI.cushion = +t.value; try { localStorage.setItem('pizarra-cushion', UI.cushion) } catch (_) { } paintSlip(); return }
    else if (t.id === 'bstarget') { b.target = +t.value; return }
    else if (t.id === 'bsper') { b.per = +t.value; b.seguro = false; return } else if (t.id === 'bspmin') { b.pmin = +t.value; return } else if (t.id === 'bspl') { b.plTypes = +t.value; return }
    else if (t.id === 'bsn') { b.n = Math.max(2, Math.min(100, +t.value || 3)); t.value = b.n; const bt = document.querySelector('[data-bsbuild]'); if (bt) bt.textContent = `Armar combo de ${b.n} líneas`; return }
    else return;
    repaint();
  });
  document.addEventListener('toggle', e => { if (e.target.id === 'bsadv') UI.bs.adv = e.target.open }, true);
  document.addEventListener('click', e => {
    if (UI.view !== 'stats') return; const b = UI.bs;
    const o = e.target.closest('[data-bso]'); if (o) { const k = o.dataset.bso; b.open.has(k) ? b.open.delete(k) : b.open.add(k); repaint(); return }
    const ad = e.target.closest('[data-bsadd]'); if (ad) {
      const g = (UI._bsAll || [])[+ad.dataset.bsadd]; if (!g) return; const it = g.best;
      const id = legKey(keyOf(it.f), it.x[0], it.x[1], it.x[2]), i = SLIP.findIndex(l => l.id === id);
      if (i >= 0) SLIP.splice(i, 1); else SLIP.push(legFromCand({ f: it.f, x: it.x, extra: { gen: 'stats', adj: r3(it.a.p) } }));
      b.msg = ''; UI.cb.msg = ''; UI.repMsg = '';
      saveSlip(); paintSlip(); repaint(); return
    }
    const gl = e.target.closest('[data-bsgoal]'); if (gl) { if (!UI.days.size) { say('Elige primero el día (paso 1).', true); return } applyGoal(gl.dataset.bsgoal); return }
    if (e.target.closest('[data-bsseguro]')) { seguro(); b.goal = b.goal || 'seguro'; if (!b.cats.size) b.cats = new Set(BS_CATS[tab].map(c => c.id)); repaint(); return }
    if (e.target.closest('[data-bslnone]')) { b.lgs = new Set(); repaint(); return }
    if (e.target.closest('[data-bsmanual]')) { UI.slipOpen = true; paintSlip(); const m = document.querySelector('#slip details.manual'); if (m) { m.open = true; m.scrollIntoView({ block: 'center' }) } return }
    if (e.target.closest('[data-bsbuild]')) { bsBuild(); return }
  });
  loadStats();
})();
