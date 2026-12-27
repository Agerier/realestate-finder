/* Предложения о продаже из официального RSS SS.com, привязанные к адресам.
   Берутся только факты (цена, площадь, адрес), ссылка на объявление и адрес миниатюры на сервере SS.com.
   Тексты объявлений и фотографии не копируются, объявления не накапливаются: в файле то, что есть в RSS сейчас.
     node ads/collect.js ПАПКА         собрать ads.json (рядом хранится geo.json - уже найденные адреса)
     node ads/collect.js --feeds       обновить список разделов ads/feeds.json */
const fs = require("fs"), path = require("path");
const Data = require("../web/data.js");
const SITE = process.env.SITE || "https://agerier.github.io/realestate-finder/", SS = "https://www.ss.com", PAUSE = 250;
const KINDS = { flats: 1, "homes-summer-residences": 2, "plots-and-lands": 3 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "open-data-reader/1.0" }, signal: AbortSignal.timeout(25000) });
      if (r.ok) return await r.text();
      if (r.status == 404) return "";
      throw Error("HTTP " + r.status);
    } catch (e) { if (i == 2) throw e; await sleep(3000 * (i + 1)); }
  }
}

/* --- список разделов: районы Риги, города, волости Рижского района --- */
async function feeds() {
  const out = [];
  const inside = async p => [...new Map([...(await get(SS + p)).matchAll(new RegExp(`href="${p}([\\w-]+)/"[^>]*>([^<]+)`, "g"))].map(m => [m[1], m[2].trim()]))].filter(([k]) => !["new", "search", "rss", "other", "flats-abroad-latvia", "all"].includes(k));
  for (const kind of Object.keys(KINDS)) {
    const root = `/lv/real-estate/${kind}/`;
    for (const [region] of await inside(root)) {
      await sleep(PAUSE);
      const whole = ["riga", "jurmala", "riga-region"].includes(region);
      // в остальных краях улица указана только в разделах городов; земля там почти всегда без адреса
      if (!whole && kind == "plots-and-lands") continue;
      for (const [place, name] of await inside(root + region + "/")) if (whole || !/pag\.|nov\.|l\. t\./.test(name)) out.push([`${kind}/${region}/${place}`, region == "riga" ? "Rīga" : region == "jurmala" ? "Jūrmala" : name]);
    }
  }
  fs.writeFileSync(path.join(__dirname, "feeds.json"), "[\n" + out.map(x => JSON.stringify(x)).join(",\n") + "\n]\n");
  console.log("Разделов:", out.length);
}

/* --- разбор RSS --- */
const plain = s => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
const num = s => { const v = parseFloat(String(s || "").replace(/[, ]/g, "")); return v > 0 ? v : 0; };
function items(xml, kind, place) {
  return [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)].map(([x]) => {
    const link = /<link>https:\/\/www\.ss\.com(\/msg\/lv\/real-estate\/[\w\/-]+\.html)<\/link>/.exec(x)?.[1], body = /<description><!\[CDATA\[([\s\S]*?)\]\]>/.exec(x)?.[1] || "";
    const photo = /src="https:\/\/i\.ss\.com(\/gallery\/[\w\/.-]+\.jpg)"/.exec(body)?.[1] || "";
    const field = {}; for (const m of body.replace(/<a [\s\S]*?<\/a>/g, "").matchAll(/([^<>:]*):\s*<b>([\s\S]*?)<\/b>\s*(?:<\/b>)*\s*(?:€|<br\s*\/>|<)/g)) field[m[1].trim()] ??= m[2].split(/<br\s*\/?>/).map(plain);
    const price = /Cena:([\s\S]*?)<br\s*\/>/.exec(body), money = price ? plain(price[1]) : "";
    if (!link || !/€$/.test(money)) return null;             // «maiņa», «pērku», аренда за месяц
    const size = field["m²"]?.[0] || "", land = field["Zem. pl."]?.[0] || "", area = s => /ha/.test(s) ? num(s) * 10000 : num(s);
    const towns = [place, ...(field["Ciems"] || []), ...(field["Pagasts"] || [])].filter(Boolean);
    return { link, photo, kind, price: num(money), m2: area(size), land: area(land), rooms: num(field["Ist."]?.[0]), floor: field["Stāvs"]?.[0] || "", street: field["Iela"]?.[0] || "", towns, date: new Date(/<pubDate>(.*?)<\/pubDate>/.exec(x)?.[1]).toISOString().slice(0, 10) };
  }).filter(x => x && x.price >= 500);
}

