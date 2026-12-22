// data/osm-raw.json (формат Overpass «out geom») -> src/data/map.json (метры, компактно)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { AREA } from './area.mjs';

const raw = JSON.parse(await readFile('data/osm-raw.json', 'utf8'));
const lat0 = (AREA.south + AREA.north) / 2, lon0 = (AREA.west + AREA.east) / 2;
const KZ = 111320, KX = 111320 * Math.cos((lat0 * Math.PI) / 180);
const r1 = (v) => Math.round(v * 10) / 10;
const X = (lon) => (lon - lon0) * KX, Z = (lat) => (lat0 - lat) * KZ; // x — восток, z — юг
const maxX = r1(X(AREA.east)), maxZ = r1(Z(AREA.south));
const MARGIN = 60;

const flat = (geom) => {
  const out = [];
  for (const g of geom) {
    if (!g) continue;
    const x = r1(X(g.lon)), z = r1(Z(g.lat)), n = out.length;
    if (n && out[n - 2] === x && out[n - 1] === z) continue;
    out.push(x, z);
  }
  return out;
};
const openRing = (p) => {
  const n = p.length;
  return n > 4 && p[0] === p[n - 2] && p[1] === p[n - 1] ? p.slice(0, -2) : p;
};
const area = (p) => {
  let s = 0;
  for (let i = 0, n = p.length; i < n; i += 2) s += p[i] * p[(i + 3) % n] - p[(i + 2) % n] * p[i + 1];
  return s / 2;
};
const reverse = (p) => { const q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
const centroid = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [(x * 2) / p.length, (z * 2) / p.length];
};
const inside = (x, z, m = 0) => Math.abs(x) <= maxX + m && Math.abs(z) <= maxZ + m;

// отрезать части линий за пределами участка
const clipLine = (p) => {
  const parts = []; let cur = [];
  for (let i = 0; i < p.length; i += 2) {
    const near = [i - 2, i, i + 2].some((j) => j >= 0 && j < p.length && inside(p[j], p[j + 1], MARGIN));
    if (near) cur.push(p[i], p[i + 1]); else { if (cur.length > 2) parts.push(cur); cur = []; }
  }
  if (cur.length > 2) parts.push(cur);
  return parts;
};
// Сазерленд — Ходжман по прямоугольнику участка
const clipPoly = (p) => {
  const lim = [[0, 1, maxX + MARGIN], [0, -1, maxX + MARGIN], [1, 1, maxZ + MARGIN], [1, -1, maxZ + MARGIN]];
  for (const [ax, sg, L] of lim) {
    const out = [], n = p.length;
    for (let i = 0; i < n; i += 2) {
      const a = [p[i], p[i + 1]], b = [p[(i + 2) % n], p[(i + 3) % n]];
      const da = L - sg * a[ax], db = L - sg * b[ax];
      if (da >= 0) out.push(a[0], a[1]);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push(r1(a[0] + (b[0] - a[0]) * t), r1(a[1] + (b[1] - a[1]) * t)); }
    }
    p = out;
    if (p.length < 6) return null;
  }
  return p;
};
// кольца: у way — сама линия, у relation — склеенные внешние части
const rings = (el, role = 'outer') => {
  if (el.type === 'way') return role === 'outer' && el.geometry ? [openRing(flat(el.geometry))] : [];
  const segs = (el.members ?? []).filter((m) => m.type === 'way' && m.geometry && (m.role || 'outer') === role).map((m) => flat(m.geometry));
  const out = [];
  while (segs.length) {
    let cur = segs.pop(), grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i], ex = cur[cur.length - 2], ez = cur[cur.length - 1];
        if (s[0] === ex && s[1] === ez) cur = cur.concat(s.slice(2));
        else if (s[s.length - 2] === ex && s[s.length - 1] === ez) {
          const rev = []; for (let k = s.length - 4; k >= 0; k -= 2) rev.push(s[k], s[k + 1]);
          cur = cur.concat(rev);
        } else continue;
        segs.splice(i, 1); grew = true; break;
      }
    }
    out.push(openRing(cur));
  }
  return out;
};

const WIDTH = { motorway: 16, trunk: 15, primary: 14, secondary: 12, tertiary: 10, unclassified: 8, residential: 8, living_street: 6, service: 4.5, track: 3,
  trunk_link: 7, primary_link: 7, secondary_link: 7, tertiary_link: 6 };
const FOOT = { footway: 2.2, path: 1.6, pedestrian: 5, cycleway: 2.4 };
const LOW = { garage: 1, garages: 1, shed: 1, kiosk: 1, roof: 1, service: 1, transformer_tower: 2, kindergarten: 2, school: 4, retail: 2, commercial: 3, industrial: 2, warehouse: 2, supermarket: 2, hospital: 5, church: 3, chapel: 2, house: 2 };

const map = { meta: { source: raw.source, date: raw.date, lat0, lon0 }, size: [maxX, maxZ],
  buildings: [], roads: [], paths: [], areas: [], water: [], streams: [], fences: [], trees: [], benches: [], gates: [], signs: [] };
