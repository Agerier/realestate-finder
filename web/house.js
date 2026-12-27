/* Вкладка «Дом и земля»: кадастр, стоимость, ограничения, энергокласс, стройки */
const House = (() => {
  const STATE = { V1: ["очень хорошее", "ļoti labs", "very good"], V2: ["хорошее", "labs", "good"], V3: ["удовлетворительное", "apmierinošs", "satisfactory"], V4: ["неудовлетворительное", "neapmierinošs", "unsatisfactory"], V5: ["критическое или здание разрушено", "kritisks vai ēka sabrukusi", "critical or collapsed"] };
  const OWNER = { "fiziska persona": ["частное лицо", "fiziska persona", "private individual"], "juridiska persona": ["компания", "juridiska persona", "company"], "pašvaldība": ["самоуправление", "pašvaldība", "municipality"], "valsts": ["государство", "valsts", "state"] };
  const MATERIAL = [["Koka karkas", "деревянный каркас", "timber frame"], ["Koka vairogi", "деревянные щиты", "timber panels"], ["Koka baļķi", "брёвна, брус", "logs, beams"], ["Ķieģeļu mūris", "кирпич", "brick"], ["Vieglbetona bloki", "лёгкобетонные блоки", "lightweight concrete blocks"],
    ["Dzelzsbetona paneļi", "железобетонные панели", "reinforced concrete panels"], ["Monolīt", "монолитный бетон", "monolithic concrete"], ["Metāla karkas", "металлокаркас", "metal frame"], ["Arbolīta", "газобетон, арболит, керамзитобетон", "aerated or expanded-clay concrete"], ["Gāzbetona", "газобетон, керамзитобетон", "aerated or expanded-clay concrete"],
    ["Akmens mūris", "камень", "stone"], ["Keramikas bloku", "керамические блоки", "ceramic blocks"], ["Stikla", "стекло", "glass"], ["Cits", "другой материал", "other material"], ["Azbestcementa", "шифер (асбестоцемент)", "asbestos cement sheets"], ["Metāl", "металл", "metal"], ["Koks", "дерево", "wood"], ["Koka", "дерево", "wood"],
    ["Ruberoīds", "рубероид", "roofing felt"], ["Bitumena", "битумная черепица", "bitumen shingles"], ["Dzelzsbeton", "железобетон", "reinforced concrete"], ["Betona, slānekļa", "черепица", "tiles"], ["Sintētisko", "синтетические листы", "synthetic sheets"], ["Šķiedrcementa", "фиброцемент", "fibre cement"], ["Tērauda", "сталь или полимерные листы", "steel or polymer sheets"]];
  const material = lv => { const m = lv && MATERIAL.find(([k]) => lv.startsWith(k)); return !lv ? "" : lang == "lv" || !m ? lv : t(m[1], lv, m[2]); };
  // по началу кода классификатора VZD, самое длинное совпадение важнее
  const LIMITS = {
    "73110204": ["Затопляемая территория (вероятность 10 %)", "Applūstošā teritorija (10 % varbūtība)", "Flood-prone area (10% probability)", 1], "731101": ["Прибрежная защитная полоса моря", "Jūras piekrastes aizsargjosla", "Coastal protection zone", 1],
    "731102": ["Защитная полоса водоёма", "Ūdensobjekta aizsargjosla", "Water body protection zone", 1], "731105": ["Бечевник (проход вдоль берега)", "Tauvas josla", "Towpath along the shore", 1], "731104": ["Мелиорация", "Meliorācija", "Land drainage"], "731109": ["Защитная зона водозабора", "Ūdens ņemšanas vietas aizsargjosla", "Water intake protection zone", 1],
    "731201": ["Водопровод и канализация", "Ūdensvads un kanalizācija", "Water and sewer lines"], "731202": ["Магистральный газопровод", "Maģistrālais gāzesvads", "Main gas pipeline", 1], "731203": ["Дорога или улица", "Ceļš vai iela", "Road or street"], "73120304": ["Железная дорога", "Dzelzceļš", "Railway", 1], "73120305": ["Железная дорога", "Dzelzceļš", "Railway", 1], "73120306": ["Железная дорога с опасными грузами", "Dzelzceļš ar bīstamām kravām", "Railway carrying dangerous goods", 1],
    "731204": ["Линии связи", "Elektronisko sakaru līnijas", "Telecom lines"], "731205": ["Электросети", "Elektrotīkli", "Power lines"], "731206": ["Теплосети", "Siltumtīkli", "Heating network"], "73120702": ["Зона полётов и навигации", "Aviācijas navigācijas zona", "Aviation navigation zone"], "731207": ["Навигация или военный объект", "Navigācijas vai militārs objekts", "Navigation or military facility"], "731208": ["Газопровод", "Gāzesvads", "Gas pipeline"],
    "7313": ["Охрана природы", "Dabas aizsardzība", "Nature protection", 1], "731309": ["Ограничение строительства по плану", "Būvniecības ierobežojums plānojumā", "Building restriction in the spatial plan", 1], "731308": ["Охраняемое дерево или объект природы", "Aizsargājams koks vai dabas objekts", "Protected tree or natural feature", 1], "731401": ["Памятник культуры", "Kultūras piemineklis", "Cultural monument", 1], "731402": ["Защитная зона памятника культуры", "Kultūras pieminekļa aizsardzības zona", "Monument protection zone", 1],
    "7315": ["Сервитут", "Servitūts", "Easement", 1], "731503": ["Дорожный сервитут", "Ceļa servitūts", "Right of way", 1], "731608": ["Санитарная зона кладбища", "Kapsētas aizsargjosla", "Cemetery sanitary zone", 1], "731606": ["Санитарная зона очистных", "Notekūdeņu attīrīšanas aizsargjosla", "Wastewater plant sanitary zone", 1], "731601": ["Геодезический пункт", "Ģeodēziskais punkts", "Geodetic point"] };
  const STAGE = [0, ["замысел", "iecere", "proposal"], ["проектирование", "projektēšana", "design"], ["подготовка к работам", "sagatavošanās būvdarbiem", "preparing for works"], ["строительство", "būvdarbi", "under construction"], ["сдача в эксплуатацию", "nodošana ekspluatācijā", "commissioning"], ["завершено", "pabeigts", "completed"]];
  const WORK = [0, ["Новое строительство", "Jauna būvniecība", "New construction"], ["Перестройка", "Pārbūve", "Reconstruction"], ["Обновление", "Atjaunošana", "Renovation"], ["Обновление фасада", "Fasādes atjaunošana", "Facade renovation"], ["Снос", "Nojaukšana", "Demolition"], ["Реставрация", "Restaurācija", "Restoration"], ["Смена назначения", "Lietošanas veida maiņa", "Change of use"]];
  // буквенные коды - зона из планировки, если назначение ещё не определено
  const ZONE = { DzS: ["зона частных домов", "savrupmāju apbūves teritorija", "detached housing zone"], DzM: ["зона малоэтажного жилья", "mazstāvu dzīvojamās apbūves teritorija", "low-rise housing zone"], DzD: ["зона многоэтажного жилья", "daudzstāvu dzīvojamās apbūves teritorija", "high-rise housing zone"], JC: ["зона смешанного центра", "jauktas centra apbūves teritorija", "mixed-use centre zone"],
    P: ["зона общественной застройки", "publiskās apbūves teritorija", "public building zone"], R: ["промышленная зона", "rūpnieciskās apbūves teritorija", "industrial zone"], TR: ["зона транспорта", "transporta infrastruktūras teritorija", "transport zone"], TA: ["зона технической застройки", "tehniskās apbūves teritorija", "technical facilities zone"],
    DA: ["природа и зелень", "dabas un apstādījumu teritorija", "nature and greenery zone"], M: ["лесная зона", "mežu teritorija", "forest zone"], L: ["сельскохозяйственная зона", "lauksaimniecības teritorija", "agricultural zone"], "Ū": ["водная зона", "ūdeņu teritorija", "water zone"] };
  const purpose = k => pick(ZONE, k) || pick(PURPOSE, k.slice(0, 2)) || k;
  const stage = i => t(...STAGE[i]), work = i => t(...WORK[i]);
  const money = v => v == null ? "" : eur(v, 0);
  const wearOf = w => { const k = /^V\d$/.test(w) ? w : /^\d+$/.test(w || "") ? (+w <= 12 ? "V1" : +w <= 32 ? "V2" : +w <= 52 ? "V3" : +w <= 84 ? "V4" : "V5") : ""; return k ? t(...STATE[k]) : ""; };
  const mainUse = codes => { const top = [...codes].sort((a, b) => b[1] - a[1])[0]; return top ? purpose(top[0]) : ""; };

  function limits(ids, names) {
    const groups = new Map();
    for (const id of ids) {
      const k = Object.keys(LIMITS).filter(p => id.startsWith(p)).sort((a, b) => b.length - a.length)[0] || id;
      (groups.get(k) || groups.set(k, []).get(k)).push(names[id] || id);
    }
    const rows = [...groups].map(([k, list]) => ({ title: LIMITS[k] ? t(...LIMITS[k]) : list[0], key: LIMITS[k]?.[3], list })).sort((a, b) => (b.key || 0) - (a.key || 0));
    const draw = r => `<details><summary>${esc(r.title)}</summary><ul class="muted" lang="lv">${r.list.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>`;
    return rows.map(draw).join("");
  }
  const owners = p => p?.w?.map(x => pick(OWNER, x) || x).join(", ") || "";
  const valueRows = v => v ? [[t("Кадастровая стоимость (для налога)", "Fiskālā kadastrālā vērtība (nodoklim)", "Cadastral value (for tax)"), money(v[0])], [t("Прогноз на 2027 год", "Prognoze 2027. gadam", "Forecast for 2027"), v[2] != v[0] ? money(v[2]) : ""], [t("Универсальная кадастровая стоимость", "Universālā kadastrālā vērtība", "Universal cadastral value"), money(v[1])]] : [];
  const propRows = p => [[t("Собственник", "Īpašnieks", "Owner"), owners(p)], [t("Номер раздела земельной книги", "Zemesgrāmatas nodalījums", "Land Register folio"), p?.z], [t("Название", "Nosaukums", "Name"), p?.n]];

  function buildingCard(code, b, prop) {
    const c = b.c;
    return dl([[t("Кадастровое обозначение", "Kadastra apzīmējums", "Cadastral designation"), code], [t("Назначение", "Lietošanas veids", "Use"), pick(USE, b.u) || b.n], [t("Год постройки", "Ekspluatācijas gads", "Year commissioned"), b.y], [t("Состояние здания", "Ēkas stāvoklis", "Building condition"), wearOf(b.w)],
      [t("Энергокласс", "Energoefektivitātes klase", "Energy class"), c && `${c[0]} (${t("до", "līdz", "until")} ${day(c[2])})`], [t("Отопление по сертификату", "Apkure pēc sertifikāta", "Heating per certificate"), c && +c[3] ? n(c[3]) + " kWh/m²" : ""],
      [t("Этажей", "Stāvi", "Floors"), b.f && b.f + (b.d ? t(` и ${b.d} подземных`, ` un ${b.d} pazemes`, ` and ${b.d} below ground`) : "")], [t("Площадь", "Platība", "Area"), m2(b.a)], [t("Квартир и помещений", "Telpu grupas", "Units"), b.g], [t("Стены", "Sienas", "Walls"), material(b.s)], [t("Крыша", "Jumts", "Roof"), material(b.r)],
      ...valueRows(b.v), ...propRows(prop)]);
  }
  function parcelCard(code, p, prop, names) {
    const uses = p.u.map(([k, a]) => `${purpose(k)} (${k}): ${m2(a)}`).join("; ");
    return dl([[t("Кадастровое обозначение", "Kadastra apzīmējums", "Cadastral designation"), code], [t("Площадь", "Platība", "Area"), m2(p.a)], [t("Назначение", "Lietošanas mērķis", "Purpose"), uses], ...valueRows(p.v), ...propRows(prop)]) +
      `<h3>${t("Ограничения и защитные зоны", "Apgrūtinājumi un aizsargjoslas", "Restrictions and protection zones")}</h3>${p.e ? limits(p.e, names) : `<p class="muted">${t("Не зарегистрированы.", "Nav reģistrēti.", "None registered.")}</p>`}`;
  }

  let sites = null, sitesFor = null;
  async function render(el) {
    const my = res, a = res.address;
    el.innerHTML = `<p class="muted card">${t("Загружаю кадастр…", "Ielādē kadastru…", "Loading cadastre…")}</p>`;
    const parcels = [...new Set([...(a.parcels || []), ...(a.houses || []).map(c => c.slice(0, 11))])], houses = [...(a.houses || [])];
    let kad, names;
    try {
      [kad, names] = await Promise.all([Data.cadastre([...parcels, ...houses]), Data.limitNames()]);
      if (a.cad) for (const k of Object.keys(kad.b)) if (k.startsWith(a.cad) && !houses.includes(k)) houses.push(k);
      if (sitesFor != my) { sites = a.lat == null ? [] : await Data.sites({ lat: a.lat, lon: a.lon, radius: 700 }); sitesFor = my; }
    } catch (e) { el.innerHTML = `<p class="card">${esc(errText(e))}</p>`; return; }
    if (res != my || tab != "house" || $("panel") != el) return;
    houses.sort((x, y) => (+kad.b[y]?.a || 0) - (+kad.b[x]?.a || 0));
    const f = a.flat && a.units?.[a.flat];
    let h = "";
    if (f) h += `<div class="card"><h2>${t("Квартира или помещение", "Dzīvoklis vai telpu grupa", "Flat or unit")} ${esc(a.flat)}</h2>${dl([[t("Кадастровое обозначение", "Kadastra apzīmējums", "Cadastral designation"), f[0]], [t("Площадь", "Platība", "Area"), m2(f[1])], [t("Этаж", "Stāvs", "Floor"), f[2]], [t("Всего помещений", "Telpu skaits", "Rooms in total"), f[3]], ...valueRows([f[4], f[5], f[4]])])}</div>`;
    h += houses.filter(c => kad.b[c]).map((c, i) => { const b = kad.b[c], title = b.n || pick(USE, b.u) || t("Здание", "Ēka", "Building"); return i < 1 ? `<div class="card"><h2>${esc(pick(USE, b.u) || title)}</h2>${buildingCard(c, b, kad.o[b.o])}</div>` : `${i == 1 ? `<div class="card"><h2>${t("Другие здания по адресу", "Citas ēkas šajā adresē", "Other buildings here")}</h2>` : ""}<details><summary>${esc([pick(USE, b.u) || title, m2(b.a), b.y].filter(Boolean).join(" · "))}</summary>${buildingCard(c, b, kad.o[b.o])}</details>`; }).join("") + (houses.filter(c => kad.b[c]).length > 1 ? "</div>" : "");
    h += parcels.filter(c => kad.p[c]).map(c => `<div class="card"><h2>${t("Земельный участок", "Zemes vienība", "Land parcel")}</h2>${parcelCard(c, kad.p[c], kad.o[kad.p[c].o], names)}</div>`).join("");
    const units = Object.entries(a.units || {}).sort((x, y) => x[0].localeCompare(y[0], "lv", { numeric: true }));
    if (units.length && !a.flat) h += `<div class="card"><details style="border:0"><summary><b>${t("Квартиры и помещения", "Dzīvokļi un telpas", "Flats and units")}: ${n(units.length)}</b></summary><div class="scroll" style="border:0"><table><thead><tr><th>${t("Номер", "Numurs", "Number")}</th><th>${t("Площадь", "Platība", "Area")}</th><th>${t("Этаж", "Stāvs", "Floor")}</th><th>${t("Кадастровая стоимость", "Kadastrālā vērtība", "Cadastral value")}</th></tr></thead><tbody>${units.map(([k, u]) => `<tr><td><button class="plain" data-unit="${esc(k)}">${esc(k)}</button></td><td>${m2(u[1], 1)}</td><td>${esc(u[2])}</td><td>${money(u[4])}</td></tr>`).join("")}</tbody></table></div></details></div>`;
    if (!h) h = `<p class="empty" style="margin-top:16px">${t("В кадастре с этим адресом не связано ни одно здание или участок. Нажмите на участок на карте.", "Kadastrā ar šo adresi nav saistīta neviena ēka vai zemes vienība. Nospiediet uz zemes vienības kartē.", "No building or parcel is linked to this address in the cadastre. Click a parcel on the map.")}</p>`;
    const case_ = ([no, name, kind, st, d], where) => `<dt>${day(d)}<br>${no}</dt><dd><b>${work(kind)}, ${stage(st)}</b><br>${esc(name)}${where ? `<br><span class="muted">${esc(where)}</span>` : ""}</dd>`;
    if (a.projects?.length) h += `<div class="card"><h2>${t("Стройки и ремонты по этому адресу", "Būvniecība šajā adresē", "Construction at this address")}</h2><dl>${a.projects.map(p => case_(p)).join("")}</dl></div>`;
    const own = new Set((a.projects || []).map(p => p[0])), near = sites.filter(s => !own.has(s.no));
    h += `<div class="card"><h2>${t("Идущие стройки в радиусе 700 м", "Notiekoša būvniecība 700 m rādiusā", "Ongoing construction within 700 m")}: ${n(near.length)}</h2>${near.length ? `<dl>${near.slice(0, 15).map(s => case_([s.no, s.name, s.kind, s.stage, s.date], [s.where, `${n(Math.round(s.m / 10) * 10)} ${t("м", "m", "m")}`].filter(Boolean).join(" · "))).join("")}</dl>` : ""}<p class="muted" style="margin-top:8px">${t("Начаты за последние 5 лет и не завершены в системе BIS, без инженерных сетей и дорог.", "Sāktas pēdējos 5 gados un BIS nav pabeigtas, bez inženiertīkliem un ceļiem.", "Started in the last 5 years and not completed in BIS, excluding utilities and roads.")}</p></div>`;
    el.innerHTML = h;
    el.querySelectorAll("[data-unit]").forEach(b => b.onclick = () => openAddress(res.addr, b.dataset.unit));
  }

  /* --- границы на карте --- */
  const drawn = new Map(); let group = null, canvas = null, index = null, marks = null, busy = 0;
  const HUE = "#7d6a55", OWN = "#0f8a5f";
  function rings(list) { return list.map(r => { const out = []; let y = 0, x = 0; for (let i = 0; i < r.length; i += 2) { y += r[i]; x += r[i + 1]; out.push([y / 1e6, x / 1e6]); } return out; }); }
  async function outline() {
    if (!group || !map.hasLayer(group) || map.getZoom() < 16) { group?.clearLayers(); drawn.clear(); return; }
    index ??= await Data.groups();
    const b = map.getBounds(), my = ++busy, box = [b.getSouth() * 1e6, b.getWest() * 1e6, b.getNorth() * 1e6, b.getEast() * 1e6];
    const need = Object.keys(index).filter(g => { const i = index[g]; return i[0] <= box[2] && i[2] >= box[0] && i[1] <= box[3] && i[3] >= box[1]; });
    const bodies = await Promise.all(need.map(g => Data.shapes(g).catch(() => [[], []])));
    if (my != busy) return;
    const keep = new Set(), style = { renderer: canvas, color: HUE, weight: 1.2, fillColor: HUE };
    for (const [kind, rows] of [[0, bodies.flatMap(x => x[0])], [1, bodies.flatMap(x => x[1])]]) for (const [code, ...list] of rows) {
      const r = list[0]; if (r[0] < box[0] - 3e4 || r[0] > box[2] + 3e4 || r[1] < box[1] - 6e4 || r[1] > box[3] + 6e4) continue;
      keep.add(code); if (drawn.has(code)) continue;
      const p = L.polygon(rings(list), { ...style, fillOpacity: kind ? .22 : 0.01, weight: kind ? .8 : 1.4 });
      p.bindPopup("…", { maxWidth: Math.min(280, map.getSize().x - 110), minWidth: 190, autoPanPaddingTopLeft: [58, 12] }).on("popupopen", async e => e.popup.setContent(await info(code))); drawn.set(code, p); group.addLayer(p);
    }
    const own = new Set([...(res?.address.houses || []), ...(res?.address.parcels || [])]);   // выбранный адрес выделен цветом
    for (const [code, p] of drawn) {
      if (!keep.has(code)) { group.removeLayer(p); drawn.delete(code); continue; }
      const mine = own.has(code), house = code.length == 14; if (p.mine == mine) continue;
      p.mine = mine; p.setStyle({ color: mine ? OWN : HUE, fillColor: mine ? OWN : HUE, weight: mine ? 2.5 : house ? .7 : 1, opacity: mine ? 1 : .7, fillOpacity: mine ? (house ? .45 : .1) : house ? .16 : .01 }); if (mine) p.bringToFront();
    }
  }
  async function info(code) {                              // окно получает готовый текст: тогда карта сама сдвигается под его размер
    const el = document.createElement("div");
    try {
      const kad = await Data.cadastre([code]), p = kad.p[code], b = kad.b[code], o = p || b; if (!o) { el.textContent = code; return el; }
      const homes = (await Promise.all((o.h || []).slice(0, 6).map(h => Data.address(h)))).filter(Boolean);
      el.innerHTML = `<p><b>${p ? t("Участок", "Zemes vienība", "Parcel") : esc(pick(USE, b.u) || b.n)}</b><br>${code}</p><p>${[m2(o.a), p ? mainUse(p.u) : b.y, b && wearOf(b.w), o.v && `${t("кадастровая стоимость", "kadastrālā vērtība", "cadastral value")} ${money(o.v[0])}`].filter(Boolean).map(esc).join("<br>")}</p>` +
        homes.slice(0, 5).map(x => `<p><button data-home="${x.id}">${esc(x.std)}</button></p>`).join("") + `<button data-cad="${code.slice(0, 11)}">${t("Открыть участок и его сделки", "Atvērt zemes vienību un tās darījumus", "Open parcel and its deals")}</button>`;
      el.querySelectorAll("[data-home]").forEach(x => x.onclick = () => openAddress(+x.dataset.home));
      el.querySelector("[data-cad]").onclick = e => openParcel(e.target.dataset.cad);
    } catch (e) { el.textContent = errText(e); }
    return el;
  }
  function setup() {                                       // вызывается один раз, когда создана карта
    map.createPane("land").style.zIndex = 350; canvas = L.canvas({ pane: "land", padding: .2 }); group = L.layerGroup();
    map.on("moveend", () => outline().catch(() => {})); map.on("layeradd", e => e.layer == group && outline().catch(() => {}));
    return group;
  }
  async function construction() {                          // слой строек вокруг адреса
    marks ??= L.layerGroup(); marks.clearLayers();
    if (!res || res.address.lat == null) return marks;
    const list = await Data.sites({ lat: res.address.lat, lon: res.address.lon, radius: 1500 }).catch(() => []);
    for (const s of list) L.circleMarker([s.lat, s.lon], { radius: 6, weight: 2, color: "#fff", fillColor: "#7a3fb0", fillOpacity: 1 }).bindPopup(() => `<b>${work(s.kind)}, ${stage(s.stage)}</b><br>${s.name.length > 1 ? esc(s.name) + "<br>" : ""}${esc(s.where)}<br><span class="muted">${s.no}, ${day(s.date)}</span>`, { maxWidth: 280 }).addTo(marks);
    return marks;
  }
  return { render, setup, construction, material, zone: k => pick(ZONE, k) };
})();
