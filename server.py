"""Локальный сайт поиска сделок с недвижимостью Латвии. Запуск: python server.py"""
import argparse
import calendar
import json
import re
import sqlite3
import subprocess
import sys
import threading
import time
import zlib
from contextlib import closing
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from common import DB, ROOT, fold, tokens

PERIODS = {"1m": 1, "3m": 3, "6m": 6, "1y": 12, "3y": 36, "5y": 60}
LIMIT = 12
updating = threading.Lock()
last_error = ""

# «iela 13A - 52», «iela 13A-52», «"Muiža" - 1», «iela 13 dz. 5», «iela 13 кв. 5»; но не «33 k-2» и не «LV-1010»
_FLAT = re.compile(r'(?:(?<=\d)|(?<=\d[A-Za-z])|(?<="))\s*(?:-|–)\s*(\w+)'
                   r'|[\s,]+(?:dz|dzīv|dzīvoklis|kv|кв)\.?\s*(\d+\w*)', re.I)


def connect():
    db = sqlite3.connect(f"{DB.as_uri()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    return db


def months_back(d, n):
    y, m = divmod(d.year * 12 + d.month - 1 - n, 12)
    # конец месяца переходит в конец месяца: 30.11 -> 31.10, а не 30.10
    last = calendar.monthrange(y, m + 1)[1]
    at_end = d.day == calendar.monthrange(d.year, d.month)[1]
    return date(y, m + 1, last if at_end else min(d.day, last))


def find_houses(db, text, whole_last):
    ts = tokens(text)
    if not ts or len("".join(ts)) < 2:
        return []
    exact = " ".join(f'"{t}"' for t in ts)
    queries = ["t : (%s)" % exact, exact]
    if not whole_last:
        prefix = exact + "*"
        queries += ["t : (%s)" % prefix, prefix]
    ranks = []
    for q in queries:
        for (r,) in db.execute("SELECT rowid FROM addr_fts WHERE addr_fts MATCH ? "
                               "ORDER BY rowid LIMIT ?", (q, LIMIT)):
            if r not in ranks:
                ranks.append(r)
        if len(ranks) >= LIMIT:
            break
    return [db.execute("SELECT id, std, old FROM addr WHERE rank=?", (r,)).fetchone()
            for r in ranks[:LIMIT]]


def is_exact(query, std):
    """Введены улица и номер целиком, а остальное (город, край, индекс) не противоречит адресу."""
    q, head, full = tokens(query), tokens(std.split(",")[0]), tokens(std)
    return q[:len(head)] == head and all(t in full for t in q)


def suggest(db, q):
    q = re.sub(r"\s+", " ", q).strip()[:200]
    m, flat, items = _FLAT.search(q), "", []
    if m:
        flat = (m[1] or m[2]).upper()
        base = (q[:m.start()] + " " + q[m.end():]).replace(" ,", ",").strip()
        items = find_houses(db, base, True)
    if items:
        q = base
    else:
        flat, items = "", find_houses(db, q, False)
        joined = re.sub(r"(\d)\s+([A-Za-z])(?=\s*(?:,|$))", r"\1\2", q)  # «iela 13 a» -> «iela 13a»
        if not items and joined != q:
            q, items = joined, find_houses(db, joined, False)
    out = []
    for a in items:
        ok = not flat or bool(db.execute("SELECT 1 FROM flat WHERE addr=? AND name=?",
                                         (a["id"], flat)).fetchone())
        now = tokens(a["std"])
        out.append({"id": a["id"], "std": a["std"], "flat": flat, "flat_ok": ok,
                    "old": a["old"] if any(t not in now for t in tokens(q)[:-1]) else "",
                    "exact": is_exact(q, a["std"])})
    out.sort(key=lambda i: not i["flat_ok"])
    return {"items": out}


def deals(db, addr, flat, period):
    a = db.execute("SELECT * FROM addr WHERE id=?", (addr,)).fetchone()
    if not a:
        return None
    end = date.fromisoformat(meta(db)["data_end"])
    start = months_back(end, PERIODS[period]) + timedelta(days=1)
    sql = ("SELECT d.id, d.src, d.obj, d.date, d.amount, d.std, d.area, d.land, d.rooms, d.floor, "
           "d.year, d.share, d.nobj, d.price_m2, x.flat FROM deal_addr x JOIN deal d ON d.id=x.deal "
           "WHERE x.addr=? AND x.date>=? AND x.date<=?")
    args = [addr, start.isoformat(), end.isoformat()]
    if flat:
        sql += " AND x.flat=?"
        args.append(flat)
    rows = db.execute(sql + " ORDER BY x.date DESC, d.id DESC", args)
    seen = {}
    for r in rows:
        seen.setdefault(r["id"], dict(r))
    return {"address": {"std": a["std"], "lat": a["lat"], "lon": a["lon"], "flat": flat},
            "from": start.isoformat(), "to": end.isoformat(), "deals": list(seen.values())}


def deal(db, did):
    d = db.execute("SELECT * FROM deal WHERE id=?", (did,)).fetchone()
    if not d:
        return None
    cols = json.loads(meta(db)["cols_" + d["src"]])
    rows = [dict(zip(cols, r)) for r in json.loads(zlib.decompress(d["raw"]))]
    return {**{k: d[k] for k in d.keys() if k != "raw"}, "rows": rows}


def meta(db):
    return dict(db.execute("SELECT k, v FROM meta").fetchall())


def status():
    busy = updating.locked()
    if not DB.exists():
        return {"ready": False, "updating": busy, "error": last_error}
    with closing(connect()) as db:
        m = meta(db)
    return {"ready": True, "updating": busy, "data_end": m["data_end"], "deals": int(m["deals"])}


def refresh():
    """Обновление идёт отдельным процессом, сайт в это время работает на старой базе."""
    global last_error
    with updating:
        r = subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "update_data.py"), "--if-new"],
                           stderr=subprocess.PIPE, text=True, encoding="utf-8")
        last_error = (r.stderr.strip().splitlines() or ["неизвестная ошибка"])[-1] if r.returncode else ""
        if r.returncode:
            print("Обновление не удалось:", r.stderr, flush=True)


def refresh_loop():
    while True:
        refresh()
        time.sleep(24 * 3600 if DB.exists() else 60)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path == "/":
                return self.reply(200, (ROOT / "static/index.html").read_bytes(), "text/html")
            if url.path == "/api/status":
                return self.json(200, status())
            handler = {"/api/suggest": lambda db: suggest(db, q.get("q", "")),
                       "/api/deals": lambda db: deals(db, int(q["addr"]), q.get("flat", ""), q["period"]),
                       "/api/deal": lambda db: deal(db, int(q["id"]))}.get(url.path)
            if not handler:
                return self.json(404, {"error": "Не найдено"})
            if not DB.exists():
                return self.json(503, {"error": "Данные ещё загружаются"})
            with closing(connect()) as db:
                res = handler(db)
            self.json(200 if res else 404, res or {"error": "Не найдено"})
        except (KeyError, ValueError, OverflowError):
            self.json(400, {"error": "Неверный запрос"})
        except sqlite3.Error as e:
            print("Ошибка базы:", e, flush=True)
            self.json(500, {"error": "Ошибка базы данных, попробуйте ещё раз"})

    def json(self, code, obj):
        self.reply(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json")

    def reply(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-update", action="store_true", help="не проверять обновления данных")
    a = ap.parse_args()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    if not a.no_update:
        threading.Thread(target=refresh_loop, daemon=True).start()
    print(f"Сайт открыт: http://localhost:{a.port}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