let noLevels = 0;

// вид точки -> [подпись без названия, цветовая группа, слово перед названием]
const SHOP = {
  supermarket: ['Супермаркет', 'food'], convenience: ['Продукты', 'food'], butcher: ['Мясо', 'food'], bakery: ['Пекарня', 'cafe'], dairy: ['Молоко', 'food'],
  greengrocer: ['Овощи и фрукты', 'food'], seafood: ['Рыба', 'food'], spices: ['Специи', 'food'], alcohol: ['Напитки', 'drink'], 'e-cigarette': ['Вейп', 'drink'],
  kiosk: ['Киоск', 'misc'], newsagent: ['Печать', 'misc'], florist: ['Цветы', 'beauty'], hairdresser: ['Парикмахерская', 'beauty'], beauty: ['Салон красоты', 'beauty'],
  cosmetics: ['Косметика', 'beauty'], chemist: ['Бытовая химия', 'beauty'], perfumery: ['Парфюмерия', 'beauty'], clothes: ['Одежда', 'wear'], shoes: ['Обувь', 'wear'], tailor: ['Ателье', 'wear'],
  fabric: ['Ткани', 'wear'], second_hand: ['Секонд-хенд', 'wear'], jewelry: ['Ювелирный', 'wear'], sports: ['Спорттовары', 'wear'], optician: ['Оптика', 'med'],
  electronics: ['Электроника', 'tech'], mobile_phone: ['Связь', 'tech'], photo: ['Фото', 'tech'], hardware: ['Хозтовары', 'home'], houseware: ['Посуда', 'home'], furniture: ['Мебель', 'home'],
  bed: ['Текстиль', 'home'], bathroom_furnishing: ['Сантехника', 'home'], garden_centre: ['Сад и огород', 'home'], variety_store: ['Товары для дома', 'home'], stationery: ['Канцтовары', 'misc'],
  books: ['Книги', 'misc'], toys: ['Игрушки', 'misc'], pet: ['Зоотовары', 'misc'], bicycle: ['Велосипеды', 'misc'], car_parts: ['Автозапчасти', 'tech'], car_repair: ['Автосервис', 'tech'],
  outpost: ['Пункт выдачи', 'post'], pawnbroker: ['Ломбард', 'misc'], bookmaker: ['Букмекер', 'misc'], locksmith: ['Ключи', 'home'], shoe_repair: ['Ремонт обуви', 'home'],
  dry_cleaning: ['Химчистка', 'home'], travel_agency: ['Турагентство', 'misc'], mall: ['Торговый центр', 'mall', 'ТЦ'], erotic: null,
};
const AMENITY = {
  cafe: ['Кафе', 'cafe', 'Кафе'], restaurant: ['Ресторан', 'cafe', 'Ресторан'], fast_food: ['Быстрое питание', 'cafe'], bar: ['Бар', 'cafe', 'Бар'], pub: ['Паб', 'cafe', 'Паб'], food_court: ['Фудкорт', 'cafe'],
  ice_cream: ['Мороженое', 'cafe'], pharmacy: ['Аптека', 'med', 'Аптека'], bank: ['Банк', 'post', 'Банк'], post_office: ['Почта', 'post'], library: ['Библиотека', 'misc'], clinic: ['Клиника', 'med'],
  dentist: ['Стоматология', 'med'], veterinary: ['Ветклиника', 'med'], fuel: ['АЗС', 'tech', 'АЗС'], marketplace: ['Рынок', 'food'],
};
const signOf = (t) => {
  if ('shop' in t && SHOP[t.shop] === null) return null;
  const d = AMENITY[t.amenity] ?? (t.shop && (SHOP[t.shop] ?? ['Магазин', 'misc'])) ?? (t.healthcare && ['Медцентр', 'med'])
    ?? (t.craft && ['Мастерская', 'home']) ?? (t.leisure === 'fitness_centre' && ['Фитнес', 'wear', 'Фитнес']);
  if (!d) return null;
  if (t.amenity === 'post_office') return { t: 'Почта России', c: d[1] };
  const name = (t.name ?? t.brand ?? '').trim();
  if (!name) return { t: d[0], c: d[1], g: 1 };
  const has = !d[2] || new RegExp(d[2].slice(0, 4), 'i').test(name);
  return { t: has ? name : d[1] === 'mall' ? `${d[2]} «${name}»` : `${d[2]} ${name}`, c: d[1] };
};

