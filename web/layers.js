/* Слои карты и её размер */
const Layers = (() => {
  let control = null, wide = null, land = null, sites = null;
  const small = () => { const on = $("mapbox").classList.toggle("wide"); if (matchMedia("(pointer: coarse)").matches) map.dragging[on ? "enable" : "disable"](); map.scrollWheelZoom[on ? "enable" : "disable"](); map.invalidateSize(); label(); if (on) $("mapbox").scrollIntoView({ block: "center" }); };
  const label = () => wide.textContent = $("mapbox")?.classList.contains("wide") ? t("Свернуть карту", "Samazināt karti", "Smaller map") : t("Большая карта", "Lielāka karte", "Larger map");
  function labels() {
    const items = [[land, ["Участки и здания", "Zemes vienības un ēkas", "Parcels and buildings"]], [Near.dots(), ["Сделки рядом", "Darījumi tuvumā", "Nearby deals"]], [sites, ["Идущие стройки", "Notiekoša būvniecība", "Ongoing construction"]], ...Risks.layers()];
    if (control) control.remove();
    control = L.control.layers(null, Object.fromEntries(items.map(([l, name]) => [t(...name), l])), { collapsed: true }).addTo(map);
    const open = control.getContainer().querySelector(".leaflet-control-layers-toggle"); open.textContent = open.title = t("Слои", "Slāņi", "Layers");
    label(); Risks.legend();
  }
  function setup() {
    land = House.setup().addTo(map); sites = L.layerGroup(); Near.dots().addTo(map); Risks.setup();
    const box = L.control({ position: "bottomleft" }); box.onAdd = () => { wide = L.DomUtil.create("button", "wide-btn"); L.DomEvent.disableClickPropagation(wide); wide.onclick = small; return wide; }; box.addTo(map);
    map.on("layeradd", e => { if (e.layer == sites) fill(); });
    labels();
  }
  async function fill() { sites.clearLayers(); (await House.construction()).eachLayer(x => sites.addLayer(x)); }
  function moved() { if (map.hasLayer(sites)) fill(); label(); map.dragging[matchMedia("(pointer: coarse)").matches ? "disable" : "enable"](); map.scrollWheelZoom.disable(); }
  return { setup, labels, moved };
})();