/* --- адрес: «Valdemāra 38» в Риге -> Krišjāņa Valdemāra iela 38 --- */
const TYPES = new Set(["iela", "prospekts", "bulvaris", "gatve", "laukums", "soseja", "krastmala", "dambis", "cels", "aleja", "linija", "skersiela", "skerslinija", "pr", "bulv", "sos", "g", "lauk", "krastm", "l"]);
const SHORT = { pr: "prospekts", bulv: "bulvaris", sos: "soseja", g: "gatve", lauk: "laukums", krastm: "krastmala" };
const fold = s => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const words = s => fold(s).match(/[\p{L}\p{N}]+/gu) || [];
function split(street) {
  const m = /^(.*?\p{L}.*?)\s+(\d+[a-zA-Z]?(?:\/\d+[a-zA-Z]?)?)(?![\d.])(?:\s*[kK]-?\s*(\d+))?(?=\s|$)/u.exec(street);
  return m && !/[а-яё]/i.test(m[1]) ? { street: words(m[1]), house: fold(m[2]), block: m[3] || "" } : null;
}
function match(q, towns, list) {
  const type = q.street.filter(w => TYPES.has(w)).map(w => SHORT[w] || w), name = q.street.filter(w => !TYPES.has(w) && w.length > 1), initials = q.street.filter(w => !TYPES.has(w) && w.length == 1 && /\p{L}/u.test(w));
  if (!name.length) return null;
  const places = towns.map(t => words(t.replace(/\b(pag|nov|l\. t)\./g, ""))).filter(t => t.length);
  const good = list.map(a => {
    const [head, ...rest] = a.std.split(", "), h = /^(.*?)\s+(\d+\S*(?:\s+k-\d+\S*)?)$/.exec(head); if (!h) return null;
    const st = words(h[1]), own = st.filter(w => !TYPES.has(w)), [house, block = ""] = fold(h[2]).split(/\s+k-/), where = words(rest.join(" "));
    if (house != q.house || !name.every(w => own.includes(w)) || !type.every(w => st.includes(w)) || !initials.every(c => own.some(w => w[0] == c && !name.includes(w)))) return null;
    if (!places.some(p => p.every(w => where.includes(w)))) return null;
    if (q.block && block != q.block) return null;
    return { id: a.id, key: h[1] + "|" + rest.slice(0, 1), extra: own.length - name.length + (type.length || st.includes("iela") ? 0 : 1), rough: block && !q.block ? 1 : 0 };
  }).filter(Boolean);
  const best = Math.min(...good.map(g => g.extra)), top = good.filter(g => g.extra == best);
  if (!top.length || new Set(top.map(g => g.key)).size > 1) return null;   // две разные улицы подходят одинаково: не гадаем
  return top.sort((a, b) => a.rough - b.rough)[0];
}
async function locate(ad) {
  const q = split(ad.street); if (!q) return null;
  const text = [q.street.map(w => SHORT[w] || w).filter(w => w.length > 1).join(" "), q.house + (q.block ? " k-" + q.block : "")].join(" ");
  for (const town of ad.towns.map(t => t.replace(/\b(pag|nov|l\. t)\./g, "").trim())) {
    const hit = match(q, [town], await Data.houses(`${text}, ${town}`)); if (!hit) continue;
    const { address: a } = await Data.deals({ addr: hit.id, flat: "", period: "1m" }); if (a.lat == null) return null;
    return [hit.id, +a.lat.toFixed(5), +a.lon.toFixed(5), a.std.replace(/, LV-\d{4}$/, ""), hit.rough];
  }
  return null;
}

const again = async (f, n = 4) => { try { return await f(); } catch (e) { if (!n) throw e; await sleep(1500); return again(f, n - 1); } };
async function main(dir) {
  const list = JSON.parse(fs.readFileSync(path.join(__dirname, "feeds.json"), "utf8")), ads = new Map(); let failed = 0;
  // два потока с паузами: около трёх запросов в секунду
  const raw = process.env.RAW;                               // для отладки: разобранные объявления из прошлого запуска
  if (raw && fs.existsSync(raw)) for (const a of JSON.parse(fs.readFileSync(raw, "utf8"))) ads.set(a.link, a);
  const queue = ads.size ? [] : [...list.entries()], work = async () => { for (let x; (x = queue.shift());) { const [, [feed, place]] = x; try { for (const ad of items(await get(`${SS}/lv/real-estate/${feed}/sell/rss/`), KINDS[feed.split("/")[0]], place)) if (!ads.has(ad.link)) ads.set(ad.link, ad); } catch (e) { failed++; if (failed < 4) console.log(feed, e.message); } await sleep(PAUSE); if (failed > 20) throw Error("SS.com не отвечает"); } };
  await Promise.all([work(), work()]);
  console.log(`Разделов ${list.length}, ошибок ${failed}, объявлений ${ads.size}`);
  if (raw) fs.writeFileSync(raw, JSON.stringify([...ads.values()]));
  if (ads.size < 500) throw Error("Подозрительно мало объявлений");
  const file = path.join(dir, "geo.json"), known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {}, geo = {};
  Data.setBase(SITE); await again(() => Data.status());
  const wait = [...ads.values()].filter(a => split(a.street)); let asked = 0;
  const find = async () => { for (let ad; (ad = wait.pop());) { const key = `${ad.street}|${ad.towns.join("|")}`; if (key in geo) { ad.at = await geo[key]; continue; } geo[key] = key in known ? known[key] : (asked++, again(() => locate(ad))); ad.at = await geo[key]; } };
  await Promise.all([find(), find(), find(), find()]);
  for (const k in geo) geo[k] = await geo[k];
  const rows = [...ads.values()].filter(a => a.at).map(a => [...a.at, a.kind, a.price, a.m2, a.land, a.rooms, a.floor, a.date, a.link, a.photo]);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(geo));
  fs.writeFileSync(path.join(dir, "ads.json"), JSON.stringify({ time: new Date().toISOString(), seen: ads.size, ads: rows }));
  const street = [...ads.values()].filter(a => a.street).length;
  console.log(`С улицей ${street}, с номером дома ${[...ads.values()].filter(a => split(a.street)).length}, найден адрес ${rows.length}, новых поисков ${asked}`);
}
module.exports = { items, split, match };
if (require.main === module) (process.argv[2] == "--feeds" ? feeds() : main(process.argv[2] || "ads/out")).catch(e => { console.error(e); process.exit(1); });
