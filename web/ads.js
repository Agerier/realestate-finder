/* Вкладка «Продаётся»: свежие объявления из RSS SS.com. Файл собирает ads/collect.js, он лежит в ветке ads и обновляется отдельно от сайта. */
const Ads = (() => {
  const URL_ = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "ads.json" : "https://raw.githubusercontent.com/Agerier/realestate-finder/ads/ads.json";
  const KINDS = { 1: ["Квартиры", "Dzīvokļi", "Flats"], 2: ["Дома", "Mājas", "Houses"], 3: ["Земля", "Zeme", "Land"] };
  const HUE = "#d9680f", OLD = 3 * 864e5;                    // старше трёх дней - обновление сломалось, такие объявления не показываем
  const link = a => "https://www.ss.com" + (lang == "ru" ? a.link.replace("/msg/lv/", "/msg/ru/") : a.link);
  let wait = null, kind = "";
  function load() {
    return wait ??= (async () => {
      const r = await fetch(URL_, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error("load");
      const d = await r.json(); if (Date.now() - Date.parse(d.time) > OLD) throw Error("load");
      return { time: d.time, ads: d.ads.map(([addr, lat, lon, std, rough, kind, price, m2, land, rooms, floor, date, link, photo]) => ({ addr, lat, lon, std, rough, kind, price, m2, land, rooms, floor, date, link, photo })) };
    })().catch(e => { wait = null; throw e; });
  }
  const perM2 = a => a.kind == 3 ? (a.m2 && a.price / a.m2) : a.kind == 1 && a.m2 ? a.price / a.m2 : 0;
  const around = async (a, radius) => (await load()).ads.map(x => ({ ...x, own: x.addr == res.addr, m: x.addr == res.addr ? 0 : Estimate.distance(a.lat, a.lon, x.lat, x.lon) })).filter(x => x.m <= radius).sort((x, y) => x.m - y.m || (x.date < y.date ? 1 : -1));
  const metres = m => m < 950 ? `${n(Math.max(10, Math.round(m / 10) * 10))} ${t("м", "m", "m")}` : `${n(m / 1000, 1)} ${t("км", "km", "km")}`;
  const img = (a, cls = "") => /^\/gallery\/[\w\/.-]+\.jpg$/.test(a.photo) ? `<img class="${cls}" src="https://i.ss.com${a.photo}" alt="" width="174" height="130" loading="lazy" referrerpolicy="no-referrer">` : "";
  const facts = a => [a.m2 && m2(a.m2, 0), a.kind == 2 && a.land && t("земля ", "zeme ", "land ") + m2(a.land, 0), a.kind == 1 && a.rooms && plural(a.rooms, "room"), a.floor && a.kind == 1 && t("этаж ", "stāvs ", "floor ") + a.floor].filter(Boolean).join(" · ");
  const card = a => `<a class="ad" href="${esc(link(a))}" target="_blank" rel="noopener noreferrer">${img(a)}<span class="adt"><b class="adp">${eur(a.price, 0)}</b>${perM2(a) ? ` <span class="muted num">${eur(perM2(a), perM2(a) < 100 ? 2 : 0)}/m²</span>` : ""}<br>${esc(a.std)}<br><span class="muted">${[a.own ? "" : metres(a.m), facts(a), day(a.date)].filter(Boolean).map(esc).join(" · ")}</span></span></a>`;
  const median = list => { const s = list.sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };

  /* Просят и продавали: одинаковый радиус, только квартиры, последние 12 месяцев сделок */
  async function compare(a, list) {
    const ask = list.filter(x => x.kind == 1 && perM2(x)).map(perM2); if (ask.length < 5) return "";
    const from = new Date(Date.parse(status.data_end) - 365 * 864e5).toISOString().slice(0, 10), sold = (await Data.near({ lat: a.lat, lon: a.lon, radius: 1000 })).filter(d => d.obj == "Dz" && d.price_m2 && !d.partial && d.date >= from).map(d => d.price_m2);
    if (sold.length < 5) return "";
    const x = median(ask), y = median(sold), box = (title, v, note) => `<div><p class="muted">${title}</p><p class="big">${eur(v, 0)}/m²</p><p class="muted">${note}</p></div>`;
    return `<div class="stats">${box(t("Сейчас просят", "Tagad prasa", "Asking now"), x, `${t("медиана объявлений", "sludinājumu mediāna", "median of ads")}: ${ask.length}`)}${box(t("Продавали за год", "Pārdeva gada laikā", "Sold in the last year"), y, `${t("медиана сделок", "darījumu mediāna", "median of deals")}: ${n(sold.length)}`)}</div>
      <p class="muted" style="margin:-2px 0 14px">${t("Квартиры в радиусе 1 км. Просят обычно больше, чем платят, а среди объявлений чаще встречаются новые и отремонтированные квартиры.", "Dzīvokļi 1 km rādiusā. Parasti prasa vairāk, nekā maksā, un sludinājumos biežāk ir jauni un izremontēti dzīvokļi.", "Flats within 1 km. Asking prices are usually higher than what is paid, and ads more often feature new or renovated flats.")}</p>`;
  }
  const others = () => `<p style="margin-top:16px">${t("Искать дальше", "Meklēt tālāk", "Search further")}: ${[["SS.com", `https://www.ss.com/${lang == "ru" ? "ru" : "lv"}/real-estate/`], ["City24", "https://www.city24.lv/real-estate-search/apartments-for-sale"], ["Latio", "https://www.latio.lv/"], ["Ober-Haus", "https://www.ober-haus.lv/"], ["Varianti", "https://www.varianti.lv/"]].map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`).join(" · ")}</p>`;
  async function render(el) {
    const my = res, a = res.address;
    if (a.lat == null) { el.innerHTML = `<div class="card">${t("У этого адреса нет координат, поэтому искать рядом нельзя.", "Šai adresei nav koordinātu, tāpēc tuvumā meklēt nevar.", "This address has no coordinates, so nearby ads can't be found.")}${others()}</div>`; return; }
    el.innerHTML = `<p class="muted card">${t("Загружаю объявления…", "Ielādē sludinājumus…", "Loading ads…")}</p>`;
    let html;
    try {
      const { time } = await load(); let radius = 1000, list = await around(a, radius);
      if (!list.length) list = (await around(a, radius = 5000)).slice(0, 10);
      const own = list.filter(x => x.own), near = list.filter(x => !x.own), counts = {}; near.forEach(x => counts[x.kind] = (counts[x.kind] || 0) + 1);
      if (kind && !counts[kind]) kind = "";
      const show = near.filter(x => !kind || x.kind == kind), top = radius == 1000 ? await compare(a, list) : "";
      html = (own.length ? `<h2 class="adh">${t("По этому адресу", "Šajā adresē", "At this address")}: ${own.length}</h2><div class="ads">${own.map(card).join("")}</div>` : `<div class="card">${t("По этому адресу свежих объявлений нет.", "Šajā adresē jaunu sludinājumu nav.", "No recent ads at this address.")}</div>`) +
        `<h2 class="adh">${t("Рядом", "Tuvumā", "Nearby")}${near.length ? `, ${t("до", "līdz", "within")} ${metres(radius)}` : ""}</h2>${top}` +
        (near.length ? `<div class="bar">${[["", t("Все", "Visi", "All"), near.length], ...Object.keys(KINDS).filter(k => counts[k]).map(k => [k, t(...KINDS[k]), counts[k]])].map(([k, name, c]) => `<button class="chip" data-adk="${k}" aria-pressed="${k == kind}">${name} ${c}</button>`).join("")}</div>
          <div class="ads">${show.slice(0, 40).map(card).join("")}</div>${show.length > 40 ? `<p class="muted" style="margin-top:10px">${t("Показаны 40 ближайших из", "Parādīti 40 tuvākie no", "Showing the nearest 40 of")} ${show.length}</p>` : ""}` : `<div class="empty">${t("В радиусе 5 км свежих объявлений нет.", "5 km rādiusā jaunu sludinājumu nav.", "No recent ads within 5 km.")}</div>`) +
        `<div class="card">${others()}<p class="muted" style="margin-top:10px">${t(`Источник: RSS SS.com, обновлено ${stamp(time)}. Там только самые свежие объявления каждого района с точным адресом, поэтому это не весь рынок. Объявление могли уже снять. Фото загружаются с сервера SS.com, права на них у авторов объявлений.`,
          `Avots: SS.com RSS, atjaunots ${stamp(time)}. Tur ir tikai katra rajona jaunākie sludinājumi ar precīzu adresi, tāpēc tas nav viss tirgus. Sludinājums var būt jau noņemts. Attēli tiek ielādēti no SS.com servera, tiesības uz tiem ir sludinājumu autoriem.`,
          `Source: SS.com RSS, updated ${stamp(time)}. It holds only the newest ads of each area with an exact address, so this is not the whole market. An ad may already be gone. Photos load from the SS.com server and belong to the authors of the ads.`)}</p></div>`;
    } catch { html = `<div class="card">${t("Объявления сейчас недоступны.", "Sludinājumi pašlaik nav pieejami.", "Ads are not available right now.")}${others()}</div>`; }
    if (res != my || tab != "ads" || $("panel") != el) return;
    el.innerHTML = html;
    el.querySelectorAll("[data-adk]").forEach(b => b.onclick = () => { kind = b.dataset.adk; render(el).then(() => document.querySelector(`[data-adk="${kind}"]`)?.focus()); });
  }
  const stamp = s => new Date(s).toLocaleString(LOCALE[lang], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  /* Фото и число предложений в шапке адреса */
  async function head() {
    const my = res, a = res.address; if (a.lat == null || a.cad) return;
    let own; try { own = (await load()).ads.filter(x => x.addr == res.addr); } catch { return; }
    if (res != my || !own.length || !$("shots")) return;
    const b = document.querySelector('[data-tab="ads"]'); if (b) b.textContent = `${t(...TABS.ads.name)} ${own.length}`;
    const pics = own.filter(x => x.photo).slice(0, 4); if (!pics.length) return;
    $("shots").innerHTML = `${pics.map(x => `<a href="${esc(link(x))}" target="_blank" rel="noopener noreferrer" title="${eur(x.price, 0)}, ${esc(facts(x))}">${img(x)}<span>${eur(x.price, 0)}</span></a>`).join("")}`; $("shots").hidden = false;
    $("shots").setAttribute("aria-label", t("Фото из объявлений SS.com", "Attēli no SS.com sludinājumiem", "Photos from SS.com ads"));
  }
  const layers = () => [{ name: ["Продаётся сейчас", "Pašlaik pārdod", "For sale now"], load: async () => (await load()).ads, legend: () => [[HUE, t("объявление SS.com", "SS.com sludinājums", "SS.com ad")]],
    draw: a => L.circleMarker([a.lat, a.lon], { radius: 7, weight: 2, color: "#fff", fillColor: HUE, fillOpacity: 1 }).bindPopup(() => `${img(a, "adpop")}<b>${eur(a.price, 0)}</b>${perM2(a) ? ` · ${eur(perM2(a), perM2(a) < 100 ? 2 : 0)}/m²` : ""}<br>${esc(a.std)}<br><span class="muted">${esc(facts(a))}</span><br><a href="${esc(link(a))}" target="_blank" rel="noopener noreferrer">${t("Открыть на SS.com", "Atvērt SS.com", "Open on SS.com")}</a>`, { minWidth: 190, maxWidth: 240 }) }];
  return { render, head, layers };
})();
