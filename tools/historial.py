"""Historial largo de partidos terminados para «Mejores estadísticas» (cara a cara de varios años).

Descarga los marcadores de ESPN día a día hacia atrás (sin guardar las respuestas completas) y deja,
por deporte, una lista compacta en hist/<deporte>.json.gz:
  [id, fecha, id_liga, id_local, id_visitante, local, visitante, [goles/puntos], [córners], [tarjetas], [tiros a puerta], [faltas]]
(null cuando ESPN no trae ese dato: un dato que falta NO es un cero).

Los resultados pasados no cambian: basta con ejecutarlo una vez (python tools/historial.py) y subir hist/.
build.py le añade cada día los partidos nuevos (en la caché de GitHub Actions).
Uso: python tools/historial.py [futbol|nba|ncaab|nfl|ncaaf ...]
"""
import concurrent.futures as cf
import datetime as dt
import gzip
import json
import os
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import build  # noqa: E402

YEARS = {'futbol': 4, 'nba': 3, 'ncaab': 3, 'nfl': 4, 'ncaaf': 4}


def fetch_day(src, day):
    url = f"{build.BASE}{src['path']}/scoreboard?dates={day.strftime('%Y%m%d')}&{src['q']}"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return json.loads(r.read()).get('events', [])
        except Exception:  # noqa
            time.sleep(2 * (attempt + 1))
    print('  fallo', day, file=sys.stderr)
    return []


def slim(r):  # mismo formato que build.slim_row
    x = r['x']
    v = lambda k: list(x[k]) if k in x else None
    return [r['id'], r['t'].strftime('%Y-%m-%d'), r['lid'], r['h'], r['a'], r['hn'], r['an'], list(x['g']), v('c'), v('k'), v('s'), v('f')]


def main(keys):
    os.makedirs(os.path.join(HERE, 'hist'), exist_ok=True)
    for key in keys:
        src = build.SOURCES[key]
        fn = os.path.join(HERE, 'hist', key + '.json.gz')
        old = {}
        if os.path.exists(fn):
            with gzip.open(fn, 'rt') as f:
                d = json.load(f)
            old = {m[0]: m for m in d['m']}
            lg = d.get('lg', {})
        else:
            lg = {}
        end = build.TODAY
        days = [end - dt.timedelta(days=i) for i in range(1, 365 * YEARS[key] + 1)]
        print(f'[{key}] {len(days)} días…', file=sys.stderr)
        n = 0
        with cf.ThreadPoolExecutor(12) as ex:
            for evs in ex.map(lambda d: fetch_day(src, d), days):
                for e in evs:
                    try:
                        r = build.parse(e, src['kind'])
                    except Exception:  # noqa
                        r = None
                    if not r or 'x' not in r or r.get('skip'):
                        continue
                    old[r['id']] = slim(r); lg[r['lid']] = r['lg']
                n += 1
                if n % 100 == 0:
                    print(f'  {n}/{len(days)} días · {len(old)} partidos', file=sys.stderr)
        rows = sorted(old.values(), key=lambda m: m[1])
        with gzip.open(fn, 'wt') as f:
            json.dump({'m': rows, 'lg': lg}, f, ensure_ascii=False, separators=(',', ':'))
        print(f'  {key}: {len(rows)} partidos · {os.path.getsize(fn) // 1024} KB', file=sys.stderr)


if __name__ == '__main__':
    build.load_leagues()
    main(sys.argv[1:] or list(YEARS))
