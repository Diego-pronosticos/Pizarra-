#!/usr/bin/env python3
"""Descarga resultados y calendario de ESPN, ajusta ratings por equipo y genera data.json
con todos los mercados de cada partido de los próximos días, más una prueba histórica (backtest).

Uso:  python3 build.py            (escribe data.json junto a este archivo)
"""
import json, os, math, datetime as dt, urllib.request, concurrent.futures as cf, collections, re, sys, time, gzip

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'cache')
BASE = 'https://site.api.espn.com/apis/site/v2/sports/'
AHEAD = 14  # días hacia delante
VENUE = os.environ.get('VENUE', '0') == '1'   # local/visitante por separado: probado, no mejora (se deja apagado)
XGP = os.environ.get('XGP', '1') == '1'       # goles esperados aproximados con los tiros
ONLY = os.environ.get('ONLY', '')             # p. ej. ONLY=futbol para pruebas

SOURCES = {
    'futbol': dict(path='soccer/all', q='limit=1000', back=150, kind='soccer', label='Fútbol'),
    'nfl':    dict(path='football/nfl', q='limit=1000', back=110, kind='pts', label='NFL', sport='nfl', minN=4),
    'ncaaf':  dict(path='football/college-football', q='groups=80&limit=1000', back=110, kind='pts', label='NCAA Football', sport='nfl', minN=4, k=4.0),
    'nba':    dict(path='basketball/nba', q='limit=1000', back=60, kind='pts', label='NBA', sport='nba', minN=5, players=True),
    'ncaab':  dict(path='basketball/mens-college-basketball', q='groups=50&limit=1000', back=45, kind='pts', label='NCAA Basketball', sport='nba', minN=4, k=4.0),
}

TODAY = dt.datetime.now(dt.timezone.utc).date()

ES = {'esp.1': 'LaLiga (España)', 'esp.2': 'LaLiga Hypermotion (España)', 'esp.copa_del_rey': 'Copa del Rey',
      'eng.1': 'Premier League (Inglaterra)', 'eng.2': 'Championship (Inglaterra)', 'eng.fa': 'FA Cup', 'eng.league_cup': 'Carabao Cup',
      'ita.1': 'Serie A (Italia)', 'ger.1': 'Bundesliga (Alemania)', 'fra.1': 'Ligue 1 (Francia)', 'por.1': 'Liga Portugal',
      'ned.1': 'Eredivisie (Países Bajos)', 'uefa.champions': 'Champions League', 'uefa.europa': 'Europa League',
      'uefa.europa.conf': 'Conference League', 'mex.1': 'Liga MX (México)', 'arg.1': 'Liga Profesional (Argentina)',
      'bra.1': 'Brasileirão Serie A', 'usa.1': 'MLS (EE. UU.)', 'conmebol.libertadores': 'Copa Libertadores',
      'conmebol.sudamericana': 'Copa Sudamericana', 'col.1': 'Liga BetPlay (Colombia)', 'chi.1': 'Primera División (Chile)'}
PRIORITY = ['uefa.champions', 'esp.1', 'eng.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.europa', 'uefa.europa.conf', 'por.1', 'ned.1',
            'mex.1', 'arg.1', 'bra.1', 'usa.1', 'conmebol.libertadores', 'conmebol.sudamericana', 'col.1', 'esp.2', 'eng.2']
LEAGUES = {}


def load_leagues():
    try:
        with urllib.request.urlopen(BASE.replace('/sports/', '/leagues/dropdown?sport=soccer&limit=1000'), timeout=40) as r:
            for l in json.loads(r.read()).get('leagues', []):
                LEAGUES[l['id']] = (ES.get(l.get('slug'), l.get('name')), l.get('slug', ''))
    except Exception as e:  # noqa
        print('  sin listado de ligas:', e, file=sys.stderr)


def fetch(src, day):
    key = src['path'].replace('/', '_')
    os.makedirs(os.path.join(CACHE, key), exist_ok=True)
    fn = os.path.join(CACHE, key, day.strftime('%Y%m%d') + '.json')
    if os.path.exists(fn) and day < TODAY - dt.timedelta(days=2):
        with open(fn) as f:
            return json.load(f)
    url = f"{BASE}{src['path']}/scoreboard?dates={day.strftime('%Y%m%d')}&{src['q']}"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=40) as r:
                data = json.loads(r.read())
            with open(fn, 'w') as f:
                json.dump(data, f)
            return data
        except Exception as e:  # noqa
            time.sleep(1.5 * (attempt + 1))
    print('  fallo', url, file=sys.stderr)
    return {'events': []}


def fetch_range(src):
    days = [TODAY + dt.timedelta(days=i) for i in range(-src['back'], AHEAD + 1)]
    out = []
    with cf.ThreadPoolExecutor(8) as ex:
        for d in ex.map(lambda d: fetch(src, d), days):
            out.extend(d.get('events', []))
    seen, uniq = set(), []
    for e in out:
        if e['id'] not in seen:
            seen.add(e['id']); uniq.append(e)
    return uniq


def pdate(s):
    return dt.datetime.fromisoformat(s.replace('Z', '+00:00'))


def league_name(slug):
    s = re.sub(r'^\d{4}(-\d{2,4})?-', '', slug or '')
    s = s.replace('-', ' ').strip()
    return s[:1].upper() + s[1:] if s else 'Otras competiciones'


