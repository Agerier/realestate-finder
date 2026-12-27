"""Кадастр (VZD) и энергосертификаты (BIS) -> готовые файлы data/cadastre/.

Запуск: python web/cadastre.py [--raw DIR]   (DIR - уже скачанные файлы, иначе скачает около 1,3 ГБ)

k/<группа>.bin  - сведения об участках и зданиях; группа - первые 7 цифр кадастрового обозначения
p/<группа>.bin  - границы участков и контуры зданий
links.bin       - код адреса -> здания, участки; код адреса квартиры -> сведения о квартире
"""
import argparse
import csv
import gzip
import json
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.request
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from pathlib import Path

WEB = Path(__file__).resolve().parent
sys.path.insert(0, str(WEB.parent))
from common import DATA  # noqa: E402
from geo import read_dbf, read_shp, to_wgs  # noqa: E402

OUT = DATA / "cadastre"
FORMAT = 3  # увеличить, если изменился состав готовых файлов
API = "https://data.gov.lv/dati/api/3/action/package_show?id="
TEXT = "kadastra-informacijas-sistemas-atvertie-dati"
SHAPES = "kadastra-informacijas-sistemas-atverti-telpiskie-dati"
CERTS = "bis_ygdi8jmgg-bneuijz7wiwq"
CERT_OBJECTS = "bis_qbgz6cjn6lns86_-5svncq"
PARTS = ("property", "ownership", "parcel", "building", "premisegroup", "address", "encumbrance", "valuation")
_LEAF = re.compile(rb"<(\w+)>([^<]+)</")


def pack(obj):
    return gzip.compress(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0)


def unpack(path):
    return json.loads(gzip.decompress(Path(path).read_bytes()))


def number(s):
    v = float(s)
    return int(v) if v.is_integer() else round(v, 2)


def items(raw, part, muni):
    """Записи одного края: большие XML читаются кусками, без загрузки в память целиком."""
    with zipfile.ZipFile(raw / f"{part}.zip") as z:
        for info in z.infolist():
            if f"/{muni}_" not in info.filename or not info.filename.endswith(".xml"):
                continue
            tail = b""
            with z.open(info) as f:
                while chunk := f.read(1 << 22):
                    *whole, tail = (tail + chunk).split(b"ItemData><")
                    yield from whole
            yield tail


def leaves(item):
    return {k.decode(): v.decode() for k, v in _LEAF.findall(item)}


def texts(raw, muni):
    parcels, buildings, props, owner_of = {}, {}, {}, {}
    for it in items(raw, "parcel", muni):
        d = leaves(it)
        if code := d.get("ParcelCadastreNr"):
            use = re.findall(rb"<LandPurposeKindId>([^<]+)</.*?<LandPurposeArea>([\d.]+)<", it)
            parcels[code] = {"a": number(d.get("ParcelArea", 0)), "u": [[k.decode(), number(v)] for k, v in use]}
    for it in items(raw, "building", muni):
        d = leaves(it)
        if not (code := d.get("BuildingCadastreNr")):
            continue
        made = {}
        for m, name in re.findall(rb"<MaterialKindName>([^<]+)<.*?<BuildingElementName>([^<]+)<", it):
            made.setdefault(name[:4], m.decode())
        row = {"n": d.get("BuildingName"), "u": d.get("BuildingUseKindId"), "a": d.get("BuildingArea"), "f": d.get("BuildingGroundFloors"),
               "d": d.get("BuildingUndergroundFloors"), "y": d.get("BuildingExploitYear"), "w": d.get("BuildingDeprecation"),
               "g": d.get("BuildingPregCount"), "s": made.get(b"Sien"), "r": made.get(b"Jumt")}
        buildings[code] = {k: v for k, v in row.items() if v and v != "0"}
    objects = lambda code: parcels.get(code) if len(code) == 11 else buildings.get(code)

    for it in items(raw, "property", muni):
        d = leaves(it)
        if not (no := d.get("ProCadastreNr")):
            continue
        props[no] = {k: v for k, v in (("n", d.get("PropertyName")), ("z", d.get("LandbookFolioNr"))) if v}
        for code in re.findall(rb"<ObjectCadastreNrData>(\d+)<", it):
            if (o := objects(code.decode())) is not None:
                o["o"] = no
    for it in items(raw, "ownership", muni):
        d = leaves(it)
        if (p := props.get(d.get("ObjectCadastreNr"))) is not None:
            p["w"] = sorted({v.decode() for v in re.findall(rb"<PersonStatus>([^<]+)<", it)})

    flats, links = {}, defaultdict(lambda: [[], []])
    for it in items(raw, "premisegroup", muni):
        d = leaves(it)
        if (code := d.get("PremiseGroupCadastreNr")) and (var := d.get("PremiseGroupVARISCode")):
            flats[code] = [int(var), code, number(d.get("PremiseGroupArea", 0)), d.get("PremiseGroupBuildingFloor", ""),
                           int(d.get("PremiseGroupPremiseCount", 0)), None, None]
    for it in items(raw, "address", muni):
        d = leaves(it)
        code, ar = d.get("ObjectCadastreNr"), d.get("ARCode")
        if ar and code and len(code) in (11, 14):
            row = links[int(ar)][len(code) == 11]
            if code not in row:
                row.append(code)
            if (o := objects(code)) is not None and int(ar) not in o.setdefault("h", []):
                o["h"].append(int(ar))

    names = {}
    for it in items(raw, "encumbrance", muni):
        d = leaves(it)
        o, ids = objects(d.get("ObjectCadastreNr", "")), []
        for k, name in re.findall(rb"<EncumbranceKindId>(\d+)</EncumbranceKindId><EncumbranceKindName>([^<]*)<", it):
            if not k.startswith(b"8317"):  # служебные территории для расчёта кадастровой стоимости
                names[k.decode()] = name.decode()
                ids.append(k.decode())
        if o is not None and ids:
            o["e"] = sorted(set(ids))
    value = re.compile(rb"<ValueType>(\w+)</ValueType>.*?<(?:Object|Property)CadastralValue>([\d.]+)<")
    for it in items(raw, "valuation", muni):
        m = re.search(rb"<ObjectCadastreNr>(\d+)<", it)
        if not m:
            continue
        v = {k.decode(): number(x) for k, x in value.findall(it)}
        code = m[1].decode()
        if code in flats:
            flats[code][5:7] = v.get("fisc"), v.get("univ")
        elif (o := objects(code) if b">PROPERTY<" not in it[:200] else props.get(code)) is not None:
            o["v"] = [v.get("fisc"), v.get("univ"), v.get("prog")]
    return parcels, buildings, props, flats, dict(links), names


