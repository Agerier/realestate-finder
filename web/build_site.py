"""Раскладывает базу data/realestate.db в готовый сайт без сервера: папка web/dist/.

Запуск: python web/build_site.py (базу собирает update_data.py)

dist/index.html, data.js      - страница и поиск
dist/meta.json                - версия данных, описание колонок, список файлов адресов
dist/d/<версия>/a/<n>.bin     - адреса, сгруппированные по первым буквам слов названия
dist/d/<версия>/b/<n>.bin     - квартиры и сделки домов (номер файла = код адреса % BUCKETS)
dist/d/<версия>/g/<y>_<x>.bin - сделки с точным адресом по клеткам карты, g/index.bin - список клеток
dist/d/<версия>/stats.bin     - медианные цены по городам, краям и районам Риги
dist/d/<версия>/k, p          - кадастр и границы (cadastre.py), m/<группа>.bin - сделки по номеру участка
dist/d/<версия>/c/<y>_<x>.bin - идущие стройки по клеткам карты (bis.py)
Файлы .bin - это JSON, сжатый gzip.
"""
import gzip
import io
import json
import math
import os
import re
import shutil
import sqlite3
import statistics
import sys
import time
import urllib.request
import zipfile
import zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WEB = Path(__file__).resolve().parent
sys.path.insert(0, str(WEB.parent))
from common import DATA, DB, tokens  # noqa: E402
import bis  # noqa: E402
import risks  # noqa: E402
import schools  # noqa: E402
import stops  # noqa: E402
import cadastre  # noqa: E402
from geo import inside, read_dbf, read_shp, to_lks  # noqa: E402

DIST = WEB / "dist"
BUCKETS = 4096
KEY = 3  # адреса раскладываются по первым трём буквам слова; то же число в data.js
CELL = (0.04, 0.08)  # клетка карты в градусах, около 4,5 x 5 км; то же в data.js
DISTRICTS = "https://data.gov.lv/dati/api/3/action/package_show?id=apkaimes"
SUMMARY = ("id", "src", "obj", "date", "amount", "std", "area", "land", "rooms", "floor", "year",
           "share", "nobj", "price_m2")

_NUMBERED = re.compile(r'^([^"].*?) (\d\S*(?: k-\S+)?)$')
_POSTCODE = re.compile(r", (LV-\d{4})$")


def split(std):
    """'Kalna iela 13A, Rīga, LV-1003' -> ('Kalna iela', '13A', 'Rīga', 'LV-1003')"""
    m = _POSTCODE.search(std)
    post = m[1] if m else ""
    head, _, place = (std[:m.start()] if m else std).partition(", ")
    m = _NUMBERED.match(head)
    return (m[1], m[2], place, post) if m else ("", head, place, post)


def join(street, house, place, post):
    return ", ".join(x for x in (f"{street} {house}".strip(), place, post) if x)


def keys(street, house, old):
    words = set(tokens(f"{street or house} {old}"))
    names = {w for w in words if not w.isdecimal() and w != "iela"}
    return {w[:KEY] for w in names or words}


def pack(obj):
    return gzip.compress(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0)


def link(src, dst):
    """Жёсткая ссылка вместо копии: 200 МБ кадастра не дублируются на диске."""
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy(src, dst)


def save(path, obj):
    path.write_bytes(pack(obj))


def riga_districts():
    """Районы Риги (apkaimes): [(название, кольца, рамка)]"""
    path = DATA / "apkaimes.zip"
    if not path.exists():
        with urllib.request.urlopen(DISTRICTS, timeout=60) as r:
            url = next(x["url"] for x in json.load(r)["result"]["resources"] if x["url"].endswith(".zip"))
        with urllib.request.urlopen(url, timeout=60) as r:
            path.write_bytes(r.read())
    with zipfile.ZipFile(path) as z:
        part = {n.rsplit(".", 1)[-1].lower(): z.read(n) for n in z.namelist()}
    merged = defaultdict(list)
    for f, rings in zip(read_dbf(part["dbf"]), read_shp(part["shp"])):
        merged[f["Name"]] += rings
    out = []
    for name, rings in merged.items():
        xs, ys = zip(*(p for ring in rings for p in ring))
        out.append((name, rings, (min(xs), min(ys), max(xs), max(ys))))
    if len(out) < 40:
        raise RuntimeError(f"Районов Риги меньше, чем должно быть: {len(out)}")
    return out