# ---------------------------------------------------------------- parseo
def parse(e, kind):
    c = e['competitions'][0]
    st = e['status']['type']
    comp = {x.get('homeAway'): x for x in c.get('competitors', [])}
    h, a = comp.get('home'), comp.get('away')
    if not h or not a:
        return None
    lid = re.search(r'l:(\d+)', e.get('uid', ''))
    r = dict(id=e['id'], t=pdate(e['date']), h=h['team']['id'], a=a['team']['id'],
             hn=h['team'].get('displayName') or h['team'].get('name'),
             an=a['team'].get('displayName') or a['team'].get('name'),
             neutral=bool(c.get('neutralSite')), state=st.get('state'), name=st.get('name', ''),
             lid=lid.group(1) if lid else '0')
    for side, x in (('h', h), ('a', a)):
        tm = x['team']
        r[side + 'c'] = tm.get('color') or ''
        r[side + 'c2'] = tm.get('alternateColor') or ''
        r[side + 's'] = (tm.get('abbreviation') or tm.get('shortDisplayName') or '')[:4]
        r[side + 'l'] = tm.get('logo') or ''
    r['lg'] = LEAGUES.get(r['lid'], (league_name(e.get('season', {}).get('slug')), ''))[0]
    if st.get('completed'):
        try:
            r['x'] = {'g': (int(h.get('score')), int(a.get('score')))}
        except (TypeError, ValueError):
            return None
        if kind == 'soccer':
            if any(k in r['name'] for k in ('AET', 'PEN', 'OT', 'ABANDON')):
                r['skip'] = True  # prórroga o penaltis: no entrena el modelo
            sh = {s['name']: s.get('displayValue') for s in h.get('statistics', [])}
            sa = {s['name']: s.get('displayValue') for s in a.get('statistics', [])}
            def num(d, k):
                try: return float(d.get(k))
                except (TypeError, ValueError): return None
            ch, ca = num(sh, 'wonCorners'), num(sa, 'wonCorners')
            th, ta = num(sh, 'totalShots'), num(sa, 'totalShots')
            if None not in (ch, ca, th, ta) and (ch + ca + th + ta) > 0:
                r['x']['c'] = (ch, ca)
                r['x']['sh'] = (th, ta)
                if num(sh, 'shotsOnTarget') is not None and num(sa, 'shotsOnTarget') is not None:
                    r['x']['s'] = (num(sh, 'shotsOnTarget'), num(sa, 'shotsOnTarget'))
                if num(sh, 'foulsCommitted') is not None and num(sa, 'foulsCommitted') is not None and num(sh, 'foulsCommitted') + num(sa, 'foulsCommitted') > 0:
                    r['x']['f'] = (num(sh, 'foulsCommitted'), num(sa, 'foulsCommitted'))
            det = c.get('details') or []
            if det:
                kh = sum(1 for d in det if (d.get('yellowCard') or d.get('redCard')) and d.get('team', {}).get('id') == r['h'])
                ka = sum(1 for d in det if (d.get('yellowCard') or d.get('redCard')) and d.get('team', {}).get('id') == r['a'])
                r['x']['k'] = (kh, ka)
                sc = []
                for d in det:
                    if d.get('scoringPlay') and not d.get('ownGoal') and not d.get('shootout'):
                        ath = d.get('athletesInvolved') or []
                        if ath:
                            sc.append((ath[0].get('displayName'), d.get('team', {}).get('id')))
                r['scorers'] = sc
    return r


# ---------------------------------------------------------------- modelos
HALF = float(os.environ.get("HALF", "120"))  # memoria del modelo en días (probado: 120 mejor que 40 o 75)


def weight(t, ref, half=None):
    half = half or HALF
    age = (ref - t).total_seconds() / 86400
    return 0.5 ** (age / half)


def fit_mult(rows, stat, ref, k=3.0, iters=30):
    """Modelo multiplicativo (tipo Poisson): mu_home = baseH * A_h * D_a ; mu_away = baseA * A_a * D_h"""
    M = [(r['h'], r['a'], r['x'][stat][0], r['x'][stat][1], weight(r['t'], ref), r['neutral'])
         for r in rows if stat in r.get('x', {}) and not r.get('skip') and r['t'] < ref]
    if not M:
        return None
    A, D, n = collections.defaultdict(lambda: 1.0), collections.defaultdict(lambda: 1.0), collections.Counter()
    for h, a, *_ in M:
        n[h] += 1; n[a] += 1
    tot = sum(w * (xh + xa) for h, a, xh, xa, w, _ in M) / (2 * sum(w for *_, w, _ in M))
    bH = bA = tot
    for _ in range(iters):
        nh = sum(w * xh for h, a, xh, xa, w, nt in M if not nt); dh = sum(w * A[h] * D[a] for h, a, xh, xa, w, nt in M if not nt)
        na = sum(w * xa for h, a, xh, xa, w, nt in M if not nt); da = sum(w * A[a] * D[h] for h, a, xh, xa, w, nt in M if not nt)
        bH, bA = nh / dh, na / da
        bN = (bH + bA) / 2
        num = collections.defaultdict(float); den = collections.defaultdict(float)
        for h, a, xh, xa, w, nt in M:
            eh, ea = (bN, bN) if nt else (bH, bA)
            num[h] += w * xh; den[h] += w * eh * D[a]
            num[a] += w * xa; den[a] += w * ea * D[h]
        for t in num:
            A[t] = (num[t] + k * tot) / (den[t] + k * tot)
        num = collections.defaultdict(float); den = collections.defaultdict(float)
        for h, a, xh, xa, w, nt in M:
            eh, ea = (bN, bN) if nt else (bH, bA)
            num[a] += w * xh; den[a] += w * eh * A[h]
            num[h] += w * xa; den[h] += w * ea * A[a]
        for t in num:
            D[t] = (num[t] + k * tot) / (den[t] + k * tot)
    m = dict(A=dict(A), D=dict(D), n=dict(n), bH=bH, bA=bA)
    if VENUE:
        # cuánto rinde cada equipo de local y de visitante respecto a su nivel general (con contracción)
        acc = {key: (collections.defaultdict(float), collections.defaultdict(float)) for key in ('HA', 'HD', 'AA', 'AD')}
        for h, a, xh, xa, w, nt in M:
            if nt:
                continue
            mh, ma = predict_mult(m, h, a, nt)
            for key, t, x, mu in (('HA', h, xh, mh), ('AD', a, xh, mh), ('AA', a, xa, ma), ('HD', h, xa, ma)):
                acc[key][0][t] += w * x; acc[key][1][t] += w * mu
        kv = float(os.environ.get("KV", "25")) * tot
        for key, (nu, de) in acc.items():
            m[key] = {t: (nu[t] + kv) / (de[t] + kv) for t in nu}
    # sobredispersión (binomial negativa): Var = mu + mu^2 / r
    s1 = s2 = t1 = t2 = 0.0
    dr = dp = 0.0
    for h, a, xh, xa, w, nt in M:
        mh, ma = predict_mult(m, h, a, nt)
        s1 += (xh - mh) ** 2 - mh + (xa - ma) ** 2 - ma; s2 += mh * mh + ma * ma
        mt = mh + ma; t1 += (xh + xa - mt) ** 2 - mt; t2 += mt * mt
        if stat == 'g':
            dr += 1 if xh == xa else 0
            dp += sum(pois(i, mh) * pois(i, ma) for i in range(11))
    infl = 1.5 if stat in ('c', 's') else 1.0
    m['inv_r'] = infl * max(s1 / s2, 0.002) if s2 else 0.002
    m['inv_rt'] = infl * max(t1 / t2, 0.002) if t2 else 0.002
    if stat == 'g':
        m['draw'] = min(max(dr / dp, 0.9), 1.3) if dp else 1.0
    return m


def predict_mult(m, h, a, neutral):
    bN = (m['bH'] + m['bA']) / 2
    bh, ba = (bN, bN) if neutral else (m['bH'], m['bA'])
    mh = bh * m['A'].get(h, 1) * m['D'].get(a, 1)
    ma = ba * m['A'].get(a, 1) * m['D'].get(h, 1)
    if not neutral and 'HA' in m:
        mh *= m['HA'].get(h, 1) * m['AD'].get(a, 1)
        ma *= m['AA'].get(a, 1) * m['HD'].get(h, 1)
    return mh, ma


