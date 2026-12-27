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

  /* Кадастр: группа - первые 7 цифр обозначения */
  const groups = () => load("p/index"), shapes = g => load("p/" + g), limitNames = () => load("k/names");
  async function cadastre(codes) {
    const out = { p: {}, b: {}, o: {} }, have = await groups();
    for (const body of await Promise.all([...new Set(codes.map(c => c.slice(0, 7)))].filter(g => have[g]).map(g => load("k/" + g)))) for (const k in out) Object.assign(out[k], body[k]);
    return out;
  }
  async function address(id) { const b = await building(id); return b && { id, std: b[4] }; }
  async function findCadastre(code) {
    const kad = await cadastre([code]), b = kad.b[code.slice(0, 14)], p = kad.p[code.slice(0, 11)], items = [];
    for (const h of [...new Set([...(code.length > 11 && b?.h || []), ...(code.length == 11 && p?.h || [])])].slice(0, 6)) { const a = await address(h); if (a) items.push({ ...a, flat: "", flat_ok: true, old: "", exact: false }); }
    if (p) items.push({ cad: code.slice(0, 11), std: code.slice(0, 11), flat: "", flat_ok: true, old: "", exact: true });
    else if (code.length == 11) for (const [k, x] of Object.entries(kad.p)) if (x.o == code && items.length < LIMIT) items.push({ cad: k, std: k, flat: "", flat_ok: true, old: "", exact: false });
    return items;
  }

  async function suggest({ q }) {
    q = q.replace(/\s+/g, " ").trim().slice(0, 200);
    const code = q.replace(/[\s-]/g, "");
    if (/^\d{11}(\d{3}){0,2}$/.test(code)) return { items: await findCadastre(code) };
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
    return { address: { std: b[4], lat: b[0], lon: b[1], flat, units: b[5], houses: b[6], parcels: b[7], projects: b[8] }, ...select(b[3], flat, period) };
  }
  function select(rows, flat, period) {
    const from = periodStart(meta.data_end, PERIODS[period]), to = meta.data_end, seen = new Map();
    for (const row of rows) {
      const d = Object.fromEntries(meta.summary.map((k, i) => [k, row[i]]));
      if (d.date < from || d.date > to || (flat && d.flat != flat) || seen.has(d.id)) continue;
      seen.set(d.id, d);
      opened.set(d.id, { ...d, raw: row.at(-1) });
    }
    return { from, to, deals: [...seen.values()] };
  }
  /* Участок по кадастровому обозначению: здесь видны и сделки, у которых в источнике нет адреса */
  async function parcel({ cad, period }) {
    const kad = await cadastre([cad]);
    if (!kad.p[cad] || !PERIODS[period]) throw Error("link");
    const g = cad.slice(0, 7), shape = (await shapes(g))[0].find(r => r[0] == cad), pts = [];
    if (shape) { let y = 0, x = 0; for (let i = 0; i < shape[1].length; i += 2) pts.push([y += shape[1][i], x += shape[1][i + 1]]); }
    const mid = i => pts.length ? (Math.min(...pts.map(p => p[i])) + Math.max(...pts.map(p => p[i]))) / 2e6 : null;
    const rows = (await load("m/index")).includes(g) ? (await load("m/" + g))[cad] || [] : [];
    return { address: { std: cad, cad, lat: mid(0), lon: mid(1), flat: "", houses: [], parcels: [cad], projects: [] }, ...select(rows, "", period) };
  }

  async function deal({ id }) {
    const { raw, ...d } = opened.get(+id), cols = meta.cols[d.src];
    return { ...d, rows: raw.map(r => Object.fromEntries(cols.map((c, i) => [c, r[i]]))) };
  }

  /* Сделки в радиусе от точки: загружаются только клетки, которые круг задевает */
  const CELL = [0.04, 0.08];
  async function cells(dir, { lat, lon, radius }) {
    const dy = radius / 111000, dx = dy / Math.cos(lat * Math.PI / 180), names = [], have = new Set(await load(dir + "/index"));
    for (let y = Math.floor((lat - dy) / CELL[0]); y <= Math.floor((lat + dy) / CELL[0]); y++)
      for (let x = Math.floor((lon - dx) / CELL[1]); x <= Math.floor((lon + dx) / CELL[1]); x++) if (have.has(`${y}_${x}`)) names.push(`${y}_${x}`);
    return Promise.all(names.map(k => load(dir + "/" + k)));
  }
  async function sites({ lat, lon, radius }) {
    const rows = (await cells("c", { lat, lon, radius })).flat().map(([y, x, no, name, kind, stage, date, where]) => ({ lat: y, lon: x, no, name, kind, stage, date, where, m: Estimate.distance(lat, lon, y, x) }));
    const seen = new Set();                                 // у одной стройки бывает много объектов, берётся ближайший
    return rows.filter(s => s.m <= radius).sort((a, b) => a.m - b.m).filter(s => !seen.has(s.no) && seen.add(s.no));
  }
  async function near({ lat, lon, radius }) {
    const out = [];
    for (const [houses, list] of await cells("g", { lat, lon, radius })) {
      const at = houses.map(([addr, lat2, lon2, std]) => ({ addr, lat: lat2, lon: lon2, std, m: Estimate.distance(lat, lon, lat2, lon2) }));
      for (const [h, id, date, obj, amount, price_m2, area, year, flat, partial] of list)
        if (at[h].m <= radius) out.push({ ...at[h], id, date, obj, amount, price_m2, area, year, flat, partial });
    }
    return out;
  }

  /* Что известно о квартире или доме из прошлых сделок: площадь и год */
  async function known({ addr, flat }) {
    const b = await building(addr), rows = b[3].map(r => Object.fromEntries(meta.summary.map((k, i) => [k, r[i]]))).filter(d => d.obj == "Dz");
    return { flats: b[2].length, area: flat ? rows.find(d => d.flat == flat && d.area)?.area || b[5][flat]?.[1] : null, year: +String(rows.find(d => d.year)?.year || "").slice(0, 4) || null };
  }
  const stats = () => load("stats"), risks = () => load("risks"), around = () => load("around");
  /* Остановки в радиусе: [{ m: метры, r: [широта, долгота, название, вид, маршруты, отправлений в среду] }] */
  async function stops({ lat, lon, radius }) {
    return (await cells("s", { lat, lon, radius })).flat().map(r => ({ r, m: Estimate.distance(lat, lon, r[0], r[1]) })).filter(x => x.m <= radius);
  }

  return { status, suggest, houses: text => findHouses(text, true), deals, deal, parcel, near, known, stats, risks, around, stops, sites, groups, shapes, cadastre, limitNames, address, setBase: b => base = b };
})();
if (typeof module != "undefined") module.exports = Data;