def month_index(d):
    return int(d[:4]) * 12 + int(d[5:7])


def market(db, meta, cols):
    """Медианы за последние 12 месяцев, 12 месяцев до них и по 20 отрезкам в 3 месяца."""
    last, places, found = month_index(meta["data_end"]), riga_districts(), {}
    where = dict(db.execute("SELECT x.deal, min(x.addr) FROM deal_addr x GROUP BY 1"))
    point = {i: (lat, lon) for i, lat, lon in db.execute("SELECT id, lat, lon FROM addr WHERE lat IS NOT NULL")}
    data = defaultdict(lambda: defaultdict(list))
    for i, src, obj, day, amount, share, nobj, price, raw in db.execute(
            "SELECT id, src, obj, date, amount, share, nobj, price_m2, raw FROM deal WHERE obj IN ('Dz','ZE','Z')"):
        c, r = cols[src], json.loads(zlib.decompress(raw))[0]
        if obj == "Dz" and price:
            kind, value = "flat", price
        elif obj == "ZE" and nobj == 1 and not share and amount and r[c["BuiUtCode"]] == "1110":
            kind, value = "house", amount
        elif obj == "Z" and price and r[c["PurCode"]].startswith("06"):
            kind, value = "land", price
        else:
            continue
        age = last - month_index(day)
        city, area = r[c["ArCity"]], r[c["ArDistrict"]]
        keys = [("area", area)] if area else []
        if city:
            keys.append(("city", city))
        if city == "Rīga" and (a := where.get(i)) in point:
            if a not in found:
                x, y = to_lks(*point[a])
                found[a] = next((n for n, rings, (x1, y1, x2, y2) in places
                                 if x1 <= x <= x2 and y1 <= y <= y2 and inside(x, y, rings)), None)
            if found[a]:
                keys.append(("riga", found[a]))
        for k in keys:
            data[k][kind].append((age, value))
    med = lambda v: round(statistics.median(v), 2) if v else None
    out = []
    for (level, name), kinds in sorted(data.items()):
        row = {"level": level, "name": name}
        for kind, v in kinds.items():
            year, before = [x for a, x in v if a < 12], [x for a, x in v if 12 <= a < 24]
            quarters = [[x for a, x in v if a // 3 == q] for q in range(19, -1, -1)]
            row[kind] = [med(year), len(year), med(before), len(before), [[med(q), len(q)] for q in quarters]]
        out.append(row)
    return out


def build():
    t = time.time()
    db = sqlite3.connect(f"{DB.as_uri()}?mode=ro", uri=True)
    meta = dict(db.execute("SELECT k, v FROM meta"))
    version = f"{meta['data_end'].replace('-', '')}-{int(t)}"
    out = DIST / "d" / version
    (out / "a").mkdir(parents=True)
    (out / "b").mkdir()
    (out / "g").mkdir()
    cols = {s: json.loads(meta["cols_" + s]) for s in ("tg", "zvb", "zv")}

    # адреса: файл -> улица -> дома [номер, индекс, код, порядок в выдаче]
    shards = defaultdict(lambda: defaultdict(list))
    buckets = defaultdict(lambda: defaultdict(lambda: [None, None, [], [], "", {}, [], [], []]))
    for i, rank, std, old, lat, lon in db.execute("SELECT id, rank, std, old, lat, lon FROM addr"):
        street, house, place, post = split(std)
        if join(street, house, place, post) != std:
            raise RuntimeError(f"Адрес не разбирается: {std}")
        for k in keys(street, house, old):
            shards[k][street, place, old].append((house, post, i, rank))
        b = buckets[i % BUCKETS][i]
        b[0], b[1], b[4] = lat, lon, std
    # кадастр: у дома - здания, участки и сведения о квартирах {номер: [обозначение, площадь, этаж, помещений, стоимость, рыночная база]}
    kad = cadastre.unpack(cadastre.OUT / "links.bin")
    flats = {f[0]: f[1:] for f in kad["flats"]}
    for a, name, code in db.execute("SELECT addr, name, code FROM flat"):
        b = buckets[a % BUCKETS][a]
        b[2].append(name)
        if code in flats:
            b[5][name] = flats[code]
    for a, (houses, parcels) in kad["links"].items():
        b = buckets[int(a) % BUCKETS].get(int(a))
        if b:
            b[6], b[7] = houses, parcels
    projects, active = bis.load()
    for a, rows in projects.items():
        if a in buckets[a % BUCKETS]:
            buckets[a % BUCKETS][a][8] = rows
    links = defaultdict(list)
    for a, d, flat in db.execute("SELECT addr, deal, flat FROM deal_addr ORDER BY date DESC, deal DESC"):
        links[a % BUCKETS].append((a, d, flat))

    pool = ThreadPoolExecutor(8)
    names = sorted(shards)
    jobs = [pool.submit(save, out / "a" / f"{n}.bin", [[*g, h] for g, h in shards[k].items()]) for n, k in enumerate(names)]
    query = f"SELECT {', '.join(SUMMARY)}, raw FROM deal WHERE id=?"
    for n, bucket in buckets.items():
        for a, d, flat in links.get(n, ()):
            *head, raw = db.execute(query, (d,)).fetchone()
            bucket[a][3].append([flat, *head, json.loads(zlib.decompress(raw))])
        jobs.append(pool.submit(save, out / "b" / f"{n}.bin", bucket))

    # сделки по клеткам карты: дома [код, широта, долгота, адрес], сделки [номер дома в списке, ...]
    cells = defaultdict(lambda: ({}, []))
    for a, lat, lon, std, flat, i, day, obj, amount, price, area, year, share, nobj in db.execute(
            """SELECT a.id, a.lat, a.lon, a.std, x.flat, d.id, d.date, d.obj, d.amount, d.price_m2,
                 coalesce(d.area, d.land), d.year, d.share, d.nobj
               FROM deal_addr x JOIN addr a ON a.id=x.addr JOIN deal d ON d.id=x.deal
               WHERE a.lat IS NOT NULL ORDER BY x.date DESC, d.id DESC"""):
        houses, deals = cells[math.floor(lat / CELL[0]), math.floor(lon / CELL[1])]
        n = houses.setdefault(a, (len(houses), lat, lon, _POSTCODE.sub("", std)))[0]
        y = int(year[:4]) if year and year[:4].isdecimal() else 0
        deals.append((n, i, day, obj, amount, round(price, 2) if price else 0, area or 0, y, flat,
                      int(bool(share) or nobj > 1)))
    for (y, x), (houses, deals) in cells.items():
        body = [[(a, *h[1:]) for a, h in houses.items()], deals]
        jobs.append(pool.submit(save, out / "g" / f"{y}_{x}.bin", body))
    save(out / "g" / "index.bin", [f"{y}_{x}" for y, x in cells])
    save(out / "stats.bin", market(db, meta, {s: {c: i for i, c in enumerate(v)} for s, v in cols.items()}))
    # идущие стройки по клеткам карты
    (out / "c").mkdir()
    sites = defaultdict(list)
    for row in active:
        sites[math.floor(row[0] / CELL[0]), math.floor(row[1] / CELL[1])].append(row)
    for (y, x), rows in sites.items():
        jobs.append(pool.submit(save, out / "c" / f"{y}_{x}.bin", rows))
    save(out / "c" / "index.bin", [f"{y}_{x}" for y, x in sites])
    save(out / "risks.bin", risks.load())

    # школы одним файлом, остановки по клеткам карты; станций поезда мало, они нужны и издалека
    places = {}
    for lat, lon, std in db.execute("SELECT lat, lon, std FROM addr WHERE lat IS NOT NULL"):
        k, at = schools.key(std), (round(lat, 6), round(lon, 6))
        # одно имя у двух хуторов: лучше не показать школу, чем показать не там
        places[k] = at if k not in places or places[k] and abs(places[k][0] - lat) + abs(places[k][1] - lon) < .003 else None
    halts, missing, old, _ = stops.load()
    save(out / "around.bin", {"schools": schools.load(places)[0], "trains": [r for r in halts if r[3] == stops.TRAIN], "missing": missing, "old": old})
    (out / "s").mkdir()
    by_cell = defaultdict(list)
    for row in halts:
        by_cell[math.floor(row[0] / CELL[0]), math.floor(row[1] / CELL[1])].append(row)
    for (y, x), rows in by_cell.items():
        jobs.append(pool.submit(save, out / "s" / f"{y}_{x}.bin", rows))
    save(out / "s" / "index.bin", [f"{y}_{x}" for y, x in by_cell])

    # сделки с землёй и домами по номеру участка: находятся и те, у которых в источнике нет адреса
    (out / "m").mkdir()
    by_parcel = defaultdict(lambda: defaultdict(list))
    for *head, raw in db.execute(f"SELECT {', '.join(SUMMARY)}, raw FROM deal WHERE src != 'tg' ORDER BY date DESC, id DESC"):
        rows = json.loads(zlib.decompress(raw))
        c = cols[head[1]]
        lands, homes = c.index("ParCadNrList"), c.index("BuiCadNr") if "BuiCadNr" in c else None
        codes = {n for r in rows for n in re.findall(r"\d{11}", r[lands])}
        codes |= {r[homes][:11] for r in rows if homes and len(r[homes]) == 14}
        for n in codes:
            by_parcel[n[:7]][n].append(["", *head, rows])
    for g, body in by_parcel.items():
        jobs.append(pool.submit(save, out / "m" / f"{g}.bin", body))
    save(out / "m" / "index.bin", sorted(by_parcel))

    for d in ("k", "p"):
        (out / d).mkdir()
        for f in (cadastre.OUT / d).iterdir():
            link(f, out / d / f.name)
    for j in jobs:
        j.result()
    db.close()

    for name in ("index.html", *(p.name for p in WEB.glob("*.js"))):
        shutil.copy(WEB / name, DIST / name)
    # версия в ссылках: иначе браузер после обновления смешивает старые скрипты из кэша с новыми
    page = (WEB / "index.html").read_text(encoding="utf-8")
    page, count = re.subn(r'(<script src="\w+\.js)"', rf'\1?v={version}"', page)
    if count != len(list(WEB.glob("*.js"))):
        raise RuntimeError(f"Скриптов на странице {count}, а файлов {len(list(WEB.glob('*.js')))}")
    (DIST / "index.html").write_text(page, encoding="utf-8")
    shutil.copytree(WEB / "vendor", DIST / "vendor", dirs_exist_ok=True)
    # meta.json пишется последним: до этого момента страница работает со старой версией
    (DIST / "meta.json").write_text(json.dumps({
        "version": version, "data_end": meta["data_end"], "deals": int(meta["deals"]),
        "buckets": BUCKETS, "shards": names, "summary": ("flat", *SUMMARY),
        "cols": cols,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for p in (DIST / "d").iterdir():
        if p.name != version:
            shutil.rmtree(p)
    files = [p.stat().st_size for p in DIST.rglob("*") if p.is_file()]
    print(f"Сайт собран: {DIST}, файлов {len(files)}, {sum(files) / 1e6:.0f} МБ, "
          f"самый большой {max(files) / 1e3:.0f} КБ, за {time.time() - t:.0f} с", flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    build()