def fit_add(rows, ref, k=2.0, iters=40):
    """Modelo aditivo de puntos: pts_h = mu + hfa/2 + O_h - D_a"""
    M = [(r['h'], r['a'], r['x']['g'][0], r['x']['g'][1], weight(r['t'], ref, 45), r['neutral'])
         for r in rows if 'x' in r and r['t'] < ref]
    if not M:
        return None
    W = sum(m[4] for m in M)
    mu = sum(w * (xh + xa) for _, _, xh, xa, w, _ in M) / (2 * W)
    O, D, n = collections.defaultdict(float), collections.defaultdict(float), collections.Counter()
    for h, a, *_ in M:
        n[h] += 1; n[a] += 1
    hfa = 0.0
    for _ in range(iters):
        sn = sum(w * ((xh - xa) - (O[h] - D[a] - O[a] + D[h])) for h, a, xh, xa, w, nt in M if not nt)
        sd = sum(w for *_, w, nt in M if not nt)
        hfa = sn / sd if sd else 0
        mu = sum(w * (xh + xa - (O[h] - D[a] + O[a] - D[h])) for h, a, xh, xa, w, nt in M) / (2 * W)
        num = collections.defaultdict(float); den = collections.defaultdict(float)
        for h, a, xh, xa, w, nt in M:
            ha = 0 if nt else hfa / 2
            num[h] += w * (xh - mu - ha + D[a]); den[h] += w
            num[a] += w * (xa - mu + ha + D[h]); den[a] += w
        for t in num:
            O[t] = num[t] / (den[t] + k)
        num = collections.defaultdict(float); den = collections.defaultdict(float)
        for h, a, xh, xa, w, nt in M:
            ha = 0 if nt else hfa / 2
            num[a] += w * (mu + ha + O[h] - xh); den[a] += w
            num[h] += w * (mu - ha + O[a] - xa); den[h] += w
        for t in num:
            D[t] = num[t] / (den[t] + k)
    m = dict(O=dict(O), D=dict(D), n=dict(n), mu=mu, hfa=hfa)
    rm = rt = rp = ww = 0.0
    for h, a, xh, xa, w, nt in M:
        ph, pa = predict_add(m, h, a, nt)
        rm += w * ((xh - xa) - (ph - pa)) ** 2; rt += w * ((xh + xa) - (ph + pa)) ** 2
        rp += w * ((xh - ph) ** 2 + (xa - pa) ** 2) / 2; ww += w
    infl = 1.15  # el error dentro de la muestra subestima el error real (comprobado en el backtest)
    m['sdm'], m['sdt'], m['sdp'] = infl * math.sqrt(rm / ww), infl * math.sqrt(rt / ww), infl * math.sqrt(rp / ww)
    return m


def predict_add(m, h, a, neutral):
    ha = 0 if neutral else m['hfa'] / 2
    return (m['mu'] + ha + m['O'].get(h, 0) - m['D'].get(a, 0), m['mu'] - ha + m['O'].get(a, 0) - m['D'].get(h, 0))


# ---------------------------------------------------------------- distribuciones
def pois(k, l):
    return math.exp(-l + k * math.log(l) - math.lgamma(k + 1)) if l > 0 else (1.0 if k == 0 else 0.0)


def nb_cdf(kmax, mu, inv_r):
    if inv_r < 0.003:
        return sum(pois(i, mu) for i in range(int(kmax) + 1))
    r = 1 / inv_r; p = r / (r + mu); s = 0.0
    for i in range(int(kmax) + 1):
        s += math.exp(math.lgamma(i + r) - math.lgamma(r) - math.lgamma(i + 1) + r * math.log(p) + i * math.log(1 - p))
    return min(s, 1.0)


