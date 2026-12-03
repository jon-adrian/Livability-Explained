"""Build good_weather_days.json: for every city in city_metrics.csv, how many days
in 2025 had a daily mean temperature within +/-5 F of each candidate ideal temperature.

Data: Open-Meteo Historical Weather API (ERA5 reanalysis), daily temperature_2m_mean, F.
Coordinates: the same public city-coordinate references map.js uses.
Nearby cities are grouped into ~0.5 degree cells (queried at the most populous
city in the cell) to stay within the free API's rate limits.

Usage:  python -I scripts/build_good_weather.py   (run from the project folder)
Downloads are cached in scripts/.weather_cache.json so the script can be resumed.
"""
import json, re, sys, time, unicodedata, urllib.request, urllib.error, csv, io
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / 'scripts' / '.weather_cache.json'
OUT = ROOT / 'good_weather_days.json'
YEAR = 2025
TEMPS = list(range(40, 101))   # candidate ideal temperatures, F
WINDOW = 5                     # +/- F
CELL = 0.5                     # degrees
COORD_SOURCES = [
    'https://raw.githubusercontent.com/kelvins/US-Cities-Database/main/csv/us_cities.csv',
    'https://gist.githubusercontent.com/cfanpnk/cb7118ad3a7a6ca66f128fc254d2887d/raw/uscities.csv',
]

def key(s):
    s = unicodedata.normalize('NFKD', str(s))
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]', '', s.lower())

def get(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read().decode('utf-8')

def coordinates():
    look = {}
    for url in COORD_SOURCES:  # later sources override earlier ones (gist preferred, like map.js)
        for r in csv.DictReader(io.StringIO(get(url))):
            city = r.get('city') or r.get('CITY'); state = r.get('state_name') or r.get('STATE_NAME')
            lat = r.get('lat') or r.get('LATITUDE'); lon = r.get('lng') or r.get('LONGITUDE')
            try: look[f'{key(city)}|{key(state)}'] = (float(lat), float(lon))
            except (TypeError, ValueError): pass
    return look

def main():
    rows = list(csv.DictReader(open(ROOT / 'city_metrics.csv', encoding='utf-8')))
    look = coordinates()
    cells = {}   # cell id -> {'lat','lon','pop'}
    city_cell = {}
    for r in rows:
        k = f"{key(r['city'])}|{key(r['state'])}"
        ll = look.get(k)
        if not ll: continue
        cid = f'{round(ll[0]/CELL)*CELL:.2f},{round(ll[1]/CELL)*CELL:.2f}'
        city_cell[k] = cid
        pop = float(r['population'] or 0)
        if cid not in cells or pop > cells[cid]['pop']:
            cells[cid] = {'lat': ll[0], 'lon': ll[1], 'pop': pop}
    cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}
    todo = [c for c in cells if c not in cache]
    print(f'{len(rows)} cities, {len(city_cell)} located, {len(cells)} cells, {len(todo)} to download')
    batch = 10
    i = 0
    while i < len(todo):
        part = todo[i:i+batch]
        url = ('https://archive-api.open-meteo.com/v1/archive?'
               f"latitude={','.join(f'{cells[c]['lat']:.4f}' for c in part)}"
               f"&longitude={','.join(f'{cells[c]['lon']:.4f}' for c in part)}"
               f'&start_date={YEAR}-01-01&end_date={YEAR}-12-31'
               '&daily=temperature_2m_mean&temperature_unit=fahrenheit&timezone=auto')
        try:
            data = json.loads(get(url))
        except urllib.error.HTTPError as e:
            msg = e.read().decode('utf-8', 'replace')
            print('HTTP', e.code, msg[:200]); sys.stdout.flush()
            if e.code == 429:
                wait = 3700 if 'Hourly' in msg else (65 if 'Minutely' in msg else None)
                if wait is None: print('Daily limit reached; rerun later to resume.'); break
                time.sleep(wait); continue
            raise
        if isinstance(data, dict): data = [data]
        for c, d in zip(part, data):
            cache[c] = d['daily']['temperature_2m_mean']
        CACHE.write_text(json.dumps(cache))
        i += batch
        print(f'{len(cache)}/{len(cells)} cells'); sys.stdout.flush()
        time.sleep(1)
    out = {}
    for k, cid in city_cell.items():
        temps = [t for t in cache.get(cid, []) if t is not None]
        if len(temps) < 300: continue
        out[k] = [sum(1 for t in temps if abs(t - T) <= WINDOW) for T in TEMPS]
    OUT.write_text(json.dumps({
        'source': f'Open-Meteo Historical Weather API (ERA5), daily mean 2 m temperature, {YEAR}',
        'year': YEAR, 'window': WINDOW, 'temps': TEMPS, 'cities': out,
    }, separators=(',', ':')))
    print(f'Wrote {OUT.name}: {len(out)} cities')

if __name__ == '__main__':
    main()
