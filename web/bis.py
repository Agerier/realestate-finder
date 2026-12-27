"""Стройки из открытых данных BIS (Būvniecības valsts kontroles birojs)."""
import csv
import json
import re
import time
import urllib.request
from collections import defaultdict
from datetime import date

from common import DATA

API = "https://data.gov.lv/dati/api/3/action/package_show?id="
CASES, OBJECTS = "bis_jlyakg7hgslonjnwyrwc6w", "bis_tln9s3hrpjlnucmjip9r3g"
STAGES = {"Iecere": 1, "Būvniecības ieceres publiskā apspriešana": 1, "Projektēšanas nosacījumu izpilde": 2,
          "Būvdarbu uzsākšanas nosacījumu izpilde": 3, "Būvdarbi": 4, "Nodošana ekspluatācijā": 5, "Ekspluatācija": 6}
KINDS = {"Jauna būvniecība": 1, "Pārbūve": 2, "Vienkāršota pārbūve": 2, "Atjaunošana": 3, "Vienkāršota atjaunošana": 3,
         "Vienkāršota fasādes atjaunošana": 4, "Nojaukšana": 5, "Restaurācija": 6, "Lietošanas veida maiņa bez pārbūves": 7}
_LINES = re.compile("inženierbūv|energoapgād|autoceļ|elektronisk", re.I)


def fetch(ds, kind="CSV"):
    """Файл хранится сутки: BIS обновляется каждый день, а сайт - дважды в месяц."""
    path = DATA / "bis" / f"{ds}.{kind.lower()}"
    if not path.exists() or time.time() - path.stat().st_mtime > 86400:
        from update_data import download
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(API + ds, timeout=60) as r:
            found = [x for x in json.load(r)["result"]["resources"] if x["format"].upper() == kind]
        new = path.parent / "new"
        new.mkdir(exist_ok=True)
        download(max(found, key=lambda x: x.get("last_modified") or "")["url"], new).replace(path)
    return path


def rows(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)


def load():
    """(код адреса -> стройки дома, список идущих строек с координатами)"""
    cases = {r["Buvniecibas_lietas_numurs"]: r for r in rows(fetch(CASES))}
    recent = str(date.today().year - 5)
    projects, active = defaultdict(dict), {}
    for r in rows(fetch(OBJECTS)):
        no = r["Buvniecibas_lietas_numurs"]
        case, kind = cases.get(no), KINDS.get(r["Buvniecibas_veids"])
        stage = case and STAGES.get(case["Aktuala_stadija"])
        if not stage or not kind or _LINES.search(case["Buvniecibas_iesnieguma_veids"]):
            continue
        day, name = case["Lietas_izveidosanas_datums"][:10], (r["Buves_nosaukums"] or case["Objekta_nosaukums"])[:120]
        if code := r["Buves_objekta_adreses_kods"]:
            projects[int(code)][no] = [no, name, kind, stage, day]
        lon, lat = r["Buves_atrasanas_vieta_geografiskais_garums"], r["Buves_atrasanas_vieta_geografiskais_platums"]
        if stage < 6 and day >= recent and lat and lon and 55 < float(lat) < 59 and 20 < float(lon) < 29:
            key = no, round(float(lat), 4), round(float(lon), 4)
            active[key] = [round(float(lat), 6), round(float(lon), 6), no, name, kind, stage, day, r["Buves_objekta_adreses_teksts"]]
    if len(projects) < 50_000:
        raise RuntimeError(f"Подозрительно мало строек с адресом: {len(projects)}")
    return ({a: sorted(v.values(), key=lambda x: x[4], reverse=True) for a, v in projects.items()}, list(active.values()))