def phi(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def ou(out, fam, line_set, cdf):
    for L in line_set:
        pu = cdf(math.floor(L))
        out.append([fam, 'O', L, 1 - pu]); out.append([fam, 'U', L, pu])


def halves(lo, hi):
    return [x + 0.5 for x in range(int(lo), int(hi))]


# ---------------------------------------------------------------- mercados
def soccer_markets(models, h, a, neutral, minN=5):
    mg = models['g']
    if not mg or mg['n'].get(h, 0) < minN or mg['n'].get(a, 0) < minN:
        return None
    lh, la = predict_mult(mg, h, a, neutral)
    N = 10
    P = [[pois(i, lh) * pois(j, la) * (mg['draw'] if i == j else 1) for j in range(N + 1)] for i in range(N + 1)]
    z = sum(map(sum, P)); P = [[x / z for x in row] for row in P]
    pH = sum(P[i][j] for i in range(N + 1) for j in range(N + 1) if i > j)
    pD = sum(P[i][i] for i in range(N + 1)); pA = 1 - pH - pD
    out = [['res', 'H', None, pH], ['res', 'D', None, pD], ['res', 'A', None, pA],
           ['dc', '1X', None, pH + pD], ['dc', 'X2', None, pA + pD], ['dc', '12', None, pH + pA],
           ['dnb', 'H', None, pH / (pH + pA)], ['dnb', 'A', None, pA / (pH + pA)]]
    tot = collections.defaultdict(float); gh = collections.defaultdict(float); ga = collections.defaultdict(float)
    for i in range(N + 1):
        for j in range(N + 1):
            tot[i + j] += P[i][j]; gh[i] += P[i][j]; ga[j] += P[i][j]
    cum = lambda d: (lambda k: sum(v for x, v in d.items() if x <= k))
    ou(out, 'g', halves(0, 6), cum(tot)); ou(out, 'gh', halves(0, 4), cum(gh)); ou(out, 'ga', halves(0, 4), cum(ga))
    btts = sum(P[i][j] for i in range(1, N + 1) for j in range(1, N + 1))
    out += [['btts', 'Y', None, btts], ['btts', 'N', None, 1 - btts]]
    proj = {'g': [lh, la]}
    spec = {'c': (halves(4, 15), halves(1, 9)), 'k': (halves(0, 8), halves(0, 5)),
            's': (halves(3, 14), halves(1, 8)), 'f': (halves(14, 34), halves(6, 19))}
    for st, (tl, il) in spec.items():
        m = models.get(st)
        if not m or m['n'].get(h, 0) < minN or m['n'].get(a, 0) < minN:
            continue
        mh, ma = predict_mult(m, h, a, neutral)
        proj[st] = [mh, ma]
        ou(out, st, tl, lambda k, mu=mh + ma, r=m['inv_rt']: nb_cdf(k, mu, r))
        ou(out, st + 'h', il, lambda k, mu=mh, r=m['inv_r']: nb_cdf(k, mu, r))
        ou(out, st + 'a', il, lambda k, mu=ma, r=m['inv_r']: nb_cdf(k, mu, r))
    pl = []
    for side, tid, lam in (('h', h, lh), ('a', a, la)):
        sh = models['scorers'].get(tid, {})
        tg = models['teamgoals'].get(tid, 0)
        if tg <= 0:
            continue
        for name, g in sorted(sh.items(), key=lambda x: -x[1])[:4]:
            if g < 1.5:
                continue
            p = 1 - math.exp(-lam * g / tg)
            out.append(['sc', side, name, p])
    return out, proj


def pts_markets(m, h, a, neutral, minN):
    if not m or m['n'].get(h, 0) < minN or m['n'].get(a, 0) < minN:
        return None
    ph, pa = predict_add(m, h, a, neutral)
    mg, T = ph - pa, ph + pa
    pH = phi(mg / m['sdm'])
    out = [['ml', 'H', None, pH], ['ml', 'A', None, 1 - pH]]
    c = round(mg)
    for L in [x + 0.5 for x in range(c - 25, c + 25)]:
        p = 1 - phi((L - mg) / m['sdm'])   # local gana por más de L
        out.append(['sp', 'H', L, p]); out.append(['sp', 'A', -L, 1 - p])
    for fam, mu, sd in (('t', T, m['sdt']), ('th', ph, m['sdp']), ('ta', pa, m['sdp'])):
        c = round(mu)
        for L in [x + 0.5 for x in range(c - 30, c + 30)]:
            pu = phi((L - mu) / sd)
            out.append([fam, 'O', L, 1 - pu]); out.append([fam, 'U', L, pu])
    return out, {'pts': [ph, pa]}


def xg_proxy(rows, ref):
    """Ajusta goles ≈ a·tiros a puerta + b·tiros fuera y guarda en x['gb'] la mezcla 50/50 con los goles reales."""
    sxx = sxy = syy = sx1 = sy1 = 0.0
    for r in rows:
        x = r.get('x', {})
        if r['t'] >= ref or 's' not in x or 'sh' not in x:
            continue
        for i in (0, 1):
            on, off, g = x['s'][i], max(x['sh'][i] - x['s'][i], 0), x['g'][i]
            sxx += on * on; sxy += on * off; syy += off * off; sx1 += on * g; sy1 += off * g
    det = sxx * syy - sxy * sxy
    a, b = ((sx1 * syy - sy1 * sxy) / det, (sy1 * sxx - sx1 * sxy) / det) if det else (0.3, 0.03)
    for r in rows:
        x = r.get('x')
        if not x or 'g' not in x:
            continue
        if 's' in x and 'sh' in x:
            px = [a * x['s'][i] + b * max(x['sh'][i] - x['s'][i], 0) for i in (0, 1)]
            x['gb'] = (0.5 * x['g'][0] + 0.5 * px[0], 0.5 * x['g'][1] + 0.5 * px[1])
        else:
            x['gb'] = x['g']
    return a, b


def draw_factor(m, rows, ref):
    dr = dp = 0.0
    for r in rows:
        if 'x' not in r or r.get('skip') or r['t'] >= ref or (ref - r['t']).days > 150:
            continue
        mh, ma = predict_mult(m, r['h'], r['a'], r['neutral'])
        dr += 1 if r['x']['g'][0] == r['x']['g'][1] else 0
        dp += sum(pois(i, mh) * pois(i, ma) for i in range(11))
    return min(max(dr / dp, 0.9), 1.3) if dp else 1.0


def soccer_models(rows, ref):
    models = {st: fit_mult(rows, st, ref) for st in ('c', 'k', 's', 'f')}
    if XGP:
        xg_proxy(rows, ref)
        models['g'] = fit_mult(rows, 'gb', ref)
        if models['g']:
            models['g']['draw'] = draw_factor(models['g'], rows, ref)
    else:
        models['g'] = fit_mult(rows, 'g', ref)
    sc = collections.defaultdict(lambda: collections.defaultdict(float)); tg = collections.defaultdict(float)
    for r in rows:
        if 'x' not in r or r['t'] >= ref or (ref - r['t']).days > 120 or 'scorers' not in r:
            continue
        w = weight(r['t'], ref, 60)
        tg[r['h']] += w * r['x']['g'][0]; tg[r['a']] += w * r['x']['g'][1]
        for name, tid in r['scorers']:
            if name and tid in (r['h'], r['a']):
                sc[tid][name] += w
    models['scorers'] = sc; models['teamgoals'] = tg
    return models


# ---------------------------------------------------------------- selección y liquidación
# niveles de riesgo (rango de probabilidad) + umbrales mínimos para el modo personalizado
PROFILES = [(0.75, 1.0), (0.55, 0.75), (0.25, 0.55)]            # segura · media · arriesgada
BANDS = [(0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 0.9), (0.9, 1.0)]  # calibración: lo que dice el modelo vs lo que salió
RANGES = PROFILES + BANDS + [(t / 100, 1.0) for t in range(20, 100, 5)]
rkey = lambda lo, hi: f'{lo:.2f}-{hi:.2f}'


def picks(markets, lo, hi=1.0):
    """Por cada mercado/lado, la línea más exigente cuya probabilidad cae en [lo, hi)."""
    best = {}
    for fam, side, line, p in markets:
        if p < lo or (hi < 1.0 and p >= hi):
            continue
        key = (fam, side) if isinstance(line, (int, float)) and fam != 'sc' else (fam, side, line)
        if key not in best or p < best[key][3]:
            best[key] = [fam, side, line, p]
    return list(best.values())


def settle(fam, side, line, r):
    x = r.get('x', {})
    base = fam[:-1] if fam[-1] in 'ha' and fam not in ('dnb',) and len(fam) == 2 else fam
    if fam in ('res', 'dc', 'dnb', 'btts', 'ml', 'sp'):
        gh, ga = x['g']
        if fam == 'res': return {'H': gh > ga, 'D': gh == ga, 'A': gh < ga}[side]
        if fam == 'dc': return {'1X': gh >= ga, 'X2': gh <= ga, '12': gh != ga}[side]
        if fam == 'dnb': return None if gh == ga else (gh > ga) == (side == 'H')
        if fam == 'btts': return (gh > 0 and ga > 0) == (side == 'Y')
        if fam == 'ml': return (gh > ga) == (side == 'H')
        if fam == 'sp': return (gh - ga > line) if side == 'H' else (ga - gh > line)
    if fam == 'pp':
        d, name = side.split('|', 1)
        v = r.get('pp', {}).get(name)
        return None if v is None else (v > line if d == 'O' else v < line)
    if fam in PSTATS:
        d, name = side.split('|', 1)
        v = r.get('pst', {}).get(name, {}).get(fam)
        return None if v is None else (v > line if d == 'O' else v < line)
    if fam == 'sc':
        return any(n == line and t == (r['h'] if side == 'h' else r['a']) for n, t in r.get('scorers', []))
    stat = {'g': 'g', 'c': 'c', 'k': 'k', 's': 's', 'f': 'f', 't': 'g'}.get(base, base)
    if stat not in x:
        return None
    vh, va = x[stat]
    v = vh + va if len(fam) == 1 else (vh if fam[-1] == 'h' else va)
    return v > line if side == 'O' else v < line


GROUP = {'res': 'Resultado', 'dc': 'Resultado', 'dnb': 'Resultado', 'ml': 'Ganador', 'sp': 'Hándicap',
         'g': 'Goles', 'gh': 'Goles', 'ga': 'Goles', 'btts': 'Goles', 'c': 'Córners', 'ch': 'Córners', 'ca': 'Córners',
         'k': 'Tarjetas', 'kh': 'Tarjetas', 'ka': 'Tarjetas', 's': 'Tiros a puerta', 'sh': 'Tiros a puerta', 'sa': 'Tiros a puerta',
         'f': 'Faltas', 'fh': 'Faltas', 'fa': 'Faltas', 'sc': 'Goleadores', 't': 'Puntos totales', 'th': 'Puntos por equipo', 'ta': 'Puntos por equipo',
         'pp': 'Puntos por jugador', 'pa': 'Asistencias por jugador', 'p3': 'Triples por jugador', 'pr': 'Rebotes por jugador'}


def backtest(rows, kind, src, weeks=4):
    res = {rkey(lo, hi): collections.defaultdict(lambda: [0, 0, 0.0]) for lo, hi in RANGES}
    ll = [0.0, 0]  # log-loss del resultado (1X2 o ganador): cuanto más bajo, mejor
    start = dt.datetime.combine(TODAY, dt.time(), dt.timezone.utc) - dt.timedelta(days=7 * weeks)
    for wk in range(weeks):
        ref = start + dt.timedelta(days=7 * wk)
        end = ref + dt.timedelta(days=7)
        block = [r for r in rows if 'x' in r and not r.get('skip') and ref <= r['t'] < end]
        if kind == 'soccer':
            models = soccer_models(rows, ref)
            mk = lambda r: soccer_markets(models, r['h'], r['a'], r['neutral'])
        else:
            m = fit_add(rows, ref, src.get('k', 2.0))
            mk = lambda r: pts_markets(m, r['h'], r['a'], r['neutral'], src['minN'])
        for r in block:
            got = mk(r)
            if not got:
                continue
            if src.get('_logs') is not None:   # puntos por jugador con lo que se sabía antes de la semana
                got = (got[0] + player_markets(src['_logs'], ref, m, r['h'], r['a'], r['neutral'])[0], got[1])
            gh, ga = r['x']['g']
            if kind == 'soccer':
                side = 'H' if gh > ga else 'A' if gh < ga else 'D'
                pr = next((p for f, s_, l, p in got[0] if f == 'res' and s_ == side), None)
            else:
                pr = next((p for f, s_, l, p in got[0] if f == 'ml' and s_ == ('H' if gh > ga else 'A')), None) if gh != ga else None
            if pr:
                ll[0] += -math.log(max(pr, 1e-6)); ll[1] += 1
            for lo, hi in RANGES:
                for fam, side, line, p in picks(got[0], lo, hi):
                    ok = settle(fam, side, line, r)
                    if ok is None:
                        continue
                    c = res[rkey(lo, hi)][GROUP[fam]]
                    c[0] += 1; c[1] += int(ok); c[2] += p
        print(f'    semana {wk + 1}/{weeks}: {len(block)} partidos', file=sys.stderr)
    print(f'    LOGLOSS {kind}: {ll[0] / max(ll[1], 1):.4f} en {ll[1]} partidos (VENUE={VENUE} XGP={XGP})', file=sys.stderr)
    return {t: {g: [n, h, round(sp, 2)] for g, (n, h, sp) in v.items()} for t, v in res.items()}


# ---------------------------------------------------------------- puntos por jugador (NBA)
def fetch_summary(path, eid):
    d = os.path.join(CACHE, 'summ_' + path.replace('/', '_'))
    os.makedirs(d, exist_ok=True)
    fn = os.path.join(d, f'{eid}.json')
    if os.path.exists(fn):
        with open(fn) as f:
            return json.load(f)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(f'{BASE}{path}/summary?event={eid}', timeout=40) as r:
                data = json.loads(r.read())
            slim = {'boxscore': {'players': (data.get('boxscore') or {}).get('players', [])}}
            with open(fn, 'w') as f:
                json.dump(slim, f)
            return slim
        except Exception:  # noqa
            time.sleep(1 + attempt)
    return {}


def player_logs(path, rows):
    """Minutos, puntos, asistencias, rebotes y triples de cada jugador en cada partido jugado (estadísticas del partido de ESPN)."""
    done = [r for r in rows if 'x' in r]
    with cf.ThreadPoolExecutor(8) as ex:
        sums = list(ex.map(lambda r: fetch_summary(path, r['id']), done))
    logs = []
    for r, sm in zip(done, sums):
        pts, pst = {}, {}
        for tb in (sm.get('boxscore') or {}).get('players', []):
            tid = tb.get('team', {}).get('id')
            if tid not in (r['h'], r['a']) or not tb.get('statistics'):
                continue
            st = tb['statistics'][0]; keys = st.get('keys', [])
            if 'minutes' not in keys or 'points' not in keys:
                continue
            im, ip = keys.index('minutes'), keys.index('points')
            ix = {fam: keys.index(k) for fam, k in PSTAT_KEYS.items() if k in keys}
            for a in st.get('athletes', []):
                if a.get('didNotPlay') or not a.get('stats'):
                    continue
                try:
                    mn, pt = float(a['stats'][im]), float(a['stats'][ip])
                except (ValueError, IndexError, TypeError):
                    continue
                if mn <= 0:
                    continue
                ext = {}
                for fam, i in ix.items():
                    try:
                        ext[fam] = float(str(a['stats'][i]).split('-')[0])   # triples: «3-7» -> 3 anotados
                    except (ValueError, IndexError, TypeError):
                        pass
                name = a['athlete']['displayName']
                logs.append((r['t'], tid, name, mn, pt, r['id'], ext))
                pts[name] = pt; pst[name] = ext
        r['pp'] = pts; r['pst'] = pst
    return logs


def fetch_injuries(path):
    """Parte de lesiones de ESPN: nombre del jugador -> estado (Out, Day-To-Day, Questionable...)."""
    try:
        with urllib.request.urlopen(f'{BASE}{path}/injuries', timeout=40) as r:
            data = json.loads(r.read())
    except Exception:  # noqa
        return {}
    out = {}
    for t in data.get('injuries', []):
        for i in t.get('injuries', []):
            n = (i.get('athlete') or {}).get('displayName')
            if n:
                out[n] = i.get('status') or ''
    return out


# mercados de jugador que se cuentan (asistencias, triples, rebotes): clave de ESPN y cuánto les afecta el ritmo previsto del partido
PSTAT_KEYS = {'pa': 'assists', 'p3': 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'pr': 'rebounds'}
PSTATS = {'pa': 0.5, 'p3': 0.5, 'pr': 0.0}
PS_VAR = float(os.environ.get('PS_VAR', '1.2'))   # el error real es algo mayor que la dispersión histórica
PS_TOP = float(os.environ.get('PS_TOP', '0.8'))   # calibrado con el backtest
PS_WIN = int(os.environ.get('PS_WIN', '3'))   # líneas alrededor de la proyección (las casas no ofrecen líneas muy alejadas)
PP_SD_INFL = float(os.environ.get('PP_SD', '1.1'))
PP_EPS = float(os.environ.get('PP_EPS', '0.0'))
PP_MIX = float(os.environ.get('PP_MIX', '0.0'))
PP_TOP = float(os.environ.get('PP_TOP', '0.55'))     # peso de los partidos atípicos
PP_WIDE = float(os.environ.get('PP_WIDE', '2.0'))   # cuánto más dispersos son   # probabilidad de una actuación anormalmente corta   # el error real es algo mayor que la dispersión histórica (calibrado con el backtest)


def player_markets(logs, ref, m, h, a, neutral, inj=None):
    """Los 5 jugadores con más minutos de cada equipo: proyección de puntos y líneas más/menos de X,5."""
    if not m:
        return [], [], []
    ph, pa = predict_add(m, h, a, neutral)
    out, info, outs = [], [], []
    for side, tid, proj_team in (('h', h, ph), ('a', a, pa)):
        L = [x for x in logs if x[1] == tid and x[0] < ref]
        if len(L) < 20:
            continue
        by_game = collections.defaultdict(float); byp = collections.defaultdict(list)
        for t, _, name, mn, pt, gid, *ext in L:
            by_game[gid] += pt; byp[name].append((t, mn, pt, ext[0] if ext else {}))
        team_avg = sum(by_game.values()) / len(by_game)
        factor = (proj_team / team_avg) ** 0.85 if team_avg > 0 else 1.0
        cands = []
        for name, gl in byp.items():
            gl.sort()
            if len(gl) < 3 or (ref - gl[-1][0]).days > 21:
                continue
            n = len(gl); mins = sum(g[1] for g in gl) / n; season = sum(g[2] for g in gl) / n
            last = gl[-10:]; last10 = sum(g[2] for g in last) / len(last)
            var = sum((g[2] - season) ** 2 for g in gl) / max(n - 1, 1)
            cands.append((mins, name, season, last10, var, n, gl))
        cands.sort(reverse=True)
        chosen = []
        for c in cands:
            status = (inj or {}).get(c[1], '')
            if status.lower() == 'out':
                outs.append([side, c[1]]); continue
            chosen.append((c, status))
            if len(chosen) == 5:
                break
        for (mins, name, season, last10, var, n, gl), status in chosen:
            proj = (0.5 * season + 0.5 * last10) * factor
            prior = (0.3 * max(proj, 1) + 2.0) ** 2
            sd = PP_SD_INFL * math.sqrt((n * var + 6 * prior) / (n + 6))
            c0 = round(proj)
            for L_ in [x + 0.5 for x in range(c0 - 8, c0 + 8)]:
                if L_ < 0.5:
                    continue
                # pequeño riesgo de que juegue muy poco (lesión, faltas, paliza): el «más de» nunca es casi seguro
                z = (L_ - proj) / sd
                pu = (1 - PP_MIX) * phi(z) + PP_MIX * phi(z / PP_WIDE)   # colas más anchas: noches muy flojas o muy buenas
                po = (1 - pu) * (1 - PP_EPS)
                # por encima del 85% el modelo se pasaba de confiado (backtest): se modera esa zona
                if po > 0.85: po = 0.85 + (po - 0.85) * PP_TOP
                elif po < 0.15: po = 0.15 - (0.15 - po) * PP_TOP
                out.append(['pp', 'O|' + name, L_, po]); out.append(['pp', 'U|' + name, L_, 1 - po])
            # asistencias, triples y rebotes: conteos (binomial negativa), mismos jugadores
            more = {}
            for fam, beta in PSTATS.items():
                vals = [g[3][fam] for g in gl if fam in g[3]]
                if len(vals) < 3:
                    continue
                nn = len(vals); sea = sum(vals) / nn; l10 = sum(vals[-10:]) / len(vals[-10:])
                mu = (0.5 * sea + 0.5 * l10) * (factor ** beta if factor > 0 else 1)
                if mu < 0.3:
                    continue
                v_ = sum((x - sea) ** 2 for x in vals) / max(nn - 1, 1)
                v_ = PS_VAR * (nn * v_ + 6 * mu * 1.1) / (nn + 6)
                inv_r = max(0.0, (v_ - mu) / (mu * mu))
                k0 = round(mu)
                for k in range(max(0, k0 - PS_WIN), k0 + PS_WIN + 1):
                    L_ = k + 0.5
                    po = 1 - nb_cdf(k, mu, inv_r)
                    if po > 0.85: po = 0.85 + (po - 0.85) * PS_TOP
                    elif po < 0.15: po = 0.15 - (0.15 - po) * PS_TOP
                    out.append([fam, 'O|' + name, L_, po]); out.append([fam, 'U|' + name, L_, 1 - po])
                more[fam] = [round(sea, 1), round(l10, 1), round(mu, 1)]
            info.append([side, name, round(season, 1), round(last10, 1), round(mins, 1), round(proj, 1), status, more])
    return out, info, outs


def compact(markets):
    return [[f, s, l, round(p, 3)] for f, s, l, p in markets if 0.2 <= p <= 0.995]


# ---------------------------------------------------------------- escudos
TABS = {'futbol': ['futbol'], 'americano': ['nfl', 'ncaaf'], 'baloncesto': ['nba', 'ncaab']}
CELL = 80


def fetch_logo(url):
    import hashlib
    os.makedirs(os.path.join(CACHE, 'logos'), exist_ok=True)
    fn = os.path.join(CACHE, 'logos', hashlib.md5(url.encode()).hexdigest() + '.png')
    if os.path.exists(fn):
        return fn if os.path.getsize(fn) > 0 else None
    m = re.match(r'https://a\.espncdn\.com(/i/.+\.png)$', url)
    src = f'https://a.espncdn.com/combiner/i?img={m.group(1)}&h={CELL * 2}&w={CELL * 2}' if m else url
    for attempt in range(3):
        try:
            with urllib.request.urlopen(src, timeout=30) as r:
                data = r.read()
            with open(fn, 'wb') as f:
                f.write(data)
            return fn
        except Exception:  # noqa
            time.sleep(1 + attempt)
    open(fn, 'wb').close()
    return None


def build_sprites(out):
    """Junta los escudos de cada pestaña en una sola imagen (sprite) y guarda el índice de cada equipo."""
    from PIL import Image
    out['sprites'] = {}
    for tab, keys in TABS.items():
        fx = [f for k in keys for f in out['sports'].get(k, {}).get('fixtures', [])]
        urls = sorted({u for f in fx for u in f.get('lo', []) if u})
        with cf.ThreadPoolExecutor(16) as ex:
            files = dict(zip(urls, ex.map(fetch_logo, urls)))
        imgs = []
        for u in urls:
            try:
                im = Image.open(files[u]).convert('RGBA') if files[u] else None
            except Exception:  # noqa
                im = None
            if im is not None:
                bbox = im.getbbox()
                if bbox:
                    im = im.crop(bbox)
                im.thumbnail((CELL - 4, CELL - 4), Image.LANCZOS)
                imgs.append((u, im))
        idx = {u: i for i, (u, _) in enumerate(imgs)}
        for f in fx:
            f['li'] = [idx.get(u, -1) for u in f.pop('lo', ['', ''])]
        if not imgs:
            continue
        cols = min(40, len(imgs)); rows = (len(imgs) + cols - 1) // cols
        sheet = Image.new('RGBA', (cols * CELL, rows * CELL), (0, 0, 0, 0))
        for i, (_, im) in enumerate(imgs):
            x, y = (i % cols) * CELL + (CELL - im.width) // 2, (i // cols) * CELL + (CELL - im.height) // 2
            sheet.paste(im, (x, y), im)
        name = f'logos-{tab}.webp'
        sheet.save(os.path.join(HERE, name), 'WEBP', quality=82, method=6)
        out['sprites'][tab] = {'file': name, 'cols': cols, 'rows': rows, 'n': len(imgs)}
        print(f'  escudos {tab}: {len(imgs)}/{len(urls)} · {os.path.getsize(os.path.join(HERE, name)) // 1024} KB', file=sys.stderr)


# ---------------------------------------------------------------- «Mejores estadísticas»
# Archivo aparte (stats.json, se descarga solo al abrir esa pestaña): últimos 10 partidos de cada equipo en todas las
# competiciones, hasta 10 cruces directos (historial de varios años en hist/), base de cada liga y, en la NBA, los
# últimos partidos de cada jugador. Un dato que falta va como null (no es un cero).
STATS_SRC = ('futbol', 'nfl', 'ncaaf', 'nba', 'ncaab')
STAT_IDX = {'g': 7, 'c': 8, 'k': 9, 's': 10, 'f': 11}


def slim_row(r):
    x = r['x']
    v = lambda k: list(x[k]) if k in x else None
    return [r['id'], r['t'].strftime('%Y-%m-%d'), r['lid'], r['h'], r['a'], r['hn'], r['an'], list(x['g']), v('c'), v('k'), v('s'), v('f')]


def load_hist(key):
    allm, lg, repo = {}, {}, set()
    for fn, is_repo in ((os.path.join(HERE, 'hist', key + '.json.gz'), True), (os.path.join(CACHE, 'hist_' + key + '.json.gz'), False)):
        if os.path.exists(fn):
            try:
                with gzip.open(fn, 'rt') as f:
                    d = json.load(f)
            except Exception:  # noqa
                continue
            for m in d['m']:
                allm[m[0]] = m
                if is_repo:
                    repo.add(m[0])
            lg.update(d.get('lg', {}))
    return allm, lg, repo


def hist_counts(vals):
    if not vals:
        return None
    lo = int(min(vals)); c = [0] * (int(max(vals)) - lo + 1)
    for v in vals:
        c[int(v) - lo] += 1
    return [lo, c]


def build_stats(key, rows, fx, logs, now):
    allm, lgn, repo = load_hist(key)
    for r in rows:
        if 'x' in r and not r.get('skip'):
            allm[r['id']] = slim_row(r); lgn[r['lid']] = r['lg']
    # los partidos nuevos se guardan en la caché para no perderlos cuando salen de la ventana de descarga
    os.makedirs(CACHE, exist_ok=True)
    with gzip.open(os.path.join(CACHE, 'hist_' + key + '.json.gz'), 'wt') as f:
        json.dump({'m': [m for i, m in allm.items() if i not in repo], 'lg': lgn}, f, separators=(',', ':'))
    byteam = collections.defaultdict(list)
    for m in sorted(allm.values(), key=lambda m: m[1], reverse=True):
        byteam[m[3]].append(m); byteam[m[4]].append(m)
    byid = {r['id']: r for r in rows}
    out_fx, need, lids = {}, set(), set()
    today = now.strftime('%Y-%m-%d')
    for f in fx:
        r = byid.get(f['id'])
        if not r:
            continue
        t0 = r['t'].strftime('%Y-%m-%d')
        past = lambda tid: [m for m in byteam.get(tid, []) if m[1] <= min(t0, today)]
        lh, la = past(r['h'])[:10], past(r['a'])[:10]
        h2 = [m for m in past(r['h']) if r['a'] in (m[3], m[4])][:10]
        for m in lh + la + h2:
            need.add(m[0])
        lids.add(r['lid'])
        out_fx[f['id']] = {'h': r['h'], 'a': r['a'], 'f': [[m[0] for m in lh], [m[0] for m in la]], 'h2': [m[0] for m in h2]}
    for i in need:
        lids.add(allm[i][2])
    # base de cada liga (último año): frecuencias de cada valor, para la «base» de cada línea
    since = (now - dt.timedelta(days=400)).strftime('%Y-%m-%d')
    bylg = collections.defaultdict(list)
    for m in allm.values():
        if m[1] >= since and m[2] in lids:
            bylg[m[2]].append(m)
    base = {}
    for lid, ms in bylg.items():
        if len(ms) < 30:
            continue
        b = {'n': len(ms)}
        for st, ix in STAT_IDX.items():
            v = [m[ix] for m in ms if m[ix] is not None]
            if len(v) < 30:
                continue
            b[st] = [hist_counts([x[0] + x[1] for x in v]), hist_counts([x[0] for x in v]), hist_counts([x[1] for x in v])]
        g = [m[7] for m in ms]
        b['res'] = [sum(x[0] > x[1] for x in g), sum(x[0] == x[1] for x in g), sum(x[0] < x[1] for x in g)]
        b['btts'] = sum(x[0] > 0 and x[1] > 0 for x in g)
        b['mg'] = hist_counts([x[0] - x[1] for x in g])   # margen del local (para el hándicap)
        base[lid] = b
    pl = {}
    if logs:
        games = {r['id']: r for r in rows}
        opps = collections.defaultdict(set)   # equipo -> rivales próximos
        for f in fx:
            r = byid.get(f['id'])
            if r:
                opps[r['h']].add(r['a']); opps[r['a']].add(r['h'])
        bypl = collections.defaultdict(list)
        for t, tid, name, mn, pt, gid, *ext in logs:
            g = games.get(gid)
            if not g:
                continue
            e = ext[0] if ext else {}
            opp = g['a'] if tid == g['h'] else g['h']
            bypl[name].append((t, [gid, t.strftime('%Y-%m-%d'), tid, opp, round(mn), pt, e.get('pa'), e.get('pr'), e.get('p3')]))
        names = {p[1] for f in fx for p in f.get('pl', [])}
        for name in names:
            L = sorted(bypl.get(name, []), key=lambda x: x[0], reverse=True)
            if not L:
                continue
            tid = L[0][1][2]
            keep = [x[1] for x in L[:10]] + [x[1] for x in L[10:] if x[1][3] in opps.get(tid, ())]
            pl[name] = keep
    # resultados de las últimas 3 semanas: para marcar si acertaron las sugerencias guardadas antes de cada partido
    since3 = (now - dt.timedelta(days=21)).strftime('%Y-%m-%d')
    rec = {m[0]: m[7:12] for m in allm.values() if m[1] >= since3}
    recp = collections.defaultdict(dict)
    for t, tid, name, mn, pt, gid, *ext in (logs or []):
        if t.strftime('%Y-%m-%d') >= since3:
            e = ext[0] if ext else {}
            recp[gid][name] = [pt, e.get('pa'), e.get('pr'), e.get('p3')]
    return {'m': {i: allm[i][1:] for i in need}, 'lg': {l: lgn.get(l, '') for l in lids}, 'fx': out_fx, 'base': base, 'pl': pl,
            'rec': rec, 'recp': recp}


def main():
    out = {'generated': dt.datetime.now(dt.timezone.utc).isoformat(timespec='minutes'), 'source': 'ESPN (site.api.espn.com)',
           'ahead': AHEAD, 'sports': {}}
    stats = {'generated': out['generated'], 'sports': {}}
    now = dt.datetime.now(dt.timezone.utc)
    load_leagues()
    for key, src in SOURCES.items():
        if ONLY and key != ONLY:
            continue
        print(f'[{key}] descargando…', file=sys.stderr)
        evs = fetch_range(src)
        rows = [r for r in (parse(e, src['kind']) for e in evs) if r]
        done = [r for r in rows if 'x' in r]
        upcoming = [r for r in rows if r['state'] == 'pre' and r['t'] >= now - dt.timedelta(hours=3)]
        print(f'  {len(done)} jugados, {len(upcoming)} próximos', file=sys.stderr)
        if src['kind'] == 'soccer':
            models = soccer_models(rows, now)
            mk = lambda r: soccer_markets(models, r['h'], r['a'], r['neutral'])
        else:
            m = fit_add(rows, now, src.get('k', 2.0))
            mk = lambda r: pts_markets(m, r['h'], r['a'], r['neutral'], src['minN'])
        # historial de cada equipo, del más reciente al más antiguo: forma reciente y cara a cara
        hist = collections.defaultdict(list)
        for r in sorted(done, key=lambda r: r['t'], reverse=True):
            gh, ga = r['x']['g']
            hist[r['h']].append((r['t'], r['a'], r['an'], gh, ga, 'L'))
            hist[r['a']].append((r['t'], r['h'], r['hn'], ga, gh, 'V'))
        form = lambda tid: [[t.strftime('%Y-%m-%d'), on, gf, gc, v] for t, oid, on, gf, gc, v in hist.get(tid, [])[:5]]
        h2h = lambda hid, aid: [[t.strftime('%Y-%m-%d'), v, gf, gc] for t, oid, on, gf, gc, v in hist.get(hid, []) if oid == aid][:5]
        logs = inj = None
        if src.get('players'):
            logs = player_logs(src['path'], rows); inj = fetch_injuries(src['path'])
            src['_logs'] = logs
            print(f'  jugadores: {len(logs)} actuaciones, {len(inj)} en el parte de lesiones', file=sys.stderr)
        fx, skipped = [], 0
        for r in sorted(upcoming, key=lambda r: r['t']):
            got = mk(r)
            if not got:
                skipped += 1
                continue
            mk_, proj = got
            extra = {}
            if logs is not None:
                pm, pinfo, pouts = player_markets(logs, now, m, r['h'], r['a'], r['neutral'], inj)
                mk_ = mk_ + pm
                extra = {'pl': pinfo, 'out': pouts}
            fx.append({'id': r['id'], 't': r['t'].isoformat().replace('+00:00', 'Z'), 'lg': r['lg'], 'lid': r['lid'],
                       'h': r['hn'], 'a': r['an'], 'n': r['neutral'],
                       'col': [r['hc'], r['hc2'], r['ac'], r['ac2']], 'ab': [r['hs'], r['as']], 'lo': [r['hl'], r['al']],
                       'pr': (PRIORITY.index(LEAGUES.get(r['lid'], ('', ''))[1]) if LEAGUES.get(r['lid'], ('', ''))[1] in PRIORITY else 99),
                       'fm': [form(r['h']), form(r['a'])], 'hh': h2h(r['h'], r['a']),
                       'p': {k: [round(v[0], 2), round(v[1], 2)] for k, v in proj.items()}, 'm': compact(mk_), **extra})
        print(f'  {len(fx)} con pronóstico, {skipped} sin datos suficientes. Backtest…', file=sys.stderr)
        if key in STATS_SRC:
            stats['sports'][key] = build_stats(key, rows, fx, logs, now)
            st = stats['sports'][key]
            print(f"  mejores estadísticas: {len(st['m'])} partidos de historial, {sum(1 for v in st['fx'].values() if v['h2'])} cruces con H2H", file=sys.stderr)
        bt = backtest(rows, src['kind'], src)
        out['sports'][key] = {'label': src['label'], 'group': src.get('sport', 'futbol'), 'fixtures': fx,
                              'skipped': skipped, 'trained': len(done), 'backtest': bt}
    build_sprites(out)
    with open(os.path.join(HERE, 'version.json'), 'w') as f:
        json.dump({'generated': out['generated']}, f)
    with open(os.path.join(HERE, 'data.json'), 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('data.json', os.path.getsize(os.path.join(HERE, 'data.json')) // 1024, 'KB', file=sys.stderr)
    with open(os.path.join(HERE, 'stats.json'), 'w') as f:
        json.dump(stats, f, ensure_ascii=False, separators=(',', ':'))
    print('stats.json', os.path.getsize(os.path.join(HERE, 'stats.json')) // 1024, 'KB', file=sys.stderr)


if __name__ == '__main__':
    main()
