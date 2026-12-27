/* Оценка квартиры и сделки рядом с выбранным адресом */
const Near = (() => {
  const RADII = [300, 500, 1000, 2000];
  let radius = 500, kind = "", owner = null, deals = [], info = null, area = "", year = "", layer = null, seq = 0;
  const groupOf = d => d.obj == "Dz" ? "flat" : d.obj == "T" ? "unit" : d.obj == "Z" ? "land" : "building";
  const inPeriod = () => deals.filter(d => d.m <= radius && d.date >= owner.from && d.date <= owner.to && (!kind || groupOf(d) == kind));
  const dist = m => m < 1 ? t("этот дом", "šī ēka", "this building") : m < 950 ? `${n(Math.round(m / 10) * 10)} ${t("м", "m", "m")}` : `${n(m / 1000, 1)} ${t("км", "km", "km")}`;

  async function load(res) {
    const my = ++seq, a = res.address;
    owner = res; deals = []; info = null; area = year = "";
    if (a.lat == null) return refresh();
    const [d, k] = await Promise.all([Data.near({ lat: a.lat, lon: a.lon, radius: 2000 }), a.cad ? { flats: 0 } : Data.known({ addr: res.addr, flat: a.flat })]);
    if (my != seq) return;
    deals = d; info = k; area = k.area || ""; year = k.year || "";
    refresh();
  }
  function refresh() { draw(); if (tab == "near" && $("panel")) render($("panel")); }

  /* --- точки на карте --- */
  function draw() {
    if (!map || !owner || res != owner) return;
    layer ??= L.layerGroup(); layer.clearLayers();
    const houses = new Map();
    for (const d of inPeriod()) if (d.addr != owner.addr) (houses.get(d.addr) || houses.set(d.addr, []).get(d.addr)).push(d);
    for (const list of houses.values()) {
      const h = list[0];
      L.circleMarker([h.lat, h.lon], { radius: Math.min(5 + Math.sqrt(list.length), 11), weight: 2, color: "#fff", fillColor: "#17694a", fillOpacity: .9 })
        .bindPopup(() => popup(h, list), { maxWidth: 280 }).addTo(layer);
    }
    if (map.hasLayer(pin)) pin.bringToFront();
  }
  const dots = () => layer ??= L.layerGroup();
  function popup(h, list) {
    const el = document.createElement("div");
    el.innerHTML = `<p><b>${esc(h.std)}</b></p>${list.slice(0, 4).map(d => `<p>${day(d.date)} · ${esc(pick(OBJ, d.obj))}${d.flat ? " " + esc(d.flat) : ""}<br><b>${eur(d.amount, 0)}</b>${d.price_m2 ? ` · ${eur(d.price_m2, d.price_m2 < 100 ? 2 : 0)}/m²` : ""}</p>`).join("")}
      ${list.length > 4 ? `<p class="muted">${t("Всего", "Kopā", "Total")}: ${plural(list.length, "deal")}</p>` : ""}<button data-go>${t("Открыть этот адрес", "Atvērt šo adresi", "Open this address")}</button>`;
    el.querySelector("[data-go]").onclick = () => openAddress(h.addr);
    return el;
  }

  /* --- оценка --- */
  async function estimate(size, built) {
    const a = owner.address, target = { lat: a.lat, lon: a.lon, addr: owner.addr, area: size, year: built, date: owner.to };
    const flats = list => list.filter(d => d.obj == "Dz" && d.price_m2);
    return Estimate.flat(target, flats(deals)) || Estimate.flat(target, flats(await Data.near({ lat: a.lat, lon: a.lon, radius: 4000 })));
  }
  async function showEstimate() {
    const box = $("est"), my = owner, size = parseFloat(String(area).replace(",", ".")), built = +year || 0;
    if (!box) return;
    if (!(size >= 8 && size <= 500)) { box.innerHTML = `<p class="muted">${t("Укажите площадь квартиры от 8 до 500 м².", "Norādiet dzīvokļa platību no 8 līdz 500 m².", "Enter a flat area from 8 to 500 m².")}</p>`; return; }
    let e; try { e = await estimate(size, built); } catch (err) { box.textContent = errText(err); return; }
    if (owner != my || $("est") != box) return;
    const round = v => eur(Math.round(v / 500) * 500, 0);
    box.innerHTML = !e ? `<p>${t("Рядом слишком мало похожих сделок за два года, оценка была бы гаданием.", "Tuvumā divu gadu laikā ir pārāk maz līdzīgu darījumu, novērtējums būtu minējums.", "There are too few similar deals nearby in the last two years, so an estimate would be a guess.")}</p>`
      : `<p class="big">≈ ${round(e.m2 * size)}</p><p>${t("Обычный разброс", "Parastais diapazons", "Usual range")}: ${round(e.low * size)} – ${round(e.high * size)}</p>
        <p class="muted" style="margin-top:6px">${eur(e.m2, 0)}/m² · ${t("похожих сделок", "līdzīgi darījumi", "similar deals")}: ${e.count}${e.same ? `, ${t("из них в этом доме", "no tiem šajā ēkā", "of them in this building")}: ${e.same}` : ""} · ${t("не дальше", "ne tālāk par", "within")} ${dist(Math.max(e.radius, 10))}</p>`;
  }

  /* --- вкладка --- */
  function render(el) {
    if (!owner || res != owner || !info) { el.innerHTML = `<p class="muted card">${owner && owner.address.lat == null ? t("У этого адреса нет координат, сделки рядом показать нельзя.", "Šai adresei nav koordinātu, darījumus tuvumā nevar parādīt.", "This address has no coordinates, so nearby deals can't be shown.") : t("Загружаю сделки рядом…", "Ielādē darījumus tuvumā…", "Loading nearby deals…")}</p>`; return; }
    const list = inPeriod().sort((a, b) => a.m - b.m || (a.date < b.date ? 1 : -1)), counts = {};
    deals.filter(d => d.m <= radius && d.date >= owner.from).forEach(d => counts[groupOf(d)] = (counts[groupOf(d)] || 0) + 1);
    const prices = list.filter(d => d.price_m2 && (kind || d.obj == "Dz")).map(d => d.price_m2).sort((a, b) => a - b);
    const median = prices.length ? (prices[(prices.length - 1) >> 1] + prices[prices.length >> 1]) / 2 : null;
    el.innerHTML = (info.flats || info.year ? `<div class="card"><h2>${t("Примерная цена квартиры", "Dzīvokļa aptuvenā cena", "Estimated flat price")}</h2>
      <div class="inputs"><div><label for="ea">${t("Площадь, м²", "Platība, m²", "Area, m²")}</label><input id="ea" inputmode="decimal" value="${esc(area)}"></div>
      <div><label for="ey">${t("Год постройки", "Būves gads", "Year built")}</label><input id="ey" inputmode="numeric" value="${esc(year)}"></div></div><div id="est" aria-live="polite"></div>
      <p class="muted" style="margin-top:12px">${t("Расчёт по ценам похожих проданных квартир: ближе, новее и ближе по площади значит важнее. Ремонт, этаж и вид не учитываются. При проверке на реальных сделках типичная ошибка была 13–18 % в Риге, Юрмале и окрестностях и около 27 % в остальной Латвии. Это не оценка сертифицированного специалиста.",
        "Aprēķins pēc līdzīgu pārdotu dzīvokļu cenām: tuvāki, jaunāki un pēc platības līdzīgāki darījumi ir svarīgāki. Remonts, stāvs un skats netiek ņemti vērā. Pārbaudē ar reāliem darījumiem tipiskā kļūda bija 13–18 % Rīgā, Jūrmalā un apkārtnē un aptuveni 27 % pārējā Latvijā. Tas nav sertificēta vērtētāja atzinums.",
        "Based on prices of similar flats sold: closer, more recent and similar-sized deals count more. Condition, floor and view are not considered. When checked against real deals, the typical error was 13–18% in Riga, Jūrmala and the surrounding area, and about 27% elsewhere in Latvia. This is not a certified valuation.")}</p></div>` : "") +
      `<h2 style="margin-top:26px">${t("Сделки рядом", "Darījumi tuvumā", "Nearby deals")}</h2><p class="muted">${day(owner.from)} – ${day(owner.to)}</p>
      <div class="bar">${[["", t("Все", "Visi", "All"), Object.values(counts).reduce((a, b) => a + b, 0)], ...Object.keys(GROUPS).filter(k => counts[k]).map(k => [k, pick(GROUPS, k), counts[k]])].map(([k, name, c]) => `<button class="chip" data-kind="${k}" aria-pressed="${kind == k}">${name} ${n(c)}</button>`).join("")}
      <select id="nr" aria-label="${t("Радиус", "Rādiuss", "Radius")}">${RADII.map(r => `<option value="${r}" ${r == radius ? "selected" : ""}>${t("до", "līdz", "within")} ${dist(r)}</option>`).join("")}</select></div>` +
      (median ? `<p style="margin:0 0 12px">${t("Медианная цена", "Mediānas cena", "Median price")}${kind ? "" : t(" квартир", " dzīvokļiem", " of flats")}: <b>${eur(median, median < 100 ? 2 : 0)}/m²</b> <span class="muted">(${plural(prices.length, "deal")})</span></p>` : "") +
      (list.length ? `<div class="deals">${list.slice(0, 50).map(d => `<button class="deal" data-addr="${d.addr}"><span class="num d">${day(d.date)}</span><span><b>${esc(d.std.split(",")[0])}${d.flat ? " - " + esc(d.flat) : ""}</b><br><span class="muted">${[esc(pick(OBJ, d.obj)), d.area && m2(d.area, 1), d.year, d.partial && t("доля или несколько объектов", "domājamā daļa vai vairāki objekti", "share or several properties"), dist(d.m)].filter(Boolean).join(" · ")}</span></span>
        <span class="r"><b>${eur(d.amount, 0)}</b><br><span class="muted num">${d.price_m2 ? eur(d.price_m2, d.price_m2 < 100 ? 2 : 0) + "/m²" : ""}</span></span></button>`).join("")}</div>${list.length > 50 ? `<p class="muted" style="margin-top:10px">${t(`Показаны 50 ближайших из ${n(list.length)}, остальные есть на карте.`, `Parādīti 50 tuvākie no ${n(list.length)}, pārējie ir kartē.`, `Showing the nearest 50 of ${n(list.length)}, the rest are on the map.`)}</p>` : ""}`
        : `<div class="empty">${t("В этом радиусе сделок за период нет.", "Šajā rādiusā periodā darījumu nav.", "No deals within this radius in this period.")}</div>`);
    $("nr").onchange = e => { radius = +e.target.value; refresh(); if (map) map.setZoom({ 300: 17, 500: 16, 1000: 15, 2000: 14 }[radius]); };
    el.querySelectorAll("[data-kind]").forEach(b => b.onclick = () => { kind = b.dataset.kind; refresh(); document.querySelector(`[data-kind="${kind}"]`)?.focus(); });
    if ($("ea")) {
      let timer; const later = () => { clearTimeout(timer); timer = setTimeout(showEstimate, 250); };
      $("ea").oninput = e => { area = e.target.value; later(); }; $("ey").oninput = e => { year = e.target.value; later(); };
      showEstimate();
    }
  }
  return { load, draw, dots, render };
})();
