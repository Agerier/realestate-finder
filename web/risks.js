/* Вкладка «Риски и планы»: вопросы к государственным картам в точке адреса, и слои этих карт */
const Risks = (() => {
  const HOST = "https://geo-dpps.viss.gov.lv/api/DPPSPackage/client/";
  const S = {
    zone: "Teritorija_451_GKJOzb/96f059e4-9ed2-479c-976f-dcbed668972f", draft: "Apspriesan_550_4fsw7J/e3a9a6ee-2b8a-49c5-9899-5ceb069c84dc",
    spring: "3._cikla_L_557_7iFPTq/b7ad025f-833a-4b4f-a845-d5cec9d24092", sea: "3._cikla_L_556_karVbb/cc6f2ed3-dbfb-42d0-98e1-4d9f10f57fea", ice: "3._cikla_L_558_jIS73E/3322e012-8cb3-4a4c-8acf-a467e25a17b3",
    city: "Strategisk_543_0dUmNK/9a89d052-659f-48a8-b951-e09056379daf", rail: "Strategisk_542_w8ag6R/15236df6-03a0-44b0-b5f7-6b54a8a8ce4d", road: "Strategisk_545_lKM6oc/c2a420cd-e070-4230-bffd-e56c705db603", air: "Strategisk_541_gEG8zU/c4a0baca-5980-44bc-8f33-2e01d89616ec",
    nature: "Aizsargaja_240_l1Ebu1/073a9a26-a185-44ae-b8f2-d7b53d1fb130", forest: "Meza_zemes_105_vP2w4G/763acc6e-ed49-4b4b-afb5-c3d1d02a513f",
  };
  const NATURE = { microreserve: ["микрозаказник", "mikroliegums", "micro-reserve"], natureReserve: ["природный заказник", "dabas liegums", "nature reserve"], natureMonument: ["памятник природы", "dabas piemineklis", "natural monument"], natureParks: ["природный парк", "dabas parks", "nature park"],
    protectedLandscapeArea: ["охраняемый ландшафт", "aizsargājamo ainavu apvidus", "protected landscape area"], nationalPark: ["национальный парк", "nacionālais parks", "national park"], protectedSeaTerritories: ["охраняемая морская территория", "aizsargājamā jūras teritorija", "protected marine area"], strictNatureReserve: ["природный заповедник", "dabas rezervāts", "strict nature reserve"] };
  const PLACE = { "DUS (GUS)": ["заправка", "degvielas uzpildes stacija", "fuel station"], "Vecas atkritumu izgāztuves": ["старая свалка", "vecas atkritumu izgāztuves", "old landfill"], "Minerālmēslu un pesticīdu glabātavas": ["склад удобрений и пестицидов", "minerālmēslu un pesticīdu glabātavas", "fertiliser and pesticide store"], "Fermas": ["ферма", "fermas", "farm"], "Naftas bāzes": ["нефтебаза", "naftas bāzes", "oil depot"], "Naftas bāzes un uzpildes stacijas": ["нефтебаза или заправка", "naftas bāzes un uzpildes stacijas", "oil depot or fuel station"], "Katlu mājas, koģenerācijas stacijas": ["котельная", "katlu mājas, koģenerācijas stacijas", "boiler house"], "Tirdzniecības objekti": ["торговый объект", "tirdzniecības objekti", "trade site"], "Kokapstrādes rūpn.": ["деревообработка", "kokapstrādes rūpn.", "wood processing"], "Noliktavas": ["склад", "noliktavas", "warehouse"], "Ķīmiskās un naftas rūpniecības objekti": ["химическое производство", "ķīmiskās un naftas rūpniecības objekti", "chemical industry"], "Lopu kapsētas": ["скотомогильник", "lopu kapsētas", "animal burial site"], "Ražošanas objekti": ["производство", "ražošanas objekti", "industrial site"], "Minerālrūpniecības objekti": ["производство стройматериалов", "minerālrūpniecības objekti", "mineral industry"], "Metālapstrādes objekti": ["металлообработка", "metālapstrādes objekti", "metalworking"], "Darbnīcas": ["мастерские", "darbnīcas", "workshops"], "Dzelzceļa objekti": ["железнодорожный объект", "dzelzceļa objekti", "railway site"], "Notekūdeņu attīrīšanas iekārtas": ["очистные сооружения", "notekūdeņu attīrīšanas iekārtas", "wastewater treatment"], "Bijusī PSRS armijas teritorija": ["бывшая территория армии СССР", "bijusī PSRS armijas teritorija", "former Soviet army site"], "Mašīnbūves objekti": ["машиностроение", "mašīnbūves objekti", "mechanical engineering"], "Pārtikas rūpniecības objekti": ["пищевое производство", "pārtikas rūpniecības objekti", "food industry"], "Būvniecības objekti": ["строительный объект", "būvniecības objekti", "construction site"], "Avāriju (negadījumu) vietas": ["место аварии", "avāriju (negadījumu) vietas", "accident site"], "Atkritumu saimniecība": ["обращение с отходами", "atkritumu saimniecība", "waste management"], "Vieglās rūpniecības objekti": ["лёгкая промышленность", "vieglās rūpniecības objekti", "light industry"], "Transporta objekti": ["транспортный объект", "transporta objekti", "transport site"], "Ķīmiskās tīrītavas": ["химчистка", "ķīmiskās tīrītavas", "dry cleaner"], "Militārie objekti": ["военный объект", "militārie objekti", "military site"], "Atkritumu glabātavas, pārstrādes iekārtas": ["хранение и переработка отходов", "atkritumu glabātavas, pārstrādes iekārtas", "waste storage and processing"], "Piestātnes, pārkraušanas vietas": ["причал, перевалка грузов", "piestātnes, pārkraušanas vietas", "berth or cargo terminal"] };

  /* Ответ пустой - «в этой точке ничего нет»; любой другой неожиданный ответ - ошибка, а не «риска нет» */
  async function ask(key, layer, { lat, lon }, fields) {
    const h = .00015, w = h / Math.cos(lat * Math.PI / 180);   // квадрат 33 м, 101 точка: сервис ищет в паре точек, то есть не дальше метра
    const q = new URLSearchParams({ SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo", LAYERS: layer, QUERY_LAYERS: layer, STYLES: "", SRS: "EPSG:4326", BBOX: [lon - w, lat - h, lon + w, lat + h].map(x => x.toFixed(7)).join(), WIDTH: 101, HEIGHT: 101, X: 50, Y: 50, FEATURE_COUNT: 30, INFO_FORMAT: "application/json" });
    if (fields) q.set("PROPERTYNAME", fields);
    const once = async () => { const r = await fetch(HOST + S[key] + "?" + q, { signal: AbortSignal.timeout(25000), referrerPolicy: "no-referrer" }); return read(r.ok ? await r.text() : ""); };
    return once().catch(() => new Promise(r => setTimeout(r, 1500)).then(once));   // под нагрузкой сервис изредка отвечает ошибкой, вторая попытка обычно проходит
  }
  function read(text) {
    if (/^\s*\{/.test(text)) { const f = JSON.parse(text).features; if (Array.isArray(f)) return f.map(x => x.properties); }
    if (/^no features were found/.test(text.trim())) return [];
    if (text.includes("<FeatureInfoResponse")) return [...text.matchAll(/<FIELDS\s([^>]*)>/g)].map(m => Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map(x => [x[1].toLowerCase(), x[2]])));
    throw Error("service");
  }
  // "Lden5559" -> [55, "55–59"], "LdenGreaterThan75" -> [75, "75+"]
  const level = c => { const m = /(\d\d)(\d\d)$/.exec(c || ""); return m ? [+m[1], `${m[1]}–${m[2]}`] : /GreaterThan(\d\d)$/.test(c) ? [+RegExp.$1, RegExp.$1 + "+"] : null; };

  const FLOOD = [["spring", ["весеннее половодье", "pavasara pali", "spring floods"], [["3,2", 10], ["1", 100], ["0", 200]]], ["sea", ["нагон воды с моря", "jūras vējuzplūdi", "sea surge"], [["2", 10], ["1", 100], ["0", 200]]], ["ice", ["ледовые заторы", "ledus sastrēgumi", "ice jams"], [["2", 10], ["1", 100], ["0", 200]]]];
  const NOISE = [["city", "9", "8", ["весь шум Риги", "viss Rīgas troksnis", "all noise in Riga"]], ["road", "25", "0", ["госдороги", "valsts autoceļi", "state roads"]], ["rail", "0", "1", ["железная дорога", "dzelzceļš", "railway"]], ["air", "1", "0", ["аэропорт", "lidosta", "airport"]]];
  const once = y => t(`раз в ${y} лет`, `reizi ${y} gados`, `once in ${y} years`);
  const none = s => ({ text: s }), warn = s => ({ text: s, bad: true });

  async function flood(at) {
    const hits = await Promise.all(FLOOD.map(async ([key, name, layers]) => {
      const found = await Promise.all(layers.map(([l]) => ask(key, l, at)));
      const i = found.findIndex(x => x.length); return i < 0 ? null : `${t(...name)}: ${once(layers[i][1])}`;
    }));
    const bad = hits.filter(Boolean);
    return bad.length ? warn(esc(bad.join("; ")) + `. <span class="muted">${t("Показан самый частый сценарий, при котором вода доходит до этой точки.", "Parādīts biežākais scenārijs, kurā ūdens sasniedz šo punktu.", "Shows the most frequent scenario in which water reaches this point.")}</span>`)
      : none(t("Точка не попадает в зоны затопления даже раз в 200 лет. Карты охватывают не все реки.", "Punkts nav applūstošajās zonās pat reizi 200 gados. Kartes neaptver visas upes.", "The point is outside the flood zones, even for a once-in-200-years event. The maps do not cover every river."));
  }
  async function noise(at) {
    const rows = await Promise.all(NOISE.map(async ([key, day_, night, name]) => {
      const [a, b] = await Promise.all([day_, night].map(async l => (await ask(key, l, at)).map(x => level(x.category)).filter(Boolean).sort((x, y) => y[0] - x[0])[0]));
      return (a || b) && { name, a, b };
    }));
    const list = rows.filter(Boolean), top = Math.max(0, ...list.map(r => r.a?.[0] || 0)), night = Math.max(0, ...list.map(r => r.b?.[0] || 0));
    if (!list.length) return none(t("На картах шума эта точка не отмечена. Карты есть только для Риги, крупных госдорог, железных дорог и аэропорта.", "Trokšņa kartēs šis punkts nav atzīmēts. Kartes ir tikai Rīgai, lielākajiem valsts autoceļiem, dzelzceļam un lidostai.", "This point is not marked on the noise maps. They only cover Riga, major state roads, railways and the airport."));
    const text = list.map(r => `${t(...r.name)}: ${[r.a && `${r.a[1]} ${t("дБ в среднем за сутки", "dB vidēji diennaktī", "dB day-evening-night average")}`, r.b && `${r.b[1]} ${t("дБ ночью", "dB naktī", "dB at night")}`].filter(Boolean).join(", ")}`).join("; ");
    return { text: `${esc(text)}. <span class="muted">${t("ВОЗ советует, чтобы шум дорог был ниже 53 дБ за сутки и 45 дБ ночью.", "PVO iesaka, lai ceļu troksnis būtu zem 53 dB diennaktī un 45 dB naktī.", "The WHO recommends road noise below 53 dB over the day and 45 dB at night.")}</span>`, bad: top >= 65 || night >= 55 };
  }
  const PLAN = "indekss,veids,nosaukums,dok_nos,dok_datums_no";
  const zoneName = z => { const k = /^[A-Za-zŪū]+/.exec(z.indekss || "")?.[0]; return `<b>${esc(lang == "lv" ? z.veids : House.zone(k) || z.veids)}</b>${z.indekss ? ` (${esc(z.indekss)})` : ""}`; };
  const doc = z => `<br><span class="muted" lang="lv">${esc(z.dok_nos || "")}${z.dok_datums_no ? ", " + day(z.dok_datums_no.slice(0, 10)) : ""}</span>`;
  async function zoning(at) {
    const z = await ask("zone", "funkcionalais_zonejums", at, PLAN);
    return none(z.length ? z.map(x => zoneName(x) + doc(x)).join("<br>") : t("Зона в общей базе планировок не найдена.", "Zona teritorijas plānojumu datubāzē nav atrasta.", "No zone found in the national planning database."));
  }
  async function special(at) {
    const z = await ask("zone", "teritorijas_ar_ipasiem_noteikumiem", at, PLAN), names = [...new Set(z.map(x => (x.nosaukums || x.veids || "").trim()).filter(Boolean))];
    return none(names.length ? `<ul lang="lv" style="margin:0;padding-left:18px">${names.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : t("Нет", "Nav", "None"));
  }
  async function draft(at) {
    const z = (await Promise.all(["funkcionalais_zonejums", "teritorijas_ar_ipasiem_noteikumiem"].map(l => ask("draft", l, at, PLAN)))).flat();
    const docs = new Map(z.map(x => [x.dok_nos, x]));
    return docs.size ? warn([...docs.values()].map(x => (z.includes(x) && x.indekss ? zoneName(x) : "") + doc(x)).join("<br>")) : none(t("Для этой точки новых планов на обсуждении нет.", "Šim punktam apspriešanā jaunu plānojumu nav.", "No new plans under discussion for this point."));
  }
  async function nature(at) {
    const z = [...new Set((await ask("nature", "ProtectedSitesDesignationLayers", at, "designation")).map(x => x.designation || ""))];
    return z.length ? warn(esc(z.map(k => pick(NATURE, k) || k || t("охраняемая территория", "aizsargājama teritorija", "protected area")).join(", "))) : none(t("Точка вне охраняемых территорий.", "Punkts ir ārpus aizsargājamām teritorijām.", "The point is outside protected areas."));
  }
  const metres = m => m < 950 ? `${n(Math.round(m / 10) * 10)} ${t("м", "m", "m")}` : `${n(m / 1000, 1)} ${t("км", "km", "km")}`;
  const kindOf = d => t(...(d[2] ? ["загрязнено", "piesārņota", "polluted"] : ["возможно загрязнено", "potenciāli piesārņota", "potentially polluted"]));
  async function dirty({ lat, lon }) {
    const near = (await Data.risks()).dirty.map(d => ({ d, m: Math.min(...(d[6].length ? d[6] : [d]).map(p => Estimate.distance(lat, lon, p[0], p[1]))) })).filter(x => x.m <= 500).sort((a, b) => a.m - b.m);
    if (!near.length) return none(t("В радиусе 500 м мест из реестра нет.", "500 m rādiusā reģistrā iekļautu vietu nav.", "No registered sites within 500 m."));
    return { bad: near.some(x => x.m <= 200 || x.d[2]), text: `<ul style="margin:0;padding-left:18px">${near.slice(0, 8).map(({ d, m }) => `<li>${metres(m)}: ${kindOf(d)}, ${esc(pick(PLACE, d[4]) || d[4])}<br><span class="muted" lang="lv">${esc(d[3])}</span></li>`).join("")}</ul>${near.length > 8 ? `<p class="muted">${t("Всего", "Kopā", "Total")}: ${near.length}</p>` : ""}` };
  }
  async function ruins({ lat, lon }) {
    const own = new Set(res.address.houses || []), near = (await Data.risks()).ruins.map(d => ({ d, m: own.has(d[4]) ? 0 : Estimate.distance(lat, lon, d[0], d[1]) })).filter(x => x.m <= 300).sort((a, b) => a.m - b.m);
    if (!near.length) return none(t("В радиусе 300 м нет. Список ведёт только Рига.", "300 m rādiusā nav. Sarakstu uztur tikai Rīga.", "None within 300 m. Only Riga keeps this list."));
    return { bad: own.has(near[0].d[4]), text: `<ul style="margin:0;padding-left:18px">${near.slice(0, 8).map(({ d, m }) => `<li>${own.has(d[4]) ? `<b>${t("по этому адресу", "šajā adresē", "at this address")}</b>, ${t("строение", "būve", "structure")} ${esc(d[4].slice(-3))}` : metres(m)}: ${esc(d[3])}, ${t("класс", "klase", "class")} ${esc(d[2])}</li>`).join("")}</ul>${near.length > 8 ? `<p class="muted">${t("Всего", "Kopā", "Total")}: ${near.length}</p>` : ""}` };
  }

  const ROWS = [
    [["Риски", "Riski", "Risks"], [[["Затопление", "Applūšana", "Flooding"], flood], [["Шум", "Troksnis", "Noise"], noise], [["Загрязнённые места", "Piesārņotās vietas", "Polluted sites"], dirty], [["Деградирующие здания", "Vidi degradējošas būves", "Derelict buildings"], ruins]]],
    [["Планировка", "Plānojums", "Planning"], [[["Разрешённое использование", "Funkcionālā zona", "Zoning"], zoning], [["Особые условия", "Īpašie noteikumi", "Special rules"], special], [["Планы на обсуждении", "Plānojumi apspriešanā", "Plans under discussion"], draft], [["Охрана природы", "Dabas aizsardzība", "Nature protection"], nature]]],
  ];
  const cache = new Map();
  function render(el) {
    const a = res.address;
    if (a.lat == null) { el.innerHTML = `<p class="card">${t("У этого адреса нет координат, карты рисков проверить нельзя.", "Šai adresei nav koordinātu, riska kartes pārbaudīt nevar.", "This address has no coordinates, so the risk maps can't be checked.")}</p>`; return; }
    const wait = t("Проверяю…", "Pārbauda…", "Checking…");
    el.innerHTML = ROWS.map(([title, rows], i) => `<div class="card"><h2>${t(...title)}</h2><dl>${rows.map(([name], j) => `<dt>${t(...name)}</dt><dd id="rk${i}${j}" aria-live="polite" class="muted">${wait}</dd>`).join("")}</dl></div>`).join("") +
      `<p class="muted" style="margin-top:14px">${t("Проверена одна точка: дом или середина участка. Край участка может попасть в другую зону, поэтому посмотрите и слои на карте. Источники: LVĢMC, TAPIS, Dabas aizsardzības pārvalde, Rīgas dome; список загрязнённых мест 2024 года. Для строительства запрашивайте справку у самоуправления.",
        "Pārbaudīts viens punkts: ēka vai zemes vienības vidus. Zemes vienības mala var būt citā zonā, tāpēc apskatiet arī kartes slāņus. Avoti: LVĢMC, TAPIS, Dabas aizsardzības pārvalde, Rīgas dome; piesārņoto vietu saraksts no 2024. gada. Būvniecībai pieprasiet izziņu pašvaldībā.",
        "One point was checked: the building or the middle of the parcel. The edge of a parcel may fall in another zone, so look at the map layers too. Sources: LVĢMC, TAPIS, Nature Conservation Agency, Riga City Council; the list of polluted sites is from 2024. Before building, ask the municipality for an official statement.")}</p>`;
    ROWS.forEach(([, rows], i) => rows.forEach(([, check], j) => {
      const box = $(`rk${i}${j}`), key = `${lang} ${i}${j} ${a.std}`;
      const run = () => {
        if (!cache.has(key)) { const p = check(a); cache.set(key, p); p.catch(() => cache.delete(key)); }
        cache.get(key).then(r => { box.className = r.bad ? "alert" : ""; box.innerHTML = r.text; }, () => {
          box.className = "muted"; box.innerHTML = `${t("Сервис не ответил, эта проверка не выполнена.", "Serviss neatbildēja, šī pārbaude nav veikta.", "The service did not respond, so this was not checked.")} <button class="link">${t("Повторить", "Mēģināt vēlreiz", "Try again")}</button>`;
          box.querySelector("button").onclick = () => { box.textContent = wait; run(); };
        });
      };
      run();
    }));
  }

  /* --- слои карты --- */
  const FLOODS = [["#97ddf2", ["раз в 10 лет", "reizi 10 gados", "once in 10 years"]], ["#63faf2", ["раз в 100 лет", "reizi 100 gados", "once in 100 years"]], ["#cffaf2", ["раз в 200 лет", "reizi 200 gados", "once in 200 years"]]];
  const DB = [["#ffecd9", "50–54"], ["#f4c5a3", "55–59"], ["#ec9c80", "60–64"], ["#e26b51", "65–69"], ["#d73a26", "70–74"], ["#cc0000", "75+"]].map(([c, s]) => [c, [s + " дБ", s + " dB", s + " dB"]]);
  const ZONES = [["#fff38c", "DzS"], ["#ffd37f", "DzM"], ["#d79e84", "DzD"], ["#ff7382", "P"], ["#cd6699", "JC"], ["#c29ed7", "R"], ["#e1e1e1", "TR"], ["#c5c5c5", "TA"], ["#a4ff23", "DA"], ["#d1e6b4", "M"], ["#ffffe0", "L"], ["#c8ebff", "Ū"]];
  const mark = (d, color, text) => L.circleMarker([d[0], d[1]], { radius: 6, weight: 2, color: "#fff", fillColor: color, fillOpacity: 1 }).bindPopup(text);
  const LAYERS = [
    { name: ["Зоны планировки", "Funkcionālās zonas", "Zoning"], wms: [["zone", "funkcionalais_zonejums"]], legend: () => ZONES.map(([c, k]) => [c, House.zone(k)]) },
    { name: ["Затопление", "Applūšana", "Flooding"], wms: [["spring", "0,1,3,2"], ["sea", "0,1,2"], ["ice", "0,1,2"]], legend: () => FLOODS.map(([c, s]) => [c, t(...s)]) },
    { name: ["Шум за сутки", "Diennakts troksnis", "Day-evening-night noise"], wms: [["city", "9"], ["road", "25"], ["rail", "0"], ["air", "1"]], legend: () => DB.map(([c, s]) => [c, t(...s)]) },
    { name: ["Охраняемая природа", "Aizsargājamās dabas teritorijas", "Protected nature"], wms: [["nature", "ProtectedSitesDesignationLayers"]], legend: () => [["#aaa", t("охраняемая территория", "aizsargājama teritorija", "protected area"), "tint-nature"]] },
    { name: ["Лес", "Mežs", "Forest"], wms: [["forest", "vmd_lc_values"]], legend: () => [["#aaa", t("лесной участок (данные 2022 года)", "meža nogabals (2022. gada dati)", "forest stand (2022 data)"), "tint-forest"]] },
    { name: ["Загрязнённые места", "Piesārņotās vietas", "Polluted sites"], load: async () => (await Data.risks()).dirty, legend: () => [["#a3231a", t("загрязнено", "piesārņota vieta", "polluted")], ["#d98a00", t("возможно загрязнено", "potenciāli piesārņota vieta", "potentially polluted")]],
      draw: d => mark(d, d[2] ? "#a3231a" : "#d98a00", () => `<b>${esc(d[3])}</b><br>${kindOf(d)}, ${esc(pick(PLACE, d[4]) || d[4])}<br><span class="muted">${esc(d[5])}</span>`) },
    { name: ["Деградирующие здания Риги", "Vidi degradējošas būves Rīgā", "Derelict buildings in Riga"], load: async () => (await Data.risks()).ruins, legend: () => [["#5b4636", t("здание с присвоенным классом", "klasificēta būve", "classified building")]],
      draw: d => mark(d, "#5b4636", () => `<b>${esc(d[3])}</b><br>${t("деградирующее здание, класс", "vidi degradējoša būve, klase", "derelict building, class")} ${esc(d[2])}<br><span class="muted">${esc(d[4])}</span>`) },
    ...Around.layers(), ...Ads.layers(),
  ];
  const TINT = { nature: true, forest: true };                // эти сервисы рисуют всё серым, цвет задаёт фильтр в стилях
  const ZOOM = 12;
  let box = null;
  function setup() {
    map.createPane("wms").style.zIndex = 300;
    for (const l of LAYERS) {
      l.busy = new Set();
      l.layer = L.layerGroup(l.wms ? l.wms.map(([key, layers]) => L.tileLayer.wms(HOST + S[key], { layers, format: "image/png", transparent: true, className: TINT[key] ? "tint-" + key : "", version: "1.1.1", pane: "wms", opacity: .65, tileSize: key == "forest" ? 512 : 1024, minZoom: ZOOM, maxZoom: 19, referrerPolicy: "no-referrer" })
        .on("tileerror", () => { l.broken = true; legend(); }).on("loading", () => { l.broken = false; l.busy.add(key); legend(); }).on("load remove", () => { l.busy.delete(key); legend(); })) : []);
    }
    const c = L.control({ position: "bottomright" }); c.onAdd = () => { box = L.DomUtil.create("div", "map-legend"); L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box); return box; }; c.addTo(map);
    map.on("layeradd layerremove", e => { const l = LAYERS.find(x => x.layer == e.layer); if (l) { l.broken = false; points(); legend(); } });
    map.on("moveend", () => { points(); legend(); });
    legend();
  }
  function legend() {
    if (!box) return;
    const on = LAYERS.filter(l => map.hasLayer(l.layer));
    box.hidden = !on.length;
    box.innerHTML = on.map(l => `<p><b>${t(...l.name)}</b></p>${map.getZoom() < (l.zoom || ZOOM) ? `<p>${t("Приблизьте карту", "Pietuviniet karti", "Zoom in")}</p>` : l.broken ? `<p>${t("Часть карты не загрузилась", "Daļa kartes netika ielādēta", "Part of the map did not load")}</p>` : l.busy.size ? `<p>${t("Загружается…", "Ielādē…", "Loading…")}</p>` : ""}${l.legend().map(([c, s, tint = ""]) => `<p><i class="${tint}" style="background:${c}"></i>${esc(s)}</p>`).join("")}`).join("");
  }
  async function points() {
    for (const l of LAYERS.filter(x => x.load)) {
      if (!map.hasLayer(l.layer)) continue;
      const area = map.getBounds().pad(.1), my = l.turn = (l.turn || 0) + 1, close = map.getZoom() >= (l.zoom || ZOOM);
      const rows = close ? await l.load(area).catch(() => null) : [];
      if (my != l.turn || !map.hasLayer(l.layer)) continue;    // карту успели сдвинуть, ответ устарел
      l.broken = !rows;
      const near = (rows || []).filter(d => area.contains([d.lat ?? d[0], d.lon ?? d[1]])), keep = new Set(near);
      // отметки не пересоздаются: сдвиг карты под всплывающее окно закрыл бы это окно
      l.marks ??= new Map(); for (const [d, m] of l.marks) if (!keep.has(d)) { l.layer.removeLayer(m); l.marks.delete(d); }
      if (!rows) legend();
      for (const d of near) if (!l.marks.has(d)) l.marks.set(d, l.draw(d).addTo(l.layer));
    }
  }
  return { render, setup, legend, layers: () => LAYERS.map(l => [l.layer, l.name]), ask, read, level };
})();
