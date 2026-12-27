"""Скачивает открытые данные VZD с data.gov.lv и собирает локальную базу SQLite.

Запуск:  python update_data.py            - скачать и пересобрать базу
         python update_data.py --raw DIR  - собрать из уже скачанных файлов
"""
import argparse
import csv
import gzip
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import time
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from common import DATA, DB, fold, strip_postcode, tokens

API = "https://data.gov.lv/dati/api/3/action/package_show?id="
KEEP_YEARS = 5

# ключ: (набор данных, шаблон имени файла). Имена файлов сделок меняются каждый месяц.
SOURCES = {
    "tg": ("darijumi-ar-telpu-grupam", r"tg_darijumi_[\d-]+\.csv"),
    "zvb": ("darijumi-ar-zemes-vienibam-un-buvem", r"zvb_darijumi_[\d-]+\.csv"),
    "zv": ("darijumi-ar-zemes-vienibam", r"zv_darijumi_[\d-]+\.csv"),
    "eka": ("varis-atvertie-dati", r"aw_eka\.csv"),
    "dziv": ("varis-atvertie-dati", r"aw_dziv\.csv"),
    "iela_his": ("varis-atvertie-dati", r"aw_iela_his\.csv"),
}
DEALS = ("tg", "zvb", "zv")

# Бывший Рижский район
PIERIGA = ("Ādažu nov.", "Ķekavas nov.", "Mārupes nov.", "Olaines nov.", "Ropažu nov.",
           "Salaspils nov.", "Saulkrastu nov.", "Siguldas nov.")


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def find_sources():
    """Находит актуальные ссылки через API портала."""
    packages, found = {}, {}
    for key, (ds, pattern) in SOURCES.items():
        if ds not in packages:
            with urllib.request.urlopen(API + ds, timeout=60) as r:
                packages[ds] = json.load(r)["result"]["resources"]
        hits = [r for r in packages[ds]
                if re.fullmatch(pattern, r["url"].rsplit("/", 1)[-1], re.I)]
        if not hits:
            raise RuntimeError(f"На data.gov.lv не найден файл для '{key}' в наборе {ds}")
        found[key] = max(hits, key=lambda r: r.get("last_modified") or "")
    return found


def deals_version(found):
    return "|".join(f"{k}:{found[k]['url'].rsplit('/', 1)[-1]}:{found[k].get('last_modified')}"
                    for k in DEALS)


def download(url, folder):
    path = Path(folder) / url.rsplit("/", 1)[-1]
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"Accept-Encoding": "gzip", "User-Agent": "open-data-reader/1.0"})
            with urllib.request.urlopen(req, timeout=120) as r, open(path, "wb") as out:
                zipped = r.headers.get("Content-Encoding") == "gzip"
                shutil.copyfileobj(gzip.GzipFile(fileobj=r) if zipped else r, out, 1 << 20)
                expected = r.headers.get("Content-Length")
            if not zipped and expected and path.stat().st_size != int(expected):
                raise OSError("файл скачан не полностью")
            return path
        except OSError:
            if attempt == 2:
                raise
            time.sleep(3)


def read_csv(path):
    f = open(path, encoding="utf-8-sig", newline="")
    r = csv.reader(f)
    head = next(r)
    return head, {c: i for i, c in enumerate(head)}, r


def require(path, cols, needed):
    missing = [c for c in needed if c not in cols]
    if missing:
        raise RuntimeError(f"В файле {Path(path).name} изменился формат, нет колонок: {missing}")


def num(s):
    try:
        return float(s.replace(",", "."))
    except ValueError:
        return None


def iso(s):
    m = re.fullmatch(r"(\d\d)\.(\d\d)\.(\d{4})", s)
    return f"{m[3]}-{m[2]}-{m[1]}" if m else s[:10]


def natural(s):
    """Ключ сортировки, при котором дом 2 идёт раньше дома 10."""
    return [(0, int(t), "") if t.isdecimal() else (1, 0, t)
            for t in re.findall(r"\d+|[^\W\d_]+", fold(s))]


def priority(std):
    parts = [p.strip() for p in strip_postcode(std).split(",")]
    if parts[-1] == "Rīga":
        return 0
    if parts[-1] == "Jūrmala":
        return 1
    return 2 if parts[-1] in PIERIGA else 3


SCHEMA = """
PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE addr(id INTEGER PRIMARY KEY, rank INT UNIQUE, std TEXT, old TEXT, lat REAL, lon REAL);
-- rowid = addr.rank: выдача сразу идёт в нужном порядке (Рига, Юрмала, Пиерига, остальные)
CREATE VIRTUAL TABLE addr_fts USING fts5(t, old, content='', prefix='1 2 3');
CREATE TABLE flat(addr INT, name TEXT, code INT, PRIMARY KEY(addr, name)) WITHOUT ROWID;
CREATE TABLE deal(id INTEGER PRIMARY KEY, src TEXT, obj TEXT, date TEXT, amount REAL, std TEXT,
  cad TEXT, area REAL, land REAL, rooms TEXT, floor TEXT, year TEXT, share TEXT,
  nobj INT, price_m2 REAL, raw BLOB);
CREATE TABLE deal_addr(addr INT, date TEXT, deal INT, flat TEXT,
  PRIMARY KEY(addr, date, deal, flat)) WITHOUT ROWID;
"""


