#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""تحديث أسعار المتاجر المصرية + سجل الأسعار.

بيقرا كتالوجات المتاجر نفسها (WooCommerce Store API)، يطابقها مع data.js،
ويكتب:
  store-prices-data.js   الأسعار الحالية (أرخص عرض لكل عطر)
  price-history.js       نقطة سعر لكل يوم، عشان الرسم البياني يترسم لوحده

التشغيل:  python3 tools/price-refresh.py
بيتشغل كل يوم؛ لو اتشغل مرتين في نفس اليوم بيحدّث نقطة اليوم مش بيضيف نقطة جديدة.
"""
import json, os, re, sys, html, time, unicodedata, urllib.request, urllib.parse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORES = [
    ('jmaloo.com', 'جمالو', '38'),          # category = Perfumes
    ('kingstoreeg.com', 'كينج ستور', None),
    ('mazalle.com', 'مزالّة', None),
    ('arabian-scents.com', 'عربية سنتس', None),
    ('10point8.com', '10.8', '586'),
    ('jumrra.com', 'جمرة', None),
]
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"

AR_FIX = str.maketrans({'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ة': 'ه', 'ؤ': 'و', 'ئ': 'ي', 'ـ': ''})
CONC_PHRASE = re.compile(r'\b(eau de parfum|eau de toilette|eau de cologne)\b')
NOISE = set("""with box without sealed tester super x original new for and the by men women unisex
ml edp edt parfum perfume cologne de toilette spray natural
اوريجنال اصلي سوبر اكس بدون بوكس مع بوكس علبه تستر""".split())
SIZE_TOKEN = re.compile(r'^\d+ ?(ml)?$|^\d+ml$')
EXCLUDE_RE = re.compile(r'gift set|gift box|discovery|sample|decant|refill|empty|deodorant|hair mist|body mist|body lotion|shampoo|شامبو|ديكانت|تقسيم|عينة|طقم|سيت')
COND_BAD = re.compile(r'without box|no box|tester|بدون بوكس|بدون علبه|تستر|بدون كرتونه|بدون')


def norm(s):
    s = html.unescape(str(s or ''))
    s = CONC_PHRASE.sub(' ', s.lower()).translate(AR_FIX)
    s = unicodedata.normalize('NFKD', s)
    s = ''.join(c for c in s if not unicodedata.combining(c))
    s = s.lower().replace('&', ' and ')
    s = re.sub(r'[^0-9a-z\u0600-\u06FF]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def conc_of(text):
    t = re.sub(r'[^0-9a-z\u0600-\u06FF]+', ' ', html.unescape(str(text or '')).lower())
    for k, v in [('extrait de parfum', 'Extrait'), ('eau de parfum', 'EDP'), ('eau de toilette', 'EDT'),
                 ('eau de cologne', 'Cologne'), ('edp', 'EDP'), ('edt', 'EDT'), ('elixir', 'Elixir'),
                 ('parfum', 'Parfum'), ('extrait', 'Extrait'), ('cologne', 'Cologne')]:
        if re.search(r'(^| )' + re.escape(k) + r'( |$)', t):
            return v
    return None


def sizes_of(text, cats=()):
    out = set()
    t = norm(text) + ' ' + norm(' '.join(cats or []))
    for m in re.finditer(r'(^| )(\d{1,3}) ?(ml|مل)( |$)', t):
        v = int(m.group(2))
        if 5 <= v <= 500:
            out.add(v)
    return out


BRAND_ALIASES = {
    'jean paul gaultier': ['jean paul gaultier', 'jpg', 'جان بول جوتييه', 'جان بول غوتييه'],
    'dior': ['dior', 'ديور'], 'giorgio armani': ['giorgio armani', 'armani', 'ارماني'],
    'yves saint laurent': ['yves saint laurent', 'ysl', 'ايف سان لوران'],
    'parfums de marly': ['parfums de marly', 'pdm'], 'lattafa': ['lattafa', 'لطافه'],
    'afnan': ['afnan', 'افنان'], 'rasasi': ['rasasi', 'رصاصي'], 'armaf': ['armaf', 'ارماف'],
    'tom ford': ['tom ford'], 'paco rabanne': ['paco rabanne', 'rabanne'], 'creed': ['creed'],
    'xerjoff': ['xerjoff'], 'byredo': ['byredo'], 'maison margiela': ['maison margiela', 'margiela'],
    'guerlain': ['guerlain'], 'givenchy': ['givenchy'], 'hermes': ['hermes'], 'versace': ['versace'],
    'bvlgari': ['bvlgari', 'bulgari'], 'burberry': ['burberry'], 'chanel': ['chanel'], 'gucci': ['gucci'],
    'dolce and gabbana': ['dolce and gabbana', 'dolce gabbana'], 'nishane': ['nishane'],
    'mancera': ['mancera'], 'montale': ['montale'], 'amouage': ['amouage'], 'kilian': ['kilian'],
    'valentino': ['valentino'], 'prada': ['prada'], 'hugo boss': ['hugo boss', 'boss'],
    'lancome': ['lancome'], 'mugler': ['mugler'], 'azzaro': ['azzaro'], 'carolina herrera': ['carolina herrera'],
    'salvatore ferragamo': ['ferragamo'], 'issey miyake': ['issey miyake'], 'kenzo': ['kenzo'],
    'jo malone': ['jo malone'], 'diptyque': ['diptyque'], 'nasomatto': ['nasomatto'],
    'maison alhambra': ['maison alhambra'], 'kayali': ['kayali'], 'arabian oud': ['arabian oud'],
    'ajmal': ['ajmal'], 'ard al zaafaran': ['ard al zaafaran'], 'al haramain': ['al haramain'],
    'swiss arabian': ['swiss arabian'], 'franck olivier': ['franck olivier'],
}


def brand_keys(p):
    keys = set()
    for src in (p.get('brandEn'), p.get('brand')):
        if src:
            keys.add(norm(src))
    out = set()
    for k in keys:
        if not k:
            continue
        out.add(k)
        for base, al in BRAND_ALIASES.items():
            if k == base or k in al or k in base:
                out.add(base)
                out.update(al)
    return {k for k in out if k and len(k) > 1}


def strip_tokens(tokens, key):
    kt = key.split()
    toks = list(tokens)
    changed = True
    while changed:
        changed = False
        for i in range(len(toks) - len(kt) + 1):
            if toks[i:i + len(kt)] == kt:
                del toks[i:i + len(kt)]
                changed = True
                break
    return toks


def brands_present(tokens, bkeys):
    tset = set(tokens)
    out = []
    for k in bkeys:
        kt = k.split()
        if not kt:
            continue
        if len(kt) == 1:
            if kt[0] in tset:
                out.append(k)
        else:
            for i in range(len(tokens) - len(kt) + 1):
                if tokens[i:i + len(kt)] == kt:
                    out.append(k)
                    break
    return out


GLOBAL_BRAND_KEYS = set()


def all_brand_keys(cat):
    out = set()
    for p in cat:
        out |= brand_keys(p)
    return {k for k in out if k and len(k) > 1}


def core_tokens(text, keys):
    t = norm(text).split()
    for k in keys:
        t = strip_tokens(t, k)
    out = []
    for x in t:
        if x in NOISE or SIZE_TOKEN.match(x) or re.fullmatch(r'\d+', x):
            continue
        out.append(x)
    return set(out)


def http_json(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=45) as r:
        return json.loads(r.read().decode('utf-8'))


def _page(host, cat, page):
    q = {'per_page': '100', 'page': str(page), 'orderby': 'id', 'order': 'asc'}
    if cat:
        q['category'] = cat
    url = 'https://%s/wp-json/wc/store/v1/products?%s' % (host, urllib.parse.urlencode(q))
    for attempt in range(3):
        try:
            return http_json(url)
        except Exception as e:
            time.sleep(0.8 * (attempt + 1))
    return []


CACHE = '/tmp/qaroura-store-cache.json'


def fetch_store_cached(host, cat, max_age=6 * 3600):
    cache = {}
    if os.path.exists(CACHE):
        try:
            cache = json.load(open(CACHE))
        except Exception:
            cache = {}
    hit = cache.get(host)
    if hit and time.time() - hit.get('at', 0) < max_age:
        print('  %s: %d products (cached)' % (host, len(hit['items'])), flush=True)
        return hit['items']
    items = fetch_store(host, cat)
    cache[host] = {'at': time.time(), 'items': items}
    try:
        json.dump(cache, open(CACHE, 'w'))
    except Exception:
        pass
    return items


def fetch_store(host, cat):
    recs = []
    # الصفحات بتتجاب مع بعض — المتاجر الكبيرة عندها ٣٤ صفحة
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(_page, host, cat, p) for p in range(1, 41)]
        pages = [f.result() for f in futs]
    for d in pages:
        if not isinstance(d, list):
            continue
        for p in d:
            recs.append({'name': p['name'], 'url': p['permalink'],
                         'price': p['prices'].get('price'), 'minor': p['prices'].get('currency_minor_unit'),
                         'cats': [c['name'] for c in p.get('categories', [])]})
    print('  %s: %d products' % (host, len(recs)), flush=True)
    return recs


def main():
    # 1) الكتالوج
    src = open(os.path.join(ROOT, 'data.js'), encoding='utf-8').read()
    m = re.search(r'window\.PERFUMES\s*=\s*(\[.*\]);', src, re.S)
    cat = json.loads(m.group(1))
    global GLOBAL_BRAND_KEYS
    GLOBAL_BRAND_KEYS = all_brand_keys(cat)
    index = defaultdict(list)
    for p in cat:
        p['_bkeys'] = brand_keys(p)
        toks = norm(p['name']).split()
        present = [k for k in p['_bkeys'] if k in GLOBAL_BRAND_KEYS]
        p['_core'] = core_tokens(p['name'], [k for k in present if k in ' '.join(toks)] or [])
        index[frozenset(p['_core'])].append(p)
    print('catalogue:', len(cat), 'cores:', len(index))

    # 2) المتاجر
    offers = defaultdict(list)
    for host, label, c in STORES:
        print('store', host, flush=True)
        for prod in fetch_store_cached(host, c):
            nm = prod['name']
            if EXCLUDE_RE.search(norm(nm)):
                continue
            t = norm(nm).split()
            pc = conc_of(nm)
            # بنشيل أي اسم براند معروف من اسم المنتج، وبعدها ندوّر على النوتس المتبادلة
            present_brands = []
            for k in GLOBAL_BRAND_KEYS:
                kt = k.split()
                if len(kt) == 1:
                    if kt[0] in t:
                        present_brands.append(k)
                else:
                    for i in range(len(t) - len(kt) + 1):
                        if t[i:i + len(kt)] == kt:
                            present_brands.append(k)
                            break
            core = core_tokens(nm, present_brands)
            if not core:
                continue
            cands = []
            for p in index.get(frozenset(core), []):
                if not (set(present_brands) & p['_bkeys']):
                    continue
                cc = p.get('concentration')
                if pc and cc and pc != cc:
                    continue
                cands.append(p)
            if not cands:
                continue
            if len(cands) > 1:
                sizes = sizes_of(nm, prod['cats'])
                narrowed = [x for x in cands if x.get('sizeMl') in sizes] if sizes else []
                if len(narrowed) == 1:
                    cands = narrowed
                elif len({x['name'] for x in cands}) == 1:
                    cands = [max(cands, key=lambda x: x.get('sizeMl') or 0)]
                else:
                    continue
            p = cands[0]
            minor = int(prod['minor'] or 0)
            price = round(int(prod['price']) / (10 ** minor))
            if price <= 0:
                continue
            sizes = sorted(sizes_of(nm, prod['cats']))
            offers[p['id']].append({'s': host, 'p': price, 'm': sizes[0] if sizes else None,
                                    'c': 'w' if COND_BAD.search(norm(nm)) else 'b',
                                    'u': prod['url'], 't': nm[:90]})
    for k in offers:
        uniq = {}
        for o in offers[k]:
            uniq[(o['s'], o['p'], o['m'], o['c'])] = o
        offers[k] = sorted(uniq.values(), key=lambda x: x['p'])
    print('offers:', sum(len(v) for v in offers.values()), 'perfumes:', len(offers))

    today = time.strftime('%Y-%m-%d')
    meta = {'checked': today, 'stores': {h: {'name': n, 'url': 'https://' + h} for h, n, _ in STORES}}

    # 3) store-prices-data.js
    out = '/* أسعار المتاجر المصرية — بيانات حقيقية مقروءة من كتالوجات المتاجر نفسها.\n'
    out += '   الملف ده بيتولّد آليًا من tools/price-refresh.py، مش مكتوب بإيد.\n'
    out += '   s: المتجر، p: السعر بالجنيه، m: الحجم بالمل (null لو مش معروف)،\n'
    out += '   c: b = بعلبة، w = بدون علبة/تستر، u: لينك المنتج، t: اسم المنتج عند المتجر. */\n'
    out += 'window.QAROURA_STORE_META = ' + json.dumps(meta, ensure_ascii=False, indent=1) + ';\n'
    out += 'window.QAROURA_STORE_PRICES = ' + json.dumps(offers, ensure_ascii=False, indent=1) + ';\n'
    open(os.path.join(ROOT, 'store-prices-data.js'), 'w', encoding='utf-8').write(out)

    # 4) price-history.js — نقطة لكل يوم
    hpath = os.path.join(ROOT, 'price-history.js')
    history = {'updated': today, 'series': {}}
    if os.path.exists(hpath):
        hm = re.search(r'window\.QAROURA_PRICE_HISTORY\s*=\s*(\{.*\});', open(hpath, encoding='utf-8').read(), re.S)
        if hm:
            try:
                history = json.loads(hm.group(1))
            except Exception:
                pass
    series = history.get('series', {})
    cat_size = {p['id']: p.get('sizeMl') for p in cat}
    for pid, rows in offers.items():
        if not rows:
            continue
        # نقطة السجل لازم تكون لنفس الحجم كل مرة، وإلا الرقم بيقفز لما يظهر حجم تاني
        want = cat_size.get(pid)
        same = [r for r in rows if want and r.get('m') == want]
        best = (same or rows)[0]
        points = [x for x in series.get(pid, []) if x.get('d') != today]
        points.append({'d': today, 'p': best['p'], 's': best['s']})
        points.sort(key=lambda x: x['d'])
        series[pid] = points[-400:]
    history['series'] = series
    history['updated'] = today
    hout = '/* سجل أسعار المتاجر — نقطة لكل يوم، مقروءة من المتاجر نفسها.\n'
    hout += '   بيتولّد من tools/price-refresh.py. مفيش نقطة مكتوبة بإيد. */\n'
    hout += 'window.QAROURA_PRICE_HISTORY = ' + json.dumps(history, ensure_ascii=False, indent=1) + ';\n'
    open(hpath, 'w', encoding='utf-8').write(hout)
    print('history perfumes:', len(series), 'date:', today)


if __name__ == '__main__':
    main()
