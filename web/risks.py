"""Точки рисков: загрязнённые места (LVĢMC) и деградирующие здания (Rīgas dome)."""
import csv
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from bis import fetch  # noqa: E402
from geo import read_dbf  # noqa: E402


def load():
    """{"dirty": [[шир, долг, загрязнено?, название, тип, номер, [точки]]], "ruins": [[шир, долг, класс, адрес, обозначение здания]]}"""
    places = defaultdict(list)
    with open(fetch("piesarnotas-un-potenciali-piesarnotas-vietas"), encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            try:
                lat, lon = (float(r[k].replace(",", ".")) for k in ("Koordinātas Zpl", "Koordinātas Ag"))
            except ValueError:
                continue
            if 55 < lat < 59 and 20 < lon < 29:
                places[r["Vietas reģistrācijas numurs"]].append((lat, lon, r))
    dirty = []
    for no, pts in places.items():
        r = pts[0][2]
        # у места бывает несколько точек контура, среди них встречаются опечатки
        dirty.append([round(sum(p[i] for p in pts) / len(pts), 6) for i in (0, 1)]
                     + [int(r["Kategorija"].startswith("Piesārņota")), r["Vietas nosaukums"].strip(),
                        r["Piesārņotās vietas tips"].strip(), no, [[p[0], p[1]] for p in pts] if len(pts) > 1 else []])
    ruins = []
    with zipfile.ZipFile(fetch("vidi-degradejosas-buves-riga", "SHP")) as z:
        rows = read_dbf(z.read(next(n for n in z.namelist() if n.endswith(".dbf"))), "iso8859-13")
    for r in rows:
        if not r["klasifikac"]:                            # ещё проверяются, решения о классе нет
            continue
        try:
            lat, lon = map(float, r["koordinate"].split(","))
        except ValueError:
            continue
        ruins.append([round(lat, 6), round(lon, 6), r["klasifikac"], r["adrese"], r["cadastrena"]])
    if len(dirty) < 2000 or len(ruins) < 500:
        raise RuntimeError(f"Подозрительно мало точек рисков: {len(dirty)} и {len(ruins)}")
    return {"dirty": dirty, "ruins": ruins}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    from geo import to_lks
    d = load()
    print(len(d["dirty"]), len(d["ruins"]), Counter(x[4] for x in d["dirty"]).most_common(20), d["ruins"][:3])
    far = []
    for x in d["dirty"]:
        p = [to_lks(*q) for q in x[6]]
        if p:
            s = max(max(q[i] for q in p) - min(q[i] for q in p) for i in (0, 1))
            if s > 2000:
                far.append((round(s), x[3]))
    print("разброс точек больше 2 км:", len(far), sorted(far)[-5:])