def load_addresses(db, files):
    """Действующие адреса. Возвращает словари: адрес -> дом и адрес -> (дом, квартира)."""
    old = {}
    _, c, rows = read_csv(files["iela_his"])
    require(files["iela_his"], c, ["KODS", "NOSAUKUMS"])
    for r in rows:
        old.setdefault(r[c["KODS"]], set()).add(r[c["NOSAUKUMS"]])

    houses, addr = {}, []
    _, c, rows = read_csv(files["eka"])
    require(files["eka"], c, ["KODS", "STATUSS", "VKUR_CD", "STD", "DD_N", "DD_E"])
    kods, st, parent, std_i, n, e = (c[x] for x in ("KODS", "STATUSS", "VKUR_CD", "STD", "DD_N", "DD_E"))
    for r in rows:
        if r[st] != "EKS":
            continue
        std, i = r[std_i], int(r[kods])
        key = fold(strip_postcode(std))
        houses[key] = i
        now = " ".join(tokens(std))
        olds = sorted(o for o in old.get(r[parent], ()) if " ".join(tokens(o)) not in now)
        addr.append((i, std, "; ".join(olds), num(r[n]), num(r[e])))
    addr.sort(key=lambda a: (priority(a[1]), natural(a[1])))
    db.executemany("INSERT INTO addr VALUES(?,?,?,?,?,?)",
                   ((a[0], rank, *a[1:]) for rank, a in enumerate(addr, 1)))
    db.executemany("INSERT INTO addr_fts(rowid,t,old) VALUES(?,?,?)",
                   ((rank, " ".join(tokens(a[1])), " ".join(tokens(a[2])))
                    for rank, a in enumerate(addr, 1)))

    flats, codes, live = {}, [], {a[0] for a in addr}
    _, c, rows = read_csv(files["dziv"])
    require(files["dziv"], c, ["KODS", "STATUSS", "VKUR_CD", "NOSAUKUMS", "STD"])
    kods, st, parent, name, std_i = (c[x] for x in ("KODS", "STATUSS", "VKUR_CD", "NOSAUKUMS", "STD"))
    for r in rows:
        if r[st] == "EKS" and int(r[parent]) in live:
            flats[fold(strip_postcode(r[std_i]))] = (int(r[parent]), r[name].upper())
            codes.append((int(r[parent]), r[name].upper(), int(r[kods])))
    db.executemany("INSERT OR IGNORE INTO flat VALUES(?,?,?)", codes)
    log(f"Адресов домов: {len(addr)}, квартир и помещений: {len(flats)}")
    return houses, flats


_FLAT = re.compile(r"^(.*?) - ([^,\s]+)(,.*)$")


def locate(std, houses, flats):
    key = fold(strip_postcode(std))
    if key in flats:
        return flats[key]
    if key in houses:
        return houses[key], ""
    m = _FLAT.match(key)  # квартиры нет в реестре (например, снята с учёта), но дом есть
    if m and m[1] + m[3] in houses:
        return houses[m[1] + m[3]], m[2].upper()
    return None


def summarize(src, c, rows):
    """Краткие поля для списка. Цена за м2 только там, где она однозначна."""
    g = lambda col: rows[0][c[col]] if col in c else ""
    amount, land = num(g("DeaAmount")), num(g("ParTotalArea"))
    area = rooms = floor = None
    share, price = "", None
    pick = {"tg": ("PregCadNr", "PregShareParts", "PregNrOfShares"),
            "zvb": ("BuiCadNr", "BuiShareParts", "BuiNrOfShares"),
            "zv": ("ProCadNr", "ParShareParts", "ParNrOfShares")}[src]
    if src == "zv":
        nobj = int(num(g("ParCount")) or 1)
    else:
        nobj = len({r[c[pick[0]]] for r in rows if r[c[pick[0]]]}) or 1
    parts = {(num(r[c[pick[1]]]), num(r[c[pick[2]]])) for r in rows}
    parts = {(a, b) for a, b in parts if a and b}
    if any(a != b for a, b in parts):  # у разных объектов одной сделки доли могут отличаться
        share = "%.0f/%.0f" % parts.pop() if len(parts) == 1 else "разные"
    if src == "tg":
        area = num(g("FlatTotalArea")) or num(g("PregTotalArea"))
        rooms, lo, hi = g("PreCount"), g("PregFloorMin"), g("PregFloorMax")
        floor = lo if lo == hi else f"{lo}–{hi}"
        if nobj == 1 and not share and area:
            price = amount / area
    elif src == "zvb":
        area = num(g("BuiTotalArea")) if nobj == 1 else None
    elif land:
        price = amount / land  # площадь земли в данных уже пересчитана на проданную долю
    if nobj > 1 and src != "zv":
        area, rooms, floor = None, None, None
    return area, land, rooms, floor, g("BuiExploitYear"), share, nobj, price


