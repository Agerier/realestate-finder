/* Вкладка «Школы и транспорт»: учебные заведения, остановки и станции рядом с адресом */
const Around = (() => {
  const KINDS = {                                            // порядок карточек, цвет отметки, радиус поиска
    1: { name: ["Детские сады", "Bērnudārzi", "Kindergartens"], color: "#c0508a", radius: 1500 },
    2: { name: ["Школы", "Skolas", "Schools"], color: "#1f5fbf", radius: 2000 },
    4: { name: ["Музыка, искусство, спорт, кружки", "Mūzika, māksla, sports, interešu izglītība", "Music, art, sports, clubs"], color: "#8a5a00", radius: 2000 },
    3: { name: ["Профессиональные и высшие", "Profesionālās un augstskolas", "Vocational and higher education"], color: "#4a4a8a", radius: 2000 },
  };
  const TYPES = {
    "Pirmsskolas izglītības iestāde": ["детский сад", "bērnudārzs", "kindergarten"], "Pirmsskolas izglītības konsultatīvais centrs": ["дошкольный консультационный центр", "pirmsskolas konsultatīvais centrs", "preschool advisory centre"],
    "Vispārizglītojošā sākumskola": ["начальная школа", "sākumskola", "primary school"], "Vispārizglītojošā pamatskola": ["основная школа (1–9 классы)", "pamatskola", "basic school (grades 1–9)"], "Vispārizglītojošā vidusskola": ["средняя школа", "vidusskola", "secondary school"],
    "Valsts ģimnāzija": ["государственная гимназия", "valsts ģimnāzija", "state gymnasium"], "Neklātienes vidusskola": ["заочная средняя школа", "neklātienes vidusskola", "extramural secondary school"], "Speciālā pamatskola": ["специальная основная школа", "speciālā pamatskola", "special basic school"],
    "Speciālā vidusskola": ["специальная средняя школа", "speciālā vidusskola", "special secondary school"], "Internātskola - attīstības centrs": ["школа-интернат, центр развития", "internātskola – attīstības centrs", "boarding school and development centre"],
    "Tehnikums": ["техникум", "tehnikums", "technical school"], "Profesionālā vidusskola": ["профессиональная средняя школа", "profesionālā vidusskola", "vocational secondary school"], "Mākslu izglītības kompetences centrs": ["школа искусств (средняя)", "mākslu izglītības kompetences centrs", "arts secondary school"],
    "Sporta skola": ["спортивная школа", "sporta skola", "sports school"], "Mūzikas skola": ["музыкальная школа", "mūzikas skola", "music school"], "Mākslas skola": ["художественная школа", "mākslas skola", "art school"], "Mūzikas un mākslas skola": ["школа музыки и искусства", "mūzikas un mākslas skola", "music and art school"], "Deju skola": ["школа танцев", "deju skola", "dance school"],
    "Bērnu un jauniešu interešu izglītības iestāde": ["кружки для детей", "interešu izglītība bērniem", "after-school activities"], "Koledža": ["колледж", "koledža", "college"], "Koledžas filiāle": ["филиал колледжа", "koledžas filiāle", "college branch"],
    "Latvijas augstskolas filiāle": ["филиал вуза", "augstskolas filiāle", "university branch"], "Ārvalstu augstskolas filiāle": ["филиал иностранного вуза", "ārvalstu augstskolas filiāle", "foreign university branch"],
  };
  const typeName = s => pick(TYPES, s) || (lang == "lv" ? s.toLowerCase() : t("вуз", "", "university"));
  const MODES = { 5: ["поезд", "vilciens", "train"], 1: ["трамвай", "tramvajs", "tram"], 2: ["троллейбус", "trolejbuss", "trolleybus"], 3: ["городской автобус", "pilsētas autobuss", "city bus"], 4: ["региональный автобус", "reģionālais autobuss", "regional bus"] };
  const ORDER = [5, 1, 2, 3, 4], STOP = 700;
  const metres = m => m < 950 ? `${n(Math.max(10, Math.round(m / 10) * 10))} ${t("м", "m", "m")}` : `${n(m / 1000, 1)} ${t("км", "km", "km")}`;
  const site = s => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/[^\s"<>]*)?$/i.test(s) ? (/^https?:/i.test(s) ? s : "https://" + s) : "";
  const byRoute = (a, b) => a.localeCompare(b, "lv", { numeric: true });
  const runs = x => `${n(x)} ${t(["отправление", "отправления", "отправлений"][x % 10 == 1 && x % 100 != 11 ? 0 : x % 10 > 1 && x % 10 < 5 && (x % 100 < 11 || x % 100 > 14) ? 1 : 2], x % 10 == 1 && x % 100 != 11 ? "atiešana" : "atiešanas", x == 1 ? "departure" : "departures")}`;

  /* Столбы с одним названием рядом друг с другом - одна остановка: маршруты складываются, расстояние до ближайшего столба */
  function group(rows) {
    const stops = new Map();
    for (const { m, r } of rows) {
      const key = r[2].toLowerCase(), s = stops.get(key) || stops.set(key, { name: r[2], m, modes: new Map() }).get(key), x = s.modes.get(r[3]) || s.modes.set(r[3], { routes: new Set(), runs: 0 }).get(r[3]);
      s.m = Math.min(s.m, m); r[4].forEach(k => x.routes.add(k)); x.runs += r[5];
    }
    return [...stops.values()].sort((a, b) => a.m - b.m);
  }
  function modes(s) {
    return ORDER.filter(k => s.modes.has(k)).map(k => {
      const { routes, runs: count } = s.modes.get(k), list = [...routes].sort(byRoute), show = k == 5 ? 6 : 14;
      return `${t(...MODES[k])}${k == 4 && list.length > 6 ? `, ${t("маршрутов", "maršruti", "routes")}: ${list.length}` : ` ${esc(list.slice(0, show).join(", "))}${list.length > show ? ` ${t("и ещё", "un vēl", "and")} ${list.length - show}${t("", "", " more")}` : ""}`} <span class="muted">(${runs(count)})</span>`;
    }).join("<br>");
  }
  const line = (m, body) => `<dt class="num">${metres(m)}</dt><dd>${body}</dd>`;

  async function transport(a) {
    let near = [], radius = 0;
    for (radius of [STOP, 3000, 10000]) {                    // с запасом 200 м: второй столб той же остановки бывает чуть дальше
      near = (await Data.stops({ lat: a.lat, lon: a.lon, radius: radius + 200 })).filter(x => x.r[3] != 5);  // поезд показан отдельно
      if (near.some(x => x.m <= radius)) break;
    }
    let list = group(near).filter(s => s.m <= radius); const far = radius > STOP; if (far) list = list.slice(0, 1);
    const base = await Data.around(), train = base.trains.map(r => ({ r, m: Estimate.distance(a.lat, a.lon, r[0], r[1]) })).sort((x, y) => x.m - y.m)[0];
    const row = s => line(s.m, `<b>${esc(s.name)}</b><br>${modes(s)}`);
    return `<div class="card dist"><h2>${t("Остановки", "Pieturas", "Stops")}</h2>` +
      (list.length ? (far ? `<p class="muted">${t("В радиусе 700 м остановок нет, показана ближайшая.", "700 m rādiusā pieturu nav, parādīta tuvākā.", "No stops within 700 m, the nearest one is shown.")}</p>` : "") + `<dl>${list.slice(0, 8).map(row).join("")}</dl>${more(list.slice(8).map(row))}` : `<p>${t("В радиусе 10 км остановок нет.", "10 km rādiusā pieturu nav.", "No stops within 10 km.")}</p>`) +
      (train && train.m < 30000 ? `<h3>${t("Ближайшая станция поезда", "Tuvākā dzelzceļa stacija", "Nearest railway station")}</h3><dl>${row(group([train])[0])}</dl>` : "") +
      `<p class="muted">${t("Отправления посчитаны за обычную среду, во все стороны вместе.", "Atiešanas saskaitītas parastā trešdienā, visos virzienos kopā.", "Departures are counted for a regular Wednesday, all directions together.")}${base.missing.length ? " " + t("Сейчас нет расписания: ", "Pašlaik nav saraksta: ", "Timetable currently missing: ") + esc(base.missing.join(", ")) + "." : ""}${dated(base.old)}</p></div>`;
  }
  const dated = old => { const days = Object.values(old).sort(); return days.length ? ` ${t("Расписания", "Saraksti", "Timetables")} ${esc(Object.keys(old).join(", "))}: ${t("на", "uz", "as of")} ${day(days[0])}.` : ""; };
  const more = rows => rows.length ? `<details><summary>${t("Показать ещё", "Rādīt vēl", "Show more")}: ${rows.length}</summary><dl>${rows.join("")}</dl></details>` : "";
  function schools(all, a) {
    return Object.entries(KINDS).sort(([x], [y]) => [1, 2, 4, 3].indexOf(+x) - [1, 2, 4, 3].indexOf(+y)).map(([kind, k]) => {
      const best = new Map();                                // у заведения бывает несколько зданий, важно ближайшее
      for (const r of all) if (r[4] == kind) { const m = Estimate.distance(a.lat, a.lon, r[0], r[1]), old = best.get(r[7]); if (!old || m < old.m) best.set(r[7], { r, m }); }
      const sorted = [...best.values()].sort((x, y) => x.m - y.m), near = sorted.filter(x => x.m <= k.radius), list = near.length ? near : sorted.slice(0, 1);
      const row = ({ r, m }) => line(m, `<b lang="lv">${esc(r[2])}</b><br>${esc(typeName(r[3]))} <span class="muted" lang="lv">${esc(r[5])}</span>${site(r[6]) ? `<br><a href="${esc(site(r[6]))}" target="_blank" rel="noopener noreferrer">${t("Сайт", "Tīmekļvietne", "Website")}</a>` : ""}`);
      return `<div class="card dist"><h2>${t(...k.name)}</h2>${near.length ? "" : `<p class="muted">${t(`В радиусе ${metres(k.radius)} нет, показано ближайшее.`, `${metres(k.radius)} rādiusā nav, parādīta tuvākā.`, `None within ${metres(k.radius)}, the nearest is shown.`)}</p>`}<dl>${list.slice(0, 5).map(row).join("")}</dl>${more(list.slice(5).map(row))}</div>`;
    }).join("");
  }
  async function render(el) {
    const my = res, a = res.address;
    if (a.lat == null) { el.innerHTML = `<p class="card">${t("У этого адреса нет координат, поэтому искать рядом нельзя.", "Šai adresei nav koordinātu, tāpēc tuvumā meklēt nevar.", "This address has no coordinates, so nearby places can't be found.")}</p>`; return; }
    el.innerHTML = `<p class="muted card">${t("Ищу школы и остановки…", "Meklē skolas un pieturas…", "Looking for schools and stops…")}</p>`;
    let html;
    try { html = await transport(a) + schools((await Data.around()).schools, a); } catch (e) { html = `<p class="card">${esc(errText(e))}</p>`; }
    if (res != my || tab != "around" || $("panel") != el) return;
    el.innerHTML = html + `<p class="muted" style="margin-top:14px">${t("Расстояния по прямой, пешком выйдет дальше. Закреплён ли адрес за школой или садиком, узнавайте в самоуправлении. Источники: реестр учебных заведений VIIS, расписания Autotransporta direkcija, Rīgas satiksme, Vivi и городских перевозчиков; Юрмала, Вентспилс, Валмиера и Екабпилс: Gustavs Švalbe (pieturas.lv), © OpenStreetMap contributors.",
      "Attālumi ir taisnā līnijā, kājām sanāks tālāk. Vai adrese ir piesaistīta skolai vai bērnudārzam, noskaidrojiet pašvaldībā. Avoti: VIIS izglītības iestāžu reģistrs, Autotransporta direkcijas, Rīgas satiksmes, Vivi un pilsētu pārvadātāju saraksti; Jūrmala, Ventspils, Valmiera un Jēkabpils: Gustavs Švalbe (pieturas.lv), © OpenStreetMap contributors.",
      "Distances are in a straight line; walking takes longer. Ask the municipality whether the address belongs to a school or kindergarten's catchment area. Sources: the VIIS register of educational institutions, timetables of Autotransporta direkcija, Rīgas satiksme, Vivi and city operators; Jūrmala, Ventspils, Valmiera and Jēkabpils: Gustavs Švalbe (pieturas.lv), © OpenStreetMap contributors.")}</p>`;
  }

  /* --- слои карты: описания подхватывает Risks --- */
  const dot = (lat, lon, color, text, radius = 6) => L.circleMarker([lat, lon], { radius, weight: 2, color: "#fff", fillColor: color, fillOpacity: 1 }).bindPopup(text, { maxWidth: 240 });
  const HUES = { 1: "#c62f2f", 2: "#2a7fb8", 3: "#d08a00", 4: "#5c7a29", 5: "#333333" };
  const layers = () => [
    { name: ["Школы и садики", "Skolas un bērnudārzi", "Schools and kindergartens"], load: async () => (await Data.around()).schools, legend: () => Object.values(KINDS).map(k => [k.color, t(...k.name)]),
      draw: r => dot(r[0], r[1], KINDS[r[4]].color, () => `<b>${esc(r[2])}</b><br>${esc(typeName(r[3]))}<br><span class="muted">${esc(r[5])}</span>`) },
    { name: ["Остановки", "Pieturas", "Stops"], zoom: 14, load: async box => { const c = box.getCenter(), near = await Data.stops({ lat: c.lat, lon: c.lng, radius: c.distanceTo(box.getNorthEast()) }); return near.map(x => x.r); }, legend: () => ORDER.map(k => [HUES[k], t(...MODES[k])]),
      draw: r => dot(r[0], r[1], HUES[r[3]], () => `<b>${esc(r[2])}</b><br>${modes(group([{ m: 0, r }])[0])}`, 5) },
  ];
  return { render, layers, group, site };
})();