def shapes(path):
    """Группа -> [участки, здания]; кольцо - плоский список приращений в миллионных долях градуса."""
    out = defaultdict(lambda: [[], []])
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            kind = {"KKParcel.shp": 0, "KKBuilding.shp": 1}.get(name.rsplit("/", 1)[-1])
            if kind is None:
                continue
            for f, rings in zip(read_dbf(z.read(name[:-3] + "dbf")), read_shp(z.read(name))):
                packed = []
                for ring in rings:
                    flat, y0, x0 = [], 0, 0
                    for e, n in ring[:-1]:
                        lat, lon = to_wgs(e, n)
                        y, x = round(lat * 1e6), round(lon * 1e6)
                        if flat and y == y0 and x == x0:
                            continue
                        flat += (y - y0, x - x0)
                        y0, x0 = y, x
                    if len(flat) >= 6:
                        packed.append(flat)
                if packed and f["CODE"]:
                    out[f["CODE"][:7]][kind].append([f["CODE"], *packed])
    return out


def bounds(geometry):
    y1 = x1 = 10**9
    y2 = x2 = 0
    for rows in geometry:
        for _, *rings in rows:
            for r in rings:
                y = x = 0
                for i in range(0, len(r), 2):
                    y, x = y + r[i], x + r[i + 1]
                    y1, y2, x1, x2 = min(y1, y), max(y2, y), min(x1, x), max(x2, x)
    return [y1, x1, y2, x2]


def municipality(raw, tmp, muni, shp, energy):
    """Один край целиком. Файлы пишутся с пометкой края: группа изредка делится между краями."""
    parcels, buildings, props, flats, links, names = texts(raw, muni)
    if not parcels or not buildings:
        raise RuntimeError(f"Нет кадастровых данных для территории {muni}")
    groups = defaultdict(lambda: {"p": {}, "b": {}, "o": {}})
    for key, rows in (("p", parcels), ("b", buildings)):
        for code, o in rows.items():
            g = groups[code[:7]]
            g[key][code] = o
            if key == "b" and code in energy:
                o["c"] = energy[code]
            if (no := o.get("o")) and no in props:
                g["o"][no] = props[no]
    for g, body in groups.items():
        (tmp / "k" / f"{g}.{muni}").write_bytes(pack(body))
    for g, body in shapes(shp).items():
        (tmp / "p" / f"{g}.{muni}").write_bytes(pack(body))
    return muni, list(flats.values()), links, names, (len(parcels), len(buildings))


def certificates(raw):
    """Здание -> [класс, дата выдачи, действует до, отопление кВт·ч/м² в год]: самый новый действующий документ."""
    def read(name):
        with open(raw / name, encoding="utf-8-sig", newline="") as f:
            yield from csv.DictReader(f)
    objects = defaultdict(set)
    for r in read("cert_objects.csv"):
        objects[r["Energosertifikata_numurs"]].add(r["Kadastra_objekta_apzimejums"])
    best = {}
    for r in read("certs.csv"):
        klass = r["Ekas_energoefektivitates_klase"].strip()
        if r["Statuss"] != "Ir spēkā" or not klass or klass == "N/A":
            continue
        no = r["Dokumenta_numurs"]
        codes = set(re.findall(r"\d{14}", r["Objektu_identificejosie_kadastra_apzimejumi"]))
        for code in codes or (objects[no] if no.startswith("BIS") else ()):
            row = [klass, r["Izdosanas_datums"], r["Deriguma_termins"], r["Energija_apkurei_kwh_m_2_gada"]]
            if code not in best or row[1] > best[code][1]:
                best[code] = row
    if len(best) < 5000:
        raise RuntimeError(f"Подозрительно мало энергосертификатов: {len(best)}")
    return best


