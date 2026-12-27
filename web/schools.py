"""Учебные заведения из реестра VIIS (Izglītības un zinātnes ministrija): где на самом деле идут занятия.

Снимок лежит в web/schools.json, чтобы не спрашивать у реестра полторы тысячи карточек при каждой сборке.
При сборке одним запросом сверяется список: закрытые убираются, карточки новых докачиваются.
Полное обновление снимка: python web/schools.py
"""
import csv
import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common import tokens  # noqa: E402

URL = "https://www.viis.gov.lv/registri/iestades"
SNAPSHOT = Path(__file__).resolve().parent / "schools.json"
KINDS = {"Pirmsskolas izglītības iestāde": 1, "Vispārējās izglītības iestāde": 2, "Speciālās izglītības iestāde": 2,
         "Profesionālās pamata un vidējās izglītības iestāde": 3, "Augstākās izglītības iestāde": 3,
         "Profesionālās ievirzes izglītības iestāde": 4, "Bērnu un jauniešu interešu izglītības iestāde": 4}
PLACE, LEGAL = "Izglītības programmu īstenošanas vieta", "Juridiskā adrese"


def ask(path="", method="GET", **params):
    url = URL + path + ("?" + urllib.parse.urlencode(params) if params else "")
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, method=method, headers={"User-Agent": "open-data-reader/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(3 * (attempt + 1))


def page(**params):
    d = json.loads(ask(method="POST", search="true", json="true", **params))["data"]
    hits = d["_rows"]["hits"]
    return d["hits"], [x["_source"] for x in (hits["hits"] if isinstance(hits, dict) else hits)]


def card(row):
    """[номер, название, тип, вид, сайт, [адреса]]; адреса занятий, а если их нет - юридический"""
    d = json.loads(ask("/" + row["Id"]))["data"]
    own = {PLACE: [], LEGAL: []}
    for a in d["adreses"]:
        if a["AddressTypeName"] in own and a["AddressText"] and not a["ActiveUntil"] and a["AddressText"] not in own[a["AddressTypeName"]]:
            own[a["AddressTypeName"]].append(a["AddressText"])
    web = (d["pamatinfo"] or [{}])[0].get("HomePageUrl") or ""
    return [row["RegistrationNumber"], row["Name"].strip(), row["InstitutionTypeName"], KINDS[row["InstitutionKindName"]],
            web.strip(), own[PLACE] or own[LEGAL]]


def cards(rows):
    with ThreadPoolExecutor(4) as ex:
        return list(ex.map(card, [r for r in rows if r["InstitutionKindName"] in KINDS and r["IsClosed"] == "0"]))


def key(text):
    """Адрес без индекса и номера помещения, чтобы «IELA 1 - 5, RĪGA, LV-1050» нашёлся в реестре адресов"""
    text = re.sub(r",?\s*LV-\d{4}\s*$", "", text.strip(), flags=re.I)
    text = re.sub(r",[^,]*(rajons|priekšpilsēta)(?=, *rīga$)", "", text, flags=re.I)
    text = re.sub(r"\bpagasts\b", "pag.", re.sub(r"\bnovads\b", "nov.", text, flags=re.I), flags=re.I)
    return " ".join(tokens(re.sub(r"\s+-\s*\d+\w?(?=,|$)", "", text)))


def current():
    """Снимок, сверенный со списком реестра на сегодня"""
    known = {r[0]: r for r in json.loads(SNAPSHOT.read_text(encoding="utf-8"))}
    try:
        text = ask(search="true", json="true", export="1").decode("utf-8-sig")
        now = {r["Reģistrācijas numurs"]: r for r in csv.DictReader(io.StringIO(text), delimiter=";")
               if r["Veids"] in KINDS and r["Likvidēta"] == "Nē"}
        if len(now) < 1000:
            raise RuntimeError(f"в списке реестра только {len(now)} учреждений")
        new = [n for n in now if n not in known]
        if len(new) > 200:
            raise RuntimeError(f"новых сразу {len(new)}, обновите снимок: python web/schools.py")
        rows = [r for n in new for r in page(RegistrationNumber=n, page=1)[1] if r["RegistrationNumber"] == n]
        gone = len(known.keys() - now.keys())
        known = {n: r for n, r in known.items() if n in now} | {r[0]: r for r in cards(rows)}
        print(f"Реестр VIIS: {len(known)} учреждений, новых {len(new)}, закрытых {gone}", flush=True)
    except Exception as e:                                 # реестр недоступен - сайт выходит со снимком
        print(f"Реестр VIIS не сверен, беру снимок: {e!r}", flush=True)
    return known.values()


def load(places):
    """places: ключ адреса -> (широта, долгота). Строка: [шир, долг, название, тип, вид, адрес, сайт, номер]"""
    out, lost = [], []
    for no, name, kind, group, web, addresses in current():
        for a in addresses:
            if at := places.get(key(a)):
                out.append([*at, name, kind, group, re.sub(r",?\s*LV-\d{4}$", "", a), web, no])
            else:
                lost.append(a)
    print(f"Школы: {len(out)} мест, без координат {len(lost)}", flush=True)
    if len(out) < 1200:
        raise RuntimeError(f"Подозрительно мало школ с координатами: {len(out)}")
    return out, lost


def refresh():
    total, rows = page(page=1)
    with ThreadPoolExecutor(4) as ex:
        for _, more in ex.map(lambda n: page(page=n), range(2, total // 20 + 2)):
            rows += more
    rows = list({r["Id"]: r for r in rows}.values())
    print(f"В реестре {total}, получено {len(rows)}", flush=True)
    out = sorted(cards(rows))
    write(out)
    print(f"Снимок: {len(out)} учреждений, адресов {sum(len(x[5]) for x in out)}")


def write(rows):
    SNAPSHOT.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    refresh()
