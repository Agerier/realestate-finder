"""Остановки и станции: какие маршруты останавливаются и сколько отправлений в обычную среду (файлы GTFS перевозчиков)."""
import csv
import io
import json
import re
import sys
import time
import urllib.request
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common import DATA  # noqa: E402

RIGA = "https://data.gov.lv/dati/api/3/action/package_show?id=marsrutu-saraksti-rigas-satiksme-sabiedriskajam-transportam"
MIRROR = "https://gsvalbe.id.lv/pieturas/dati/gtfs/"
# имя -> (что показать, если файл не скачался, ссылка)
FEEDS = {
    "riga": ("Rīga", None),
    "regional": ("Latvija", "https://www.atd.lv/sites/default/files/GTFS/gtfs-latvia-lv.zip"),
    "train": ("Vivi", "https://vivi.lv/uploads/GTFS.zip"),
    "daugavpils": ("Daugavpils", "https://satiksme.daugavpils.lv/saraksti/GTFS.zip"),
    "liepaja": ("Liepāja", "https://marsruti.lv/liepaja/liepaja/gtfs.zip"),
    "rezekne": ("Rēzekne", "https://marsruti.lv/rezekne/rezekne/gtfs.zip"),
    "jelgava": ("Jelgava", "https://data.lvnap.lv/jap/gtfs-lv-jap.zip"),
    # эти перевозчики сами файлов не публикуют, собирает Gustavs Švalbe (pieturas.lv)
    "jurmala": ("Jūrmala", MIRROR + "jurmala.zip"), "ventspils": ("Ventspils", MIRROR + "ventspils.zip"),
    "valmiera": ("Valmiera", MIRROR + "valmiera.zip"), "jekabpils": ("Jēkabpils", MIRROR + "jekabpils.zip"),
}
NEEDED = {"riga", "regional", "train"}
TRAM, TROLLEY, BUS, REGIONAL, TRAIN = 1, 2, 3, 4, 5
KIND = {"0": TRAM, "900": TRAM, "11": TROLLEY, "800": TROLLEY, "2": TRAIN}


def rows(z, name):
    found = next((n for n in z.namelist() if n.rsplit("/", 1)[-1] == name), None)
    if not found:
        return
    with z.open(found) as f:
        r = csv.reader(io.TextIOWrapper(f, "utf-8-sig"), skipinitialspace=True)
        head = [x.strip() for x in next(r)]
        for row in r:
            if row:
                yield dict(zip(head, (x.strip() for x in row)))


def fetch(name):
    path = DATA / "gtfs" / f"{name}.zip"
    if path.exists() and time.time() - path.stat().st_mtime < 86400:
        return path
    from update_data import download
    url = FEEDS[name][1]
    if not url:
        with urllib.request.urlopen(RIGA, timeout=60) as r:
            files = [x for x in json.load(r)["result"]["resources"] if re.search(r"marsrutusaraksti\d\d_\d{4}\.zip$", x["url"])]
        url = max(files, key=lambda x: re.search(r"(\d\d)_(\d{4})\.zip$", x["url"]).group(2, 1))["url"]
    new = path.parent / f"{name}.new"
    new.mkdir(parents=True, exist_ok=True)
    download(url, new).replace(path)
    return path


def service_days(z):
    """Рейсы самой загруженной среды из ближайших шести: праздник или смена расписания не искажают счёт"""
    calendar, changes, trips = list(rows(z, "calendar.txt")), defaultdict(list), list(rows(z, "trips.txt"))
    for c in rows(z, "calendar_dates.txt"):
        changes[c["date"]].append((c["service_id"], c["exception_type"]))
    first, best = date.today() + timedelta((2 - date.today().weekday()) % 7), {}
    for week in range(6):
        day = (first + timedelta(7 * week)).strftime("%Y%m%d")
        active = {c["service_id"] for c in calendar if c["wednesday"] == "1" and c["start_date"] <= day <= c["end_date"]}
        for service, kind in changes[day]:
            (active.add if kind == "1" else active.discard)(service)
        run = {t["trip_id"]: t["route_id"] for t in trips if t["service_id"] in active}
        if len(run) > len(best):
            best = run
    return best


def read(name, path):
    """[[широта, долгота, название, вид, [маршруты], отправлений в среду]]"""
    with zipfile.ZipFile(path) as z:
        routes = {}
        for r in rows(z, "routes.txt"):
            kind = REGIONAL if name == "regional" and r["route_type"] == "3" else KIND.get(r["route_type"], BUS)
            routes[r["route_id"]] = kind, (r["route_long_name"] if kind == TRAIN else r["route_short_name"]) or r["route_long_name"]
        run, calls = service_days(z), defaultdict(list)
        for s in rows(z, "stop_times.txt"):
            if s["trip_id"] in run:
                calls[s["trip_id"]].append((int(s["stop_sequence"]), s["stop_id"]))
        at = defaultdict(Counter)
        for trip, seq in calls.items():
            for _, stop in sorted(seq)[:-1]:               # на конечной только высаживают
                at[stop][run[trip]] += 1
        out = []
        for s in rows(z, "stops.txt"):
            by_kind = defaultdict(Counter)
            for route, n in at.get(s["stop_id"], {}).items():
                kind, label = routes[route]
                by_kind[kind][label] += n
            lat, lon = float(s["stop_lat"] or 0), float(s["stop_lon"] or 0)
            if 55 < lat < 59 and 20 < lon < 29:
                out += [[round(lat, 5), round(lon, 5), s["stop_name"], kind, sorted(c, key=natural), sum(c.values())]
                        for kind, c in by_kind.items()]
    return out


def natural(s):
    return [(0, int(x), "") if x.isdigit() else (1, 0, x) for x in re.findall(r"\d+|\D+", s)]


def load():
    """(остановки, города без данных)"""
    def get(name):
        try:
            return fetch(name)
        except Exception as e:
            if name in NEEDED:
                raise
            print(f"Расписание {name} не скачалось: {e!r}", flush=True)
    with ThreadPoolExecutor(6) as ex:
        paths = dict(zip(FEEDS, ex.map(get, FEEDS)))
    out, missing = [], []
    with ProcessPoolExecutor(4) as ex:
        jobs = {n: ex.submit(read, n, p) for n, p in paths.items() if p}
        for name in FEEDS:
            try:
                got = jobs[name].result() if name in jobs else []
            except Exception as e:
                if name in NEEDED:
                    raise
                print(f"Расписание {name} не читается: {e!r}", flush=True)
                got = []
            if not got:
                missing.append(FEEDS[name][0])
            print(f"{name}: {len(got)} остановок, {sum(x[5] for x in got)} отправлений", flush=True)
            out += got
    if len(out) < 8000 or set(missing) & {FEEDS[n][0] for n in NEEDED}:
        raise RuntimeError(f"Подозрительно мало остановок: {len(out)}, пусто: {missing}")
    return out, missing


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    t = time.time()
    found, empty = load()
    print(len(found), empty, Counter(x[3] for x in found), f"{time.time() - t:.0f} с")
    for x in found:
        if x[2] in ("Centrāltirgus", "Stacija", "Rīga"):
            print(x)
