/* Описание по Васту: направление фасадов из контура здания + вход и окна, которые указывает человек.
   Это традиционное учение, а не измеримое свойство жилья, и страница прямо об этом говорит. */
const Vastu = (() => {
  const D = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const NAME = { N: ["север", "ziemeļi", "north"], NE: ["северо-восток", "ziemeļaustrumi", "north-east"], E: ["восток", "austrumi", "east"], SE: ["юго-восток", "dienvidaustrumi", "south-east"], S: ["юг", "dienvidi", "south"], SW: ["юго-запад", "dienvidrietumi", "south-west"], W: ["запад", "rietumi", "west"], NW: ["северо-запад", "ziemeļrietumi", "north-west"] };
  const LORD = { N: ["Кубера, вода", "Kubera, ūdens", "Kubera, water"], NE: ["Ишана, вода и пространство", "Išana, ūdens un telpa", "Ishana, water and space"], E: ["Индра и Солнце, воздух", "Indra un Saule, gaiss", "Indra and the Sun, air"], SE: ["Агни, огонь", "Agni, uguns", "Agni, fire"], S: ["Яма, огонь", "Jama, uguns", "Yama, fire"], SW: ["Найрити, земля", "Nairiti, zeme", "Nairiti, earth"], W: ["Варуна, вода", "Varuna, ūdens", "Varuna, water"], NW: ["Ваю, воздух", "Vaju, gaiss", "Vayu, air"] };
  const DOOR = {
    N: [2, "Вход с севера считается денежным: он связан с достатком, работой и новыми возможностями.", "Ieeja no ziemeļiem tiek saistīta ar pārticību, darbu un jaunām iespējām.", "A north entrance is linked to prosperity, work and new opportunities."],
    NE: [2, "Самый благоприятный вход: ясность, спокойствие, учёба и здоровье. Угол советуют держать чистым и светлым.", "Vislabvēlīgākā ieeja: skaidrība, miers, mācības un veselība. Stūri iesaka turēt tīru un gaišu.", "The most favourable entrance: clarity, calm, learning and health. Keep this corner clean and bright."],
    E: [2, "Благоприятный вход: утреннее солнце связывают с бодростью, здоровьем и хорошими отношениями с людьми.", "Labvēlīga ieeja: rīta saule tiek saistīta ar možumu, veselību un labām attiecībām.", "A favourable entrance: morning sun is linked to vitality, health and good relationships."],
    SE: [-1, "Вход через зону огня: энергии много, но её связывают со спорами, спешкой и лишними тратами.", "Ieeja caur uguns zonu: enerģijas daudz, bet to saista ar strīdiem, steigu un liekiem tēriņiem.", "An entrance through the fire zone: plenty of energy, but linked to arguments, haste and extra spending."],
    S: [-1, "Вход с юга считают тяжёлым: он связан с усталостью и напряжением. Многие школы допускают его ближе к юго-востоку.", "Ieeju no dienvidiem uzskata par smagu: to saista ar nogurumu un spriedzi. Daudzas skolas to pieļauj tuvāk dienvidaustrumiem.", "A south entrance is seen as heavy, linked to tiredness and strain. Many schools accept it closer to the south-east."],
    SW: [-2, "Самый нежелательный вход: юго-запад отвечает за устойчивость, и дверь здесь её «выпускает». Связывают с нестабильностью и расходами.", "Visnevēlamākā ieeja: dienvidrietumi atbild par stabilitāti, un durvis šeit to «izlaiž». To saista ar nestabilitāti un izdevumiem.", "The least desirable entrance: the south-west holds stability and a door here lets it out. Linked to instability and expenses."],
    W: [1, "Приемлемый вход: его связывают с результатом труда и накоплением, но он требует больше усилий.", "Pieņemama ieeja: to saista ar darba augļiem un uzkrājumiem, bet tā prasa vairāk pūļu.", "An acceptable entrance: linked to results and savings, though it asks for more effort."],
    NW: [0, "Вход зоны воздуха: много движения, гостей и поездок. Хорош для общения, хуже для покоя.", "Gaisa zonas ieeja: daudz kustības, viesu un ceļojumu. Laba saziņai, sliktāka mieram.", "An air-zone entrance: lots of movement, guests and travel. Good for social life, less so for rest."] };
  const WINDOW = {
    N: [1, "ровный мягкий свет, поддержка работы и достатка", "vienmērīga maiga gaisma, atbalsts darbam un pārticībai", "even soft light, support for work and prosperity"], NE: [2, "самые ценные окна: чистая утренняя энергия, их не загораживают", "visvērtīgākie logi: tīra rīta enerģija, tos neaizsedz", "the most valued windows: clear morning energy, keep them unobstructed"],
    E: [2, "утреннее солнце, бодрость и здоровье", "rīta saule, možums un veselība", "morning sun, vitality and health"], SE: [0, "огонь: хорошо для кухни, для спальни слишком активно", "uguns: labi virtuvei, guļamistabai pārāk aktīvi", "fire: good for a kitchen, too active for a bedroom"],
    S: [-1, "сильная, утомляющая энергия, советуют плотные шторы", "spēcīga, nogurdinoša enerģija, iesaka biezus aizkarus", "strong, tiring energy, heavier curtains are advised"], SW: [-2, "уходит устойчивость, советуют шторы и тяжёлую мебель рядом", "zūd stabilitāte, iesaka aizkarus un smagas mēbeles blakus", "stability leaks out, curtains and heavy furniture nearby are advised"],
    W: [0, "вечернее солнце, время отдыха и завершения дел", "vakara saule, atpūtas un darbu pabeigšanas laiks", "evening sun, a time for rest and finishing things"], NW: [0, "движение воздуха, общение, перемены", "gaisa kustība, saziņa, pārmaiņas", "moving air, contacts, change"] };
  const FIX = { SE: ["Для юго-восточного входа советуют тёплый свет и спокойные цвета без ярко-красного.", "Dienvidaustrumu ieejai iesaka siltu gaismu un mierīgas krāsas bez koši sarkanā.", "For a south-east entrance: warm light and calm colours, no bright red."], S: ["Для южного входа советуют крепкую тяжёлую дверь и порог.", "Dienvidu ieejai iesaka stipras, smagas durvis un slieksni.", "For a south entrance: a solid heavy door and a threshold."], SW: ["Для юго-западного входа советуют тяжёлую дверь, порог, тёплый свет и массивную мебель в этой части.", "Dienvidrietumu ieejai iesaka smagas durvis, slieksni, siltu gaismu un masīvas mēbeles šajā daļā.", "For a south-west entrance: a heavy door, a threshold, warm light and massive furniture in that part."] };
  const name = d => t(...NAME[d]), names = list => list.map(name).join(", ");
  const toward = az => D[Math.round(((az % 360) + 360) % 360 / 45) % 8];

  /* Главные фасады: нормали к самым длинным сторонам контура */
  function facades(flat) {
    const pts = []; let y = 0, x = 0; for (let i = 0; i < flat.length; i += 2) { y += flat[i]; x += flat[i + 1]; pts.push([x / 1e6 * Math.cos(y / 1e6 * Math.PI / 180), y / 1e6]); }
    const edges = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dy = q[1] - p[1]; return { len: Math.hypot(dx, dy) * 111000, az: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 180 }; });
    const main = edges.reduce((a, b) => b.len > a.len ? b : a), gap = (a, b) => Math.min(Math.abs(a - b), 180 - Math.abs(a - b)), sum = az => edges.filter(e => gap(e.az, az) < 20).reduce((s, e) => s + e.len, 0);
    const along = sum(main.az), cross = sum((main.az + 90) % 180), axis = along >= cross ? main.az : (main.az + 90) % 180, long = Math.max(along, cross) > 1.2 * Math.min(along, cross);
    const sides = [toward(axis + 90), toward(axis + 270)], ends = [toward(axis), toward(axis + 180)];
    return { long, axis: ends, main: long ? sides : [...sides, ...ends] };
  }

  let state = { door: "", win: [] }, key = "", face = null;
  const verdict = s => s >= 1 ? ["Энергия в целом благоприятная", "Enerģija kopumā labvēlīga", "Overall favourable energy"] : s > -0.6 ? ["Энергия смешанная", "Enerģija jaukta", "Mixed energy"] : ["Энергия тяжёлая, по Васту нужна коррекция", "Enerģija smaga, pēc Vastu nepieciešama korekcija", "Heavy energy, Vastu advises corrections"];
  function text() {
    const win = state.win.length ? state.win : face ? face.main : [], guess = !state.win.length;
    if (!win.length && !state.door) return "";
    const w = win.reduce((s, d) => s + WINDOW[d][0], 0) / (win.length || 1), score = state.door ? (win.length ? DOOR[state.door][0] * .6 + w * .4 : DOOR[state.door][0]) : w;
    let h = `<p class="big" style="font-size:22px">${t(...verdict(score))}</p>`;
    if (guess || !state.door) h += `<p class="muted">${t("Предварительно, по фасадам дома. Укажите вход и окна, чтобы получить описание именно вашего жилья.", "Provizoriski, pēc ēkas fasādēm. Norādiet ieeju un logus, lai iegūtu tieši jūsu mājokļa aprakstu.", "Preliminary, based on the building's facades. Set the entrance and windows to describe your own home.")}</p>`;
    if (state.door) h += `<h3>${t("Вход", "Ieeja", "Entrance")}: ${name(state.door)}</h3><p>${t(...DOOR[state.door].slice(1))} <span class="muted">(${t(...LORD[state.door])})</span></p>`;
    if (win.length) h += `<h3>${guess ? t("Вероятные окна", "Iespējamie logi", "Likely windows") : t("Окна", "Logi", "Windows")}</h3><dl>${win.map(d => `<dt>${name(d)}<br><span class="muted">${t(...LORD[d])}</span></dt><dd>${t(...WINDOW[d].slice(1))}</dd>`).join("")}</dl>`;
    const tips = []; if (FIX[state.door]) tips.push(t(...FIX[state.door]));
    if (!guess && !win.some(d => ["N", "NE", "E"].includes(d))) tips.push(t("Нет окон на север и восток. Советуют светлые стены, зеркало на северной или восточной стене и живые растения.", "Nav logu uz ziemeļiem un austrumiem. Iesaka gaišas sienas, spoguli pie ziemeļu vai austrumu sienas un dzīvus augus.", "No windows to the north or east. Advice: light walls, a mirror on the north or east wall, and live plants."));
    if (!guess && win.some(d => ["S", "SW"].includes(d))) tips.push(t("Окна на юг и юго-запад советуют прикрывать плотными шторами днём.", "Dienvidu un dienvidrietumu logus dienā iesaka aizsegt ar bieziem aizkariem.", "Cover south and south-west windows with heavier curtains during the day."));
    if (tips.length) h += `<h3>${t("Что советуют", "Ko iesaka", "What is advised")}</h3><ul>${tips.map(x => `<li>${x}</li>`).join("")}</ul>`;
    const sun = win.some(d => ["S", "SW", "SE"].includes(d)) ? t("южные окна в Латвии дают больше всего солнца и тепла зимой, что Васту, созданное для жаркой Индии, считает минусом", "dienvidu logi Latvijā ziemā dod visvairāk saules un siltuma, ko karstajai Indijai radītais Vastu uzskata par mīnusu", "in Latvia south windows give the most sun and warmth in winter, which Vastu, created for hot India, counts as a drawback")
      : win.every(d => ["N", "NE", "NW"].includes(d)) ? t("прямого солнца почти не будет, особенно зимой", "tiešas saules gandrīz nebūs, īpaši ziemā", "there will be almost no direct sun, especially in winter") : t("солнце будет утром или вечером, летом без сильного перегрева днём", "saule būs no rīta vai vakarā, vasarā bez stipras pārkaršanas dienā", "you will get sun in the morning or evening, without strong midday overheating in summer");
    return h + (win.length ? `<p class="note">${t("А на практике", "Bet praksē", "In practice")}: ${sun}.</p>` : "");
  }
  const picker = (attr, on) => D.map(d => `<button class="chip" type="button" data-${attr}="${d}" aria-pressed="${on(d)}">${name(d)}</button>`).join("");
  async function render(el) {
    const my = res, a = res.address; key = `vastu:${a.cad || res.addr}:${a.flat || ""}`; face = null;
    try { const s = JSON.parse(store.get(key)); state = s?.win ? s : { door: "", win: [] }; } catch { state = { door: "", win: [] }; }
    el.innerHTML = `<p class="muted card">${t("Загружаю контур здания…", "Ielādē ēkas kontūru…", "Loading building outline…")}</p>`;
    try {
      const codes = a.houses?.length ? a.houses : [], g = a.cad || codes[0];
      if (g) {
        const rows = (await Data.shapes(g.slice(0, 7)))[1].filter(r => codes.length ? codes.includes(r[0]) : r[0].startsWith(a.cad));
        const size = r => { let y1 = 0, x1 = 0, s = 0; const p = []; for (let i = 0; i < r[1].length; i += 2) p.push([y1 += r[1][i], x1 += r[1][i + 1]]); p.forEach((q, i) => { const n2 = p[(i + 1) % p.length]; s += (q[1] - p[0][1]) * (n2[0] - p[0][0]) - (n2[1] - p[0][1]) * (q[0] - p[0][0]); }); return Math.abs(s); };
        if (rows.length) face = facades(rows.reduce((x, y) => size(y) > size(x) ? y : x)[1]);
      }
    } catch { /* без контура остаётся ручной выбор */ }
    if (res != my || tab != "vastu" || $("panel") != el) return;
    draw(el);
  }
  function draw(el) {
    el.innerHTML = `<div class="card"><h2>${t("Описание по Васту", "Apraksts pēc Vastu", "Vastu description")}</h2>
      <p>${face ? (face.long ? t(`Здание вытянуто по линии ${names(face.axis)}. Длинные фасады смотрят на ${names(face.main)}.`, `Ēka ir izstiepta virzienā ${names(face.axis)}. Garās fasādes vērstas uz: ${names(face.main)}.`, `The building runs along the ${names(face.axis)} line. Its long facades face ${names(face.main)}.`) : t(`Здание почти квадратное, фасады смотрят на ${names(face.main)}.`, `Ēka ir gandrīz kvadrātveida, fasādes vērstas uz: ${names(face.main)}.`, `The building is almost square, its facades face ${names(face.main)}.`)) : t("Контура этого здания в кадастре нет, укажите стороны света вручную.", "Šīs ēkas kontūras kadastrā nav, norādiet debespuses pašrocīgi.", "This building has no outline in the cadastre, set the directions yourself.")}</p>
      <div class="roses"><div><h3>${t("Куда смотрит входная дверь", "Uz kuru pusi vērstas ieejas durvis", "Which way the entrance door faces")}</h3><p class="muted">${t("Встаньте внутри лицом к двери: это направление и есть сторона входа.", "Nostājieties iekšpusē ar seju pret durvīm: šis virziens ir ieejas puse.", "Stand inside facing the door: that direction is the entrance side.")}</p><div class="rose">${picker("door", d => d == state.door)}</div></div>
      <div><h3>${t("Куда выходят окна", "Uz kuru pusi ir logi", "Which way the windows face")}</h3><p class="muted">${t("Можно выбрать несколько сторон.", "Var izvēlēties vairākas puses.", "You can choose several directions.")}</p><div class="rose">${picker("win", d => state.win.includes(d))}</div></div></div><div aria-live="polite" id="vtext">${text()}</div>
      <p class="muted" style="margin-top:16px">${t("Васту - древнее индийское учение об устройстве дома. Научных подтверждений его влияния нет, а школы Васту расходятся в деталях. Не принимайте по нему решение о покупке. Выбор хранится только на этом устройстве.", "Vastu ir sena indiešu mācība par mājokļa iekārtojumu. Tās ietekmei nav zinātnisku pierādījumu, un Vastu skolas atšķiras detaļās. Nepieņemiet lēmumu par pirkumu pēc tās. Izvēle glabājas tikai šajā ierīcē.", "Vastu is an ancient Indian teaching on how homes are arranged. There is no scientific evidence for its effects, and Vastu schools differ in details. Don't base a purchase on it. Your choice is stored only on this device.")}</p></div>`;
    el.querySelectorAll("[data-door], [data-win]").forEach(b => b.onclick = () => {
      const { door, win } = b.dataset;
      if (door) state.door = state.door == door ? "" : door; else state.win = D.filter(d => (d == win) != state.win.includes(d));
      store.set(key, JSON.stringify(state)); draw(el); el.querySelector(door ? `[data-door=${door}]` : `[data-win=${win}]`).focus();
    });
  }
  return { render, facades };
})();
if (typeof module != "undefined") module.exports = Vastu;