for (const el of raw.elements) {
  const sign = signOf(el.tags ?? {});
  if (sign) {
    const c = el.type === 'node' ? [X(el.lon), Z(el.lat)] : centroid(rings(el)[0] ?? [1e6, 1e6]);
    if (inside(c[0], c[1])) map.signs.push({ x: r1(c[0]), z: r1(c[1]), ...sign, ...(el.type !== 'node' && el.tags.building ? { own: 1 } : {}) });
  }
  const t = el.tags ?? {};
  if (el.type === 'node') {
    const x = r1(X(el.lon)), z = r1(Z(el.lat));
    if (!inside(x, z)) continue;
    if (t.natural === 'tree') map.trees.push(x, z);
    else if (t.amenity === 'bench') map.benches.push(x, z);
    else if (t.barrier) map.gates.push(x, z);
    continue;
  }
  if (t.building && t.building !== 'no') {
    if (t.location === 'underground' || t.layer < 0) continue;
    for (let p of rings(el)) {
      if (p.length < 6 || Math.abs(area(p)) < 12) continue;
      const [cx, cz] = centroid(p);
      if (!inside(cx, cz, MARGIN)) continue;
      if (area(p) < 0) p = reverse(p); // стены рассчитаны на один обход, у дворов-колодцев — обратный
      const b = { p };
      const lv = parseFloat(t['building:levels']);
      if (lv > 0) b.l = lv;
      else { // нет этажности: 9 этажей по заданию; гаражам, будкам и прочей мелочи — по типу и площади
        noLevels++;
        const a = Math.abs(area(p));
        b.l = LOW[t.building] ?? (a < 150 ? 1 : 9);
      }
      if (t['addr:street']) b.s = t['addr:street'];
      if (t['addr:housenumber']) b.n = t['addr:housenumber'];
      const holes = rings(el, 'inner').filter((h) => h.length >= 6 && Math.abs(area(h)) > 30).map((h) => (area(h) > 0 ? reverse(h) : h));
      if (holes.length && el.members.filter((m) => (m.role || 'outer') === 'outer').length === 1) b.i = holes;
      map.buildings.push(b);
    }
    continue;
  }
  if (t.highway) {
    if (!el.geometry || t.tunnel === 'yes' || t.tunnel === 'building_passage' || t.layer < 0 || ['steps', 'construction', 'proposed', 'platform'].includes(t.highway)) continue;
    const line = flat(el.geometry);
    for (const p of clipLine(line)) {
      if (WIDTH[t.highway]) {
        const lanes = parseInt(t.lanes);
        const r = { p, w: lanes && t.highway !== 'service' ? Math.max(WIDTH[t.highway] * 0.7, lanes * 3.4) : WIDTH[t.highway] };
        if (t.name) r.n = t.name;
        if (t.highway === 'service' || t.highway === 'track') r.s = 1;
        map.roads.push(r);
      } else if (FOOT[t.highway]) map.paths.push(t.footway === 'crossing' ? { p, w: 3.5, x: 1 } : { p, w: FOOT[t.highway] });
    }
    continue;
  }
  if (t.barrier && ['fence', 'wall', 'hedge', 'retaining_wall'].includes(t.barrier)) {
    if (el.geometry) for (const p of clipLine(flat(el.geometry))) map.fences.push(p);
    if (!t.landuse && !t.leisure) continue;
  }
  if (t.waterway && t.natural !== 'water') {
    if (el.geometry && t.tunnel !== 'yes' && t.tunnel !== 'culvert') for (const p of clipLine(flat(el.geometry))) map.streams.push(p);
    continue;
  }
  const kind =
    t.natural === 'water' ? 'water'
    : t.natural === 'wood' || t.landuse === 'forest' ? 'wood'
    : t.leisure === 'pitch' || t.leisure === 'playground' || t.leisure === 'track' ? 'pitch'
    : t.leisure === 'park' || t.leisure === 'garden' ? 'park'
    : t.landuse === 'grass' || t.landuse === 'recreation_ground' || t.natural === 'scrub' || t.natural === 'grassland' ? 'grass'
    : t.amenity === 'parking' && t.parking !== 'underground' ? 'parking' : null;
  if (!kind) continue;
  for (const ring of rings(el)) {
    const p = ring.length >= 6 && clipPoly(ring);
    if (!p || Math.abs(area(p)) < 15) continue;
    if (kind === 'water') map.water.push(p); else map.areas.push({ k: kind, p });
  }
}
const order = { park: 0, wood: 1, grass: 2, pitch: 4, parking: 3 };
map.areas.sort((a, b) => order[a.k] - order[b.k] || Math.abs(area(b.p)) - Math.abs(area(a.p)));

await mkdir('src/data', { recursive: true });
const json = JSON.stringify(map);
await writeFile('src/data/map.json', json);
console.log('Вывесок:', map.signs.length);
const names = [...new Set(map.roads.map((r) => r.n).filter(Boolean))];
console.log(`Участок ${Math.round(maxX * 2)} x ${Math.round(maxZ * 2)} м, ${(json.length / 1024) | 0} КБ`);
console.log(`Домов ${map.buildings.length} (без этажности в данных: ${noLevels}), дорог ${map.roads.length}, дорожек ${map.paths.length}, зон ${map.areas.length}, воды ${map.water.length}+${map.streams.length}, заборов ${map.fences.length}, деревьев ${map.trees.length / 2}, скамеек ${map.benches.length / 2}`);
console.log('Домов с адресом по Хабаровской:', map.buildings.filter((b) => /Хабаровская/.test(b.s ?? '')).length);
console.log('Улицы:', names.join(', '));
