/* Оценка квартиры по похожим сделкам рядом. Общая для страницы и проверки точности. */
const Estimate = (() => {
  const MIN = 8, MAX = 25, RADII = [300, 600, 1000, 2000, 4000];
  const rad = Math.PI / 180;
  function distance(lat1, lon1, lat2, lon2) {
    const x = (lon2 - lon1) * rad * Math.cos((lat1 + lat2) / 2 * rad), y = (lat2 - lat1) * rad;
    return Math.hypot(x, y) * 6371000;
  }
  const months = (a, b) => (Date.parse(a) - Date.parse(b)) / 2629800000;
  function quantile(sorted, weights, q) {
    const total = weights.reduce((s, w) => s + w, 0);
    let acc = 0;
    for (let i = 0; i < sorted.length; i++) if ((acc += weights[i]) >= total * q) return sorted[i];
    return sorted.at(-1);
  }
  /* target: {lat, lon, addr, area, year, date}; deals: [{addr, lat, lon, date, area, year, price_m2}] */
  function flat(target, deals) {
    const pool = [];
    for (const d of deals) {
      const age = months(target.date, d.date), size = d.area / target.area;
      if (age < 0 || age > 24 || size < 0.6 || size > 1.6 || !d.price_m2) continue;
      const m = d.addr == target.addr ? 0 : distance(target.lat, target.lon, d.lat, d.lon);
      if (m > RADII.at(-1)) continue;
      const gap = target.year && d.year ? Math.abs(target.year - d.year) : 15;
      if (gap > 25) continue;
      // ближе, свежее, похожее по площади и году дома - больше вес
      pool.push({ d, m, w: Math.exp(-m / 500 - age / 18 - Math.abs(Math.log(size)) * 2 - gap / 12) * (d.addr == target.addr ? 2 : 1) });
    }
    let used = [], radius = 0;
    for (radius of RADII) if ((used = pool.filter(p => p.m <= radius)).length >= MIN) break;
    if (used.length < MIN) return null;
    used = used.sort((a, b) => b.w - a.w).slice(0, MAX).sort((a, b) => a.d.price_m2 - b.d.price_m2);
    const prices = used.map(p => p.d.price_m2), w = used.map(p => p.w), q = x => quantile(prices, w, x);
    return { m2: q(0.5), low: q(0.1), high: q(0.9), count: used.length, radius: Math.max(...used.map(p => p.m)), same: used.filter(p => p.m == 0).length };
  }
  return { flat, distance };
})();
if (typeof module != "undefined") module.exports = Estimate;
