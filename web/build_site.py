"""Раскладывает базу data/realestate.db в готовый сайт без сервера: папка web/dist/.

Запуск: python web/build_site.py (базу собирает update_data.py)

dist/index.html, data.js      - страница и поиск
dist/meta.json                - версия данных, описание колонок, список файлов адресов
dist/d/<версия>/a/<n>.bin     - адреса, сгруппированные по первым буквам слов названия
dist/d/<версия>/b/<n>.bin     - квартиры и сделки домов (номер файла = код адреса % BUCKETS)
Файлы .bin - это JSON, сжатый gzip.
"""
import gzip
import json
import re
import shutil
import sqlite3
import sys
import time
import zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WEB = Path(__file__).resolve().parent
sys.path.insert(0, str(WEB.parent))
from common import DB, tokens  # noqa: E402

DIST = WEB / "dist"
BUCKETS = 4096
KEY = 3  # адреса раскладываются по первым трём буквам слова; то же число в data.js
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


def build():
    t = time.time()
    db = sqlite3.connect(f"{DB.as_uri()}?mode=ro", uri=True)
    meta = dict(db.execute("SELECT k, v FROM meta"))
    version = f"{meta['data_end'].replace('-', '')}-{int(t)}"
    out = DIST / "d" / version
    (out / "a").mkdir(parents=True)
    (out / "b").mkdir()

    # адреса: файл -> улица -> дома [номер, индекс, код, порядок в выдаче]
    shards = defaultdict(lambda: defaultdict(list))
    buckets = defaultdict(lambda: defaultdict(lambda: [None, None, [], [], ""]))
    for i, rank, std, old, lat, lon in db.execute("SELECT id, rank, std, old, lat, lon FROM addr"):
        street, house, place, post = split(std)
        if join(street, house, place, post) != std:
            raise RuntimeError(f"Адрес не разбирается: {std}")
        for k in keys(street, house, old):
            shards[k][street, place, old].append((house, post, i, rank))
        b = buckets[i % BUCKETS][i]
        b[0], b[1], b[4] = lat, lon, std
    for a, name in db.execute("SELECT addr, name FROM flat"):
        buckets[a % BUCKETS][a][2].append(name)
    links = defaultdict(list)
    for a, d, flat in db.execute("SELECT addr, deal, flat FROM deal_addr ORDER BY date DESC, deal DESC"):
        links[a % BUCKETS].append((a, d, flat))

    pool = ThreadPoolExecutor(8)
    names = sorted(shards)
    jobs = [pool.submit((out / "a" / f"{n}.bin").write_bytes,
                        pack([[*g, h] for g, h in shards[k].items()])) for n, k in enumerate(names)]
    query = f"SELECT {', '.join(SUMMARY)}, raw FROM deal WHERE id=?"
    for n, bucket in buckets.items():
        for a, d, flat in links.get(n, ()):
            *head, raw = db.execute(query, (d,)).fetchone()
            bucket[a][3].append([flat, *head, json.loads(zlib.decompress(raw))])
        jobs.append(pool.submit((out / "b" / f"{n}.bin").write_bytes, pack(bucket)))
    for j in jobs:
        j.result()
    db.close()

    for name in ("index.html", "data.js"):
        shutil.copy(WEB / name, DIST / name)
    shutil.copytree(WEB / "vendor", DIST / "vendor", dirs_exist_ok=True)
    # meta.json пишется последним: до этого момента страница работает со старой версией
    (DIST / "meta.json").write_text(json.dumps({
        "version": version, "data_end": meta["data_end"], "deals": int(meta["deals"]),
        "buckets": BUCKETS, "shards": names, "summary": ("flat", *SUMMARY),
        "cols": {s: json.loads(meta["cols_" + s]) for s in ("tg", "zvb", "zv")},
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