def load_deals(db, src, path, since, houses, flats):
    head, c, rows = read_csv(path)
    require(path, c, ["DeaId", "ObjType", "ProCadNr", "Std", "DeaDate", "DeaAmount", "ParTotalArea",
                      "ParShareParts", "ParNrOfShares", "CuprPersType", "PrevPersType"])
    db.execute("INSERT INTO meta VALUES(?,?)", ("cols_" + src, json.dumps(head)))
    groups, di, ii = {}, c["DeaDate"], c["DeaId"]
    for r in rows:
        r[di] = iso(r[di])
        if r[di] >= since:
            groups.setdefault(r[ii], []).append(r)
    deals, links, unlinked = [], set(), 0
    for did, rs in groups.items():
        f, i = rs[0], int(did)
        found = {loc for r in rs if (loc := locate(r[c["Std"]], houses, flats))}
        unlinked += not found
        links.update((a, f[di], i, fl) for a, fl in found)
        raw = zlib.compress(json.dumps(rs, ensure_ascii=False, separators=(",", ":")).encode())
        deals.append((i, src, f[c["ObjType"]], f[di], num(f[c["DeaAmount"]]), f[c["Std"]],
                      f[c["ProCadNr"]], *summarize(src, c, rs), raw))
    db.executemany("INSERT INTO deal VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", deals)
    db.executemany("INSERT INTO deal_addr VALUES(?,?,?,?)", links)
    log(f"{src}: сделок {len(deals)}, без точного адреса {unlinked}")
    return len(deals), unlinked


def data_end(path):
    """Конец периода из имени файла: tg_darijumi_01012016-30112026.csv -> 2026-11-30."""
    m = re.search(r"-(\d\d)(\d\d)(\d{4})\.csv$", str(path))
    if not m:
        raise RuntimeError(f"Не удалось определить период данных по имени файла {path}")
    return date(int(m[3]), int(m[2]), int(m[1]))


def build(files, version):
    DATA.mkdir(exist_ok=True)
    end = min(data_end(files[k]) for k in DEALS)
    since = f"{end.year - KEEP_YEARS}-{end.month:02d}-01"
    tmp = DATA / "building.db"
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    try:
        db.executescript(SCHEMA)
        log("Загружаю реестр адресов")
        houses, flats = load_addresses(db, files)
        total = unlinked = 0
        for k in DEALS:
            n, u = load_deals(db, k, files[k], since, houses, flats)
            total, unlinked = total + n, unlinked + u
        if not total or unlinked > total * 0.4:
            raise RuntimeError(f"Подозрительные данные: сделок {total}, без адреса {unlinked}")
        db.executemany("INSERT INTO meta VALUES(?,?)", [
            ("version", version), ("data_end", end.isoformat()), ("deals", str(total)),
            ("unlinked", str(unlinked)), ("built", date.today().isoformat())])
        db.commit()
    finally:
        db.close()
    for _ in range(50):  # в Windows замена не проходит, пока файл читает запрос
        try:
            os.replace(tmp, DB)
            break
        except PermissionError:
            time.sleep(0.2)
    else:
        raise RuntimeError("Не удалось заменить базу: файл занят")
    log(f"Готово: {DB} ({DB.stat().st_size / 1e6:.0f} МБ), данные по {end:%d.%m.%Y}")


def update(only_if_new=False):
    found = find_sources()
    version = deals_version(found)
    if only_if_new and DB.exists():
        db = sqlite3.connect(DB)
        row = db.execute("SELECT v FROM meta WHERE k='version'").fetchone()
        db.close()
        if row and row[0] == version:
            log("Новых данных нет")
            return
    DATA.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DATA) as tmp:
        log("Скачиваю данные с data.gov.lv (около 500 МБ)")
        with ThreadPoolExecutor(4) as ex:
            paths = list(ex.map(lambda r: download(r["url"], tmp), found.values()))
        build(dict(zip(found, paths)), version)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", help="папка с уже скачанными CSV")
    ap.add_argument("--if-new", action="store_true", help="обновлять, только если есть новые данные")
    a = ap.parse_args()
    if a.raw:
        names = list(Path(a.raw).iterdir())
        build({k: next(p for p in names if re.fullmatch(pat, p.name, re.I))
               for k, (_, pat) in SOURCES.items()}, "local")
    else:
        update(a.if_new)
