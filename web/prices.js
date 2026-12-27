/* Раздел «Цены по районам»: медианы по сделкам, посчитанные при сборке сайта */
const Prices = (() => {
  const LEVELS = { riga: ["Районы Риги", "Rīgas apkaimes", "Riga neighbourhoods"], city: ["Города", "Pilsētas", "Cities and towns"], area: ["Края", "Novadi", "Municipalities"] };
  const KINDS = { flat: ["Квартиры, €/м²", "Dzīvokļi, €/m²", "Flats, €/m²"], house: ["Частные дома с землёй, цена", "Privātmājas ar zemi, cena", "Houses with land, price"], land: ["Земля под частные дома, €/м²", "Zeme privātmājām, €/m²", "Land for houses, €/m²"] };
  const MIN = 5;                                            // по меньшему числу сделок медиана ничего не говорит
  let data = null, level = "riga", kind = "flat", open = "", sort = "count";
  const money = v => eur(v, kind != "house" && v < 100 ? 2 : 0);
  const percent = v => (v > 0 ? "+" : v < 0 ? "−" : "") + n(Math.abs(v), 0) + " %";
  const quarterEnd = i => { const [y, m] = status.data_end.split("-").map(Number); return new Date(Date.UTC(y, m - 1 - (19 - i) * 3, 1)).toLocaleDateString(LOCALE[lang], { month: "short", year: "numeric", timeZone: "UTC" }); };

  async function render() {
    const el = $("prices");
    if (!data) { el.innerHTML = `<p class="muted card">${t("Загружаю данные…", "Ielādē datus…", "Loading data…")}</p>`; try { data = await Data.stats(); } catch (e) { el.innerHTML = `<p class="card">${esc(errText(e))}</p>`; return; } }
    const rows = data.filter(r => r.level == level && r[kind]?.[1] >= MIN).map(r => { const [now, count, before, was] = r[kind]; return { name: r.name, now, count, change: was >= MIN ? (now / before - 1) * 100 : null }; });
    rows.sort((a, b) => sort == "name" ? a.name.localeCompare(b.name, "lv") : (b[sort] ?? -1e9) - (a[sort] ?? -1e9));
    const chips = (dict, attr, cur) => Object.entries(dict).map(([k, v]) => `<button class="chip" data-${attr}="${k}" aria-pressed="${k == cur}">${t(...v)}</button>`).join("");
    const th = (k, text) => `<th aria-sort="${sort == k ? (k == "name" ? "ascending" : "descending") : "none"}"><button class="plain" data-sort="${k}">${text}</button></th>`;
    el.innerHTML = `<div class="bar" style="margin-top:22px">${chips(LEVELS, "level", level)}</div><div class="bar">${chips(KINDS, "kindp", kind)}</div>
      <div id="trend"></div>
      <div class="scroll"><table><thead><tr>${th("name", t("Место", "Vieta", "Place"))}${th("now", t("Медиана за год", "Gada mediāna", "Median, last year"))}${th("change", t("К прошлому году", "Pret iepriekšējo gadu", "Versus year before"))}${th("count", t("Сделок", "Darījumi", "Deals"))}</tr></thead>
      <tbody>${rows.map(r => `<tr><td><button class="plain" data-place="${esc(r.name)}">${esc(r.name)}</button></td><td>${money(r.now)}</td><td>${r.change == null ? "–" : percent(r.change)}</td><td>${n(r.count)}</td></tr>`).join("")}</tbody></table></div>
      <p class="muted" style="margin-top:12px">${t(`Медиана: половина сделок дешевле, половина дороже. Год считается назад от ${day(status.data_end)}. Места, где меньше ${MIN} сделок за год, не показаны. Сделки с долями не учтены. Нажмите на место, чтобы увидеть цены за пять лет.`,
        `Mediāna: puse darījumu ir lētāki, puse dārgāki. Gads tiek skaitīts atpakaļ no ${day(status.data_end)} Vietas, kur gadā ir mazāk par ${MIN} darījumiem, nav parādītas. Domājamo daļu darījumi nav ņemti vērā. Nospiediet uz vietas, lai redzētu piecu gadu cenas.`,
        `Median: half of the deals are cheaper, half are more expensive. The year is counted back from ${day(status.data_end)}. Places with fewer than ${MIN} deals a year are not shown. Deals for shares are excluded. Select a place to see five years of prices.`)}</p>`;
    if (rows.some(r => r.name == open)) trend(data.find(r => r.level == level && r.name == open));
  }

  function trend(place) {
    const pts = place[kind][4].map(([v, c], i) => ({ i, v: c >= 3 ? v : null, c })), ok = pts.filter(p => p.v != null), box = $("trend");
    if (ok.length < 2) { box.innerHTML = `<div class="card" style="margin:0 0 16px"><h2>${esc(place.name)}</h2><p class="muted">${t("Для графика слишком мало сделок.", "Grafikam ir pārāk maz darījumu.", "Too few deals for a chart.")}</p></div>`; return; }
    const W = Math.max(280, Math.min(860, $("prices").clientWidth - 40)), H = 240, L0 = 64, R = 20, T = 14, B = 30, max = Math.max(...ok.map(p => p.v)), step = [1, 2, 2.5, 5, 10].map(k => k * 10 ** Math.floor(Math.log10(max / 4))).find(s => max / s <= 5), top = Math.ceil(max / step) * step;
    const x = i => L0 + i * (W - L0 - R) / 19, y = v => T + (1 - v / top) * (H - T - B);
    let path = "", pen = false; pts.forEach(p => { if (p.v == null) pen = false; else { path += `${pen ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`; pen = true; } });
    const ticks = []; for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
    box.innerHTML = `<div class="card" style="margin:0 0 16px"><div class="top"><div><h2>${esc(place.name)}</h2><p class="muted">${t(...KINDS[kind])}, ${t("медиана за каждые 3 месяца", "mediāna par katriem 3 mēnešiem", "median for every 3 months")}</p></div><button class="x" aria-label="${t("Закрыть", "Aizvērt", "Close")}">✕</button></div>
      <div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(place.name)}: ${quarterEnd(ok[0].i)} ${money(ok[0].v)}, ${quarterEnd(ok.at(-1).i)} ${money(ok.at(-1).v)}">
      ${ticks.map(v => `<line x1="${L0}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L0 - 8}" y="${y(v) + 4}" text-anchor="end">${n(v, 1)}</text>`).join("")}
      ${(W < 560 ? [3, 19] : [3, 7, 11, 15, 19]).map(i => `<text x="${x(i)}" y="${H - 8}" text-anchor="${i == 19 ? "end" : "middle"}">${quarterEnd(i)}</text>`).join("")}
      <path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <line id="cross" y1="${T}" y2="${H - B}" stroke="var(--muted)" hidden/><circle id="dot" r="5" fill="var(--accent)" stroke="var(--card)" stroke-width="2" cx="${x(ok.at(-1).i)}" cy="${y(ok.at(-1).v)}"/></svg><div class="tip" hidden></div></div>
      <details style="border:0"><summary class="muted">${t("Показать таблицей", "Rādīt tabulā", "Show as a table")}</summary><table>${ok.map(p => `<tr><td>${quarterEnd(p.i)}</td><td>${money(p.v)}</td><td>${plural(p.c, "deal")}</td></tr>`).join("")}</table></details></div>`;
    const svg = box.querySelector("svg"), tip = box.querySelector(".tip");
    svg.onpointermove = e => {
      const r = svg.getBoundingClientRect(), i = ((e.clientX - r.left) / r.width * W - L0) / ((W - L0 - R) / 19), p = ok.reduce((a, b) => Math.abs(b.i - i) < Math.abs(a.i - i) ? b : a);
      $("cross").removeAttribute("hidden"); $("cross").setAttribute("x1", x(p.i)); $("cross").setAttribute("x2", x(p.i)); $("dot").setAttribute("cx", x(p.i)); $("dot").setAttribute("cy", y(p.v));
      tip.hidden = false; tip.innerHTML = `<b>${money(p.v)}</b> · ${quarterEnd(p.i)} · ${plural(p.c, "deal")}`; tip.style.left = Math.min(Math.max(x(p.i) / W * r.width, tip.offsetWidth / 2), r.width - tip.offsetWidth / 2) + "px";
    };
    svg.onpointerleave = () => { tip.hidden = true; $("cross").setAttribute("hidden", ""); };
  }

  document.getElementById("prices").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const d = b.dataset;
    if (d.level) { level = d.level; open = ""; } else if (d.kindp) kind = d.kindp; else if (d.sort) sort = d.sort; else if (d.place) open = d.place; else if (b.classList.contains("x")) open = ""; else return;
    render().then(() => { if (d.place) $("trend").scrollIntoView({ block: "center" }); });
  };
  return { render };
})();