def sources():
    """Имя файла -> (ссылка, дата изменения)"""
    def resources(ds):
        with urllib.request.urlopen(API + ds, timeout=60) as r:
            return json.load(r)["result"]["resources"]
    found, when = {}, lambda r: r.get("last_modified") or ""
    for r in resources(TEXT):
        name = r["url"].rsplit("/", 1)[-1].lower()
        if name.removesuffix(".zip") in PARTS:
            found[name] = r["url"], when(r)
    for r in resources(SHAPES):
        if m := re.search(r"/(\d{7})_kk_shp\.zip$", r["url"]):
            found[f"{m[1]}_kk_shp.zip"] = r["url"], when(r)
    for ds, name in ((CERTS, "certs.csv"), (CERT_OBJECTS, "cert_objects.csv")):
        r = max((r for r in resources(ds) if r["format"].upper() == "CSV"), key=when)
        found[name] = r["url"], when(r)
    missing = {f"{p}.zip" for p in PARTS} - set(found)
    if missing or len(found) < 50:
        raise RuntimeError(f"На data.gov.lv не хватает кадастровых файлов: {missing or len(found)}")
    return found


def build(raw, version):
    from update_data import log
    log("Обрабатываю кадастр")
    raw, tmp = Path(raw), DATA / "cadastre.new"
    if tmp.exists():
        shutil.rmtree(tmp)
    for d in ("k", "p"):
        (tmp / d).mkdir(parents=True)
    energy, flats, links, names, total = certificates(raw), [], {}, {}, [0, 0]
    shp = sorted((p for p in raw.glob("[0-9]*_kk_shp.zip") if p.is_file()), key=lambda p: -p.stat().st_size)
    with ProcessPoolExecutor(min(os.cpu_count() or 2, 6)) as pool:
        jobs = [pool.submit(municipality, raw, tmp, p.name[:7], p, energy) for p in shp]
        for j in as_completed(jobs):
            muni, f, l, nm, count = j.result()
            flats += f
            names |= nm
            total = [a + b for a, b in zip(total, count)]
            for ar, (b, p) in l.items():
                row = links.setdefault(ar, [[], []])
                row[0] += b
                row[1] += p
    index = {}
    for d in ("k", "p"):
        parts = defaultdict(list)
        for f in (tmp / d).iterdir():
            parts[f.name[:7]].append(f)
        for g, files in parts.items():
            bodies = [unpack(f) for f in files]
            body = bodies[0]
            for other in bodies[1:]:
                for i in (body if d == "k" else (0, 1)):
                    if d == "k":
                        body[i] |= other[i]
                    else:
                        body[i] += other[i]
            if len(files) == 1:
                files[0].rename(tmp / d / f"{g}.bin")
            else:
                (tmp / d / f"{g}.bin").write_bytes(pack(body))
                for f in files:
                    f.unlink()
            if d == "p":
                index[g] = bounds(body)
    (tmp / "p" / "index.bin").write_bytes(pack(index))
    (tmp / "k" / "names.bin").write_bytes(pack(names))
    (tmp / "links.bin").write_bytes(pack({"links": links, "flats": flats}))
    if total[0] < 800_000 and len(shp) > 40:
        raise RuntimeError(f"Подозрительно мало участков: {total[0]}")
    (tmp / "version.txt").write_text(version, encoding="utf-8")
    if OUT.exists():
        shutil.rmtree(OUT)
    tmp.rename(OUT)
    size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    log(f"Кадастр готов: участков {total[0]}, зданий {total[1]}, квартир {len(flats)}, групп {len(index)}, {size / 1e6:.0f} МБ")


def update():
    from update_data import download, log
    found = sources()
    version = f"{FORMAT}|" + "|".join(f"{k}:{when}" for k, (_, when) in sorted(found.items()) if k.endswith(".zip"))
    mark = OUT / "version.txt"
    if mark.exists() and mark.read_text(encoding="utf-8") == version:
        log("Кадастр не изменился")
        return
    DATA.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DATA) as tmp:
        log("Скачиваю кадастр с data.gov.lv (около 1,3 ГБ)")

        def fetch(kv):
            folder = Path(tmp) / f"_{kv[0]}"
            folder.mkdir()
            download(kv[1][0], folder).replace(Path(tmp) / kv[0])
        with ThreadPoolExecutor(6) as ex:
            list(ex.map(fetch, found.items()))
        build(tmp, version)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", help="папка с уже скачанными файлами")
    a = ap.parse_args()
    build(a.raw, "local") if a.raw else update()
