/* Поиск по готовым файлам сайта. Сервер не нужен: браузер сам загружает только нужные файлы. */
if (typeof module != "undefined") globalThis.Estimate = require("./estimate.js");
const Data = (() => {
  const KEY = 3, LIMIT = 12, PERIODS = { "1m": 1, "3m": 3, "6m": 6, "1y": 12, "3y": 36, "5y": 60 };
  // «iela 13A - 52», «"Muiža" - 1», «iela 13 dz. 5», «iela 13 кв. 5»; но не «33 k-2» и не «LV-1010»
  const FLAT = /(?:(?<=\d)|(?<=\d[A-Za-z])|(?<="))\s*[-–]\s*([\p{L}\p{N}_]+)|[\s,]+(?:dz|dzīv|dzīvoklis|kv|кв)\.?\s*(\d+[\p{L}\p{N}_]*)/iu;
  const LETTER = /(\d)\s+([A-Za-z])(?=\s*(?:,|$))/g;
  let meta, base = "";   // тексты ошибок (net, load, old, link) - в index.html

  const fold = s => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const tokens = s => fold(s).replace(/\bk\s*-\s*(?=\d)/g, "k").match(/[\p{L}\p{N}]+/gu) || [];

  async function get(path, opts) {
    let r;
    try { r = await fetch(base + path, opts); } catch { throw Error("net"); }
    if (!r.ok) throw Error("load");
    return r;
  }
  const cache = new Map();
  function load(path) {
    if (!cache.has(path)) {
      const p = (async () => {
        const buf = await (await get(`d/${meta.version}/${path}.bin`)).arrayBuffer(), b = new Uint8Array(buf);
        // некоторые хостинги распаковывают gzip сами
        if (b[0] != 0x1f || b[1] != 0x8b) return JSON.parse(new TextDecoder().decode(buf));
        if (!globalThis.DecompressionStream) throw Error("old");
        return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
      })();
      cache.set(path, p);
      p.catch(() => cache.delete(path));
    }
    return cache.get(path);
  }
  const building = async id => (await load("b/" + id % meta.buckets))[id];

  async function status() {
    meta = await (await get("meta.json", { cache: "no-cache" })).json();
    meta.index = new Map(meta.shards.map((k, i) => [k, i]));
    return { data_end: meta.data_end, deals: meta.deals };
  }

  /* Слова улицы, места и прежних названий считаются один раз на файл */
  const prepared = new Map();
  async function shard(n) {
    if (!prepared.has(n)) {
      const groups = await load("a/" + n);
      prepared.set(n, groups.map(([street, place, old, houses]) => ({ street, place, old, houses, now: tokens(street + " " + place), was: tokens(old) })));
    }
    return prepared.get(n);
  }

  async function findHouses(text, wholeLast) {
    const ts = tokens(text), last = ts.at(-1);
    if (ts.join("").length < 2) return [];
    const files = [...new Set(ts.map(t => meta.index.get(t.slice(0, KEY))))].filter(n => n !== undefined);
    const found = new Map();
    for (const groups of await Promise.all(files.map(shard))) for (const g of groups) {
      // слова, которых нет в улице и месте, должны найтись в номере дома или индексе
      const rest = ts.filter(t => !g.now.includes(t)), couldBe = rest.filter(t => t != last && !g.was.includes(t) && !/\d/.test(t) && t != "lv");
      if (g.street && couldBe.length) continue;
      for (const [house, post, id, rank] of g.houses) {
        if (found.has(id)) continue;
        const own = rest.length ? tokens(house + " " + post) : [], left = rest.filter(t => !own.includes(t));
        const missing = left.filter(t => !g.was.includes(t));
        let phase;
        if (!left.length) phase = 0;                       // полное совпадение с действующим адресом
        else if (!missing.length) phase = 1;               // полное совпадение с прежним названием
        else if (wholeLast || missing.some(t => t != last)) continue;
        else {
          const starts = w => w.startsWith(last);
          if (left.length == missing.length && (g.now.some(starts) || own.some(starts))) phase = 2;
          else if (g.now.some(starts) || own.some(starts) || g.was.some(starts)) phase = 3;
          else continue;
        }
        found.set(id, { id, phase, rank, old: g.old, std: [(g.street + " " + house).trim(), g.place, post].filter(Boolean).join(", ") });
      }
    }
    return [...found.values()].sort((a, b) => a.phase - b.phase || a.rank - b.rank).slice(0, LIMIT);
  }

  /* Введены улица и номер целиком, а остальное не противоречит адресу */
  function isExact(query, std) {
    const q = tokens(query), head = tokens(std.split(",")[0]), full = tokens(std);
    return head.every((t, i) => q[i] == t) && q.every(t => full.includes(t));
  }

  async function suggest({ q }) {
    q = q.replace(/\s+/g, " ").trim().slice(0, 200);
    const m = FLAT.exec(q);
    let flat = "", items = [], text = "";
    if (m) {
      flat = (m[1] || m[2]).toUpperCase();
      text = (q.slice(0, m.index) + " " + q.slice(m.index + m[0].length)).replaceAll(" ,", ",").trim();
      items = await findHouses(text, true);
    }
    if (items.length) q = text;
    else {
      flat = ""; items = await findHouses(q, false);
      const joined = q.replace(LETTER, "$1$2");            // «iela 13 a» -> «iela 13a»
      if (!items.length && joined != q) items = await findHouses(q = joined, false);
    }
    const typed = tokens(q).slice(0, -1);
    const out = await Promise.all(items.map(async a => {
      const now = tokens(a.std);
      return { id: a.id, std: a.std, flat, flat_ok: !flat || (await building(a.id))[2].includes(flat),
        old: typed.some(t => !now.includes(t)) ? a.old : "", exact: isExact(q, a.std) };
    }));
    return { items: out.sort((a, b) => b.flat_ok - a.flat_ok) };
  }

  const iso = d => d.toISOString().slice(0, 10);
  function periodStart(end, months) {
    const [y, m, d] = end.split("-").map(Number), days = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
    const last = days(y, m - months);                      // конец месяца переходит в конец месяца
    return iso(new Date(Date.UTC(y, m - 1 - months, (d == days(y, m) ? last : Math.min(d, last)) + 1)));
  }

  const opened = new Map();
  async function deals({ addr, flat, period }) {
    const b = await building(addr);
    if (!b || !PERIODS[period]) throw Error("link");
    const from = periodStart(meta.data_end, PERIODS[period]), to = meta.data_end, seen = new Map();
    for (const row of b[3]) {
      const d = Object.fromEntries(meta.summary.map((k, i) => [k, row[i]]));
      if (d.date < from || d.date > to || (flat && d.flat != flat) || seen.has(d.id)) continue;
      seen.set(d.id, d);
      opened.set(d.id, { ...d, raw: row.at(-1) });
    }
    return { address: { std: b[4], lat: b[0], lon: b[1], flat }, from, to, deals: [...seen.values()] };
  }

  async function deal({ id }) {
    const { raw, ...d } = opened.get(+id), cols = meta.cols[d.src];
    return { ...d, rows: raw.map(r => Object.fromEntries(cols.map((c, i) => [c, r[i]]))) };
  }

  /* Сделки в радиусе от точки: загружаются только клетки, которые круг задевает */
  const CELL = [0.04, 0.08];
  async function near({ lat, lon, radius }) {
    const dy = radius / 111000, dx = dy / Math.cos(lat * Math.PI / 180), names = [], have = new Set(await load("g/index"));
    for (let y = Math.floor((lat - dy) / CELL[0]); y <= Math.floor((lat + dy) / CELL[0]); y++)
      for (let x = Math.floor((lon - dx) / CELL[1]); x <= Math.floor((lon + dx) / CELL[1]); x++) if (have.has(`${y}_${x}`)) names.push(`${y}_${x}`);
    const out = [];
    for (const [houses, list] of await Promise.all(names.map(k => load("g/" + k)))) {
      const at = houses.map(([addr, lat2, lon2, std]) => ({ addr, lat: lat2, lon: lon2, std, m: Estimate.distance(lat, lon, lat2, lon2) }));
      for (const [h, id, date, obj, amount, price_m2, area, year, flat, partial] of list)
        if (at[h].m <= radius) out.push({ ...at[h], id, date, obj, amount, price_m2, area, year, flat, partial });
    }
    return out;
  }

  /* Что известно о квартире или доме из прошлых сделок: площадь и год */
  async function known({ addr, flat }) {
    const b = await building(addr), rows = b[3].map(r => Object.fromEntries(meta.summary.map((k, i) => [k, r[i]]))).filter(d => d.obj == "Dz");
    return { flats: b[2].length, area: flat ? rows.find(d => d.flat == flat && d.area)?.area : null, year: +String(rows.find(d => d.year)?.year || "").slice(0, 4) || null };
  }
  const stats = () => load("stats");

  return { status, suggest, deals, deal, near, known, stats, setBase: b => base = b };
})();
if (typeof module != "undefined") module.exports = Data;
