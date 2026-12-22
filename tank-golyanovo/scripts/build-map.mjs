// data/osm-raw.json (формат Overpass «out geom») -> src/data/map.json (метры, компактно)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { AREA } from './area.mjs';

const local = JSON.parse(await readFile('data/local.json', 'utf8')); // поправки, которых нет в OSM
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
  buildings: [], roads: [], paths: [], areas: [], water: [], streams: [], fences: [], trees: [], benches: [], gates: [], signs: [], cars: [], stops: [], bus: [] };
let noLevels = 0;
const doors = []; // подъезды из данных: x, z, номер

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
    if (t.entrance === 'staircase' || t.entrance === 'main') doors.push([x, z, t.ref ?? '']);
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
      if (['apartments', 'residential', 'yes', 'house'].includes(t.building)) b.home = 1;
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

// ---------- поправки, подъезды, автобусы ----------
const near2 = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return { d: Math.hypot(ax + dx * t - px, az + dz * t - pz), x: ax + dx * t, z: az + dz * t };
};
const nearLine = (p, x, z, closed) => {
  let best = { d: Infinity };
  for (let i = 0; i + (closed ? 0 : 3) < p.length; i += 2) {
    const j = (i + 2) % p.length, q = near2(x, z, p[i], p[i + 1], p[j], p[j + 1]);
    if (q.d < best.d) { const L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) || 1; best = { ...q, ux: (p[j] - p[i]) / L, uz: (p[j + 1] - p[i + 1]) / L }; }
  }
  return best;
};
/** Убирает точки, которые почти лежат на прямой между соседями: длинной вывеске нужна цельная стена. */
const straighten = (p, eps) => {
  for (let i = 0; i < p.length && p.length > 8; ) {
    const n = p.length, a = (i + n - 2) % n, c = (i + 2) % n;
    if (near2(p[i], p[i + 1], p[a], p[a + 1], p[c], p[c + 1]).d < eps) p = [...p.slice(0, i), ...p.slice(i + 2)]; else i += 2;
  }
  return p;
};
for (const f of local.signs) {
  const g = map.signs.find((q) => q.t === f.find && Math.hypot(q.x - f.near[0], q.z - f.near[1]) < 15);
  if (g) Object.assign(g, { t: f.t, c: f.c, brand: f.brand }); else console.warn('Поправка не нашла вывеску', f.find);
}
// магазинная пристройка в OSM слита с жилым корпусом в один контур: отделяем её и делаем низкой
for (const f of local.split) {
  const k = map.buildings.findIndex((b) => b.s === f.s && b.n === f.n), b = map.buildings[k];
  const at = ([x, z]) => { for (let i = 0; i < (b?.p.length ?? 0); i += 2) if (Math.hypot(b.p[i] - x, b.p[i + 1] - z) < 0.3) return i; return -1; };
  const [i, j] = f.cut.map(at).sort((u, v) => u - v);
  if (!b || i < 0) { console.warn('Поправка не нашла дом', f.s, f.n); continue; }
  const one = b.p.slice(i, j + 2), two = [...b.p.slice(j), ...b.p.slice(0, i + 2)];
  const long = (p) => { let m = 0; for (let a = 0; a < p.length; a += 2) for (let c = 0; c < a; c += 2) m = Math.max(m, Math.hypot(p[a] - p[c], p[a + 1] - p[c + 1])); return m; };
  const [tall, low] = long(one) > long(two) ? [one, two] : [two, one];
  map.buildings.splice(k, 1, { ...b, p: tall }, { p: straighten(low, 0.3), l: 1.5, s: b.s, n: b.n, shop: 1 });
}
// подъезды: где есть в OSM — оттуда, остальным домам расставляем со стороны двора, дальше от улиц
const streets = map.roads.filter((r) => r.n);
let given = 0, guessed = 0;
for (const b of map.buildings) {
  if (!b.home || b.l < 5 || b.i) { delete b.home; continue; }
  delete b.home;
  const e = [], n = b.p.length, want = local.entrances.find((q) => q.s === b.s && q.n === b.n);
  if (!want) for (const [x, z, ref] of doors) { const q = nearLine(b.p, x, z, true); if (q.d < 0.6) e.push([r1(q.x), r1(q.z), r1(q.uz), r1(-q.ux), parseInt(ref) || 0]); }
  if (e.length) given++;
  else {
    const sides = [];
    for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, dx = b.p[j] - b.p[i], dz = b.p[j + 1] - b.p[i + 1], L = Math.hypot(dx, dz); if (L > 7) sides.push({ x: b.p[i], z: b.p[i + 1], ux: dx / L, uz: dz / L, L }); }
    if (!sides.length) continue;
    const top = sides.reduce((a, c) => (c.L > a.L ? c : a));
    const pick = (nx, nz) => sides.filter((q) => q.uz * nx - q.ux * nz > 0.85);
    const far = (l) => l.reduce((a, q) => a + q.L * Math.min(90, ...streets.map((r) => nearLine(r.p, q.x + (q.ux * q.L) / 2 + q.uz * 4, q.z + (q.uz * q.L) / 2 - q.ux * 4).d)), 0) / (l.reduce((a, q) => a + q.L, 0) || 1);
    const front = pick(top.uz, -top.ux), back = pick(-top.uz, top.ux);
    const line = want ? pick(...want.side) : back.length && back.reduce((a, q) => a + q.L, 0) > top.L * 0.5 && far(back) > far(front) ? back : front;
    const total = line.reduce((a, q) => a + q.L, 0), count = want?.count ?? Math.max(1, Math.round(total / (b.l > 12 ? 30 : 22)));
    for (let k = 0; k < count; k++) {
      let t = ((k + 0.5) * total) / count, q = line[0];
      for (q of line) { if (t <= q.L) break; t -= q.L; }
      t = Math.max(2.5, Math.min(q.L - 2.5, t));
      e.push([r1(q.x + q.ux * t), r1(q.z + q.uz * t), Math.round(q.uz * 100) / 100, Math.round(-q.ux * 100) / 100, k + 1]);
    }
    guessed++;
  }
  b.e = e.flat();
}
// припаркованные машины: x, z, угол; под ними полоска стоянки
for (const c of local.cars) {
  const [ax, az] = c.from, [bx, bz] = c.to, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, step = c.across ? 2.75 : 5.9, a = Math.atan2(uz, ux) + (c.across ? Math.PI / 2 : 0);
  for (let t = step / 2, k = 0; t < L; t += step, k++) if ((k * 7 + Math.round(ax)) % 6) map.cars.push(r1(ax + ux * t), r1(az + uz * t), Math.round((a + (k % 3 ? 0 : Math.PI)) * 100) / 100);
  const w = c.across ? 2.5 : 1.3;
  map.areas.push({ k: 'parking', p: [ax - uz * w, az + ux * w, bx - uz * w, bz + ux * w, bx + uz * w, bz - ux * w, ax + uz * w, az - ux * w].map(r1) });
}
// кольцо электробуса: по сторонам улицы согласно одностороннему движению, правая полоса
{
  const g = new Map(), key = (x, z) => x + ',' + z, link = (a, b) => { const l = g.get(key(...a)) ?? []; l.push(b); g.set(key(...a), l); };
  for (const el of raw.elements) if (el.type === 'way' && el.tags?.highway && el.tags.name === local.bus.street) {
    const p = flat(el.geometry);
    for (let i = 0; i + 3 < p.length; i += 2) { const a = [p[i], p[i + 1]], b = [p[i + 2], p[i + 3]]; link(a, b); if (el.tags.oneway !== 'yes') link(b, a); }
  }
  const pts = [...new Set([...g].flatMap(([k, l]) => [k, ...l.map((q) => key(...q))]))].map((k) => k.split(',').map(Number));
  const route = (from, to) => { // кратчайший путь
    const D = new Map([[key(...from), 0]]), P = new Map(), open = new Set([key(...from)]);
    while (open.size) {
      const k = [...open].reduce((a, b) => (D.get(b) < D.get(a) ? b : a)); open.delete(k);
      const [x, z] = k.split(',').map(Number);
      for (const q of g.get(k) ?? []) { const d = D.get(k) + Math.hypot(q[0] - x, q[1] - z), n = key(...q); if (d < (D.get(n) ?? Infinity)) { D.set(n, d); P.set(n, k); open.add(n); } }
    }
    const out = []; for (let k = key(...to); k; k = P.get(k)) out.unshift(k.split(',').map(Number));
    return out.length > 1 ? out : null;
  };
  const north = pts.reduce((a, b) => (b[1] < a[1] ? b : a)), south = pts.filter((q) => q[1] > 480);
  let up = null, down = null;
  for (const q of south) { const a = route(q, north), b = route(north, q); if (a && (!up || a[0][1] > up[0][1])) up = a; if (b && (!down || b.at(-1)[1] > down.at(-1)[1])) down = b; }
  if (!up || !down) throw new Error('Не сложился маршрут автобуса');
  const right = (l, d) => l.map(([x, z], i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x - ((b[1] - a[1]) / L) * d, z + ((b[0] - a[0]) / L) * d]; });
  let loop = [...right(up, 2.2), ...right(down, 2.2)];
  for (let n = 0; n < 2; n++) loop = loop.flatMap((a, i) => { const b = loop[(i + 1) % loop.length]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }); // сглаживаем углы
  map.bus = loop.flat().map(r1);
  map.routes = local.bus.routes;
  for (const s of local.bus.stops) {
    const q = nearLine(map.bus, ...s.at, true), d = q.d || 1;
    if (q.d > 14) { console.warn('Остановка далеко от маршрута', s.name); continue; }
    const nx = (q.x - s.at[0]) / d, nz = (q.z - s.at[1]) / d, k = 5.6; // павильон на тротуаре, лицом к дороге
    map.stops.push({ x: r1(q.x - nx * Math.max(k, d)), z: r1(q.z - nz * Math.max(k, d)), nx: Math.round(nx * 100) / 100, nz: Math.round(nz * 100) / 100, t: s.name, r: s.routes });
  }
  console.log(`Кольцо автобуса ${map.bus.length / 2} точек, остановок ${map.stops.length}; подъезды: из OSM у ${given} домов, расставлены у ${guessed}; машин ${map.cars.length / 3}`);
}
map.areas.sort((a, b) => order[a.k] - order[b.k]);

await mkdir('src/data', { recursive: true });
const json = JSON.stringify(map);
await writeFile('src/data/map.json', json);
console.log('Вывесок:', map.signs.length);
const names = [...new Set(map.roads.map((r) => r.n).filter(Boolean))];
console.log(`Участок ${Math.round(maxX * 2)} x ${Math.round(maxZ * 2)} м, ${(json.length / 1024) | 0} КБ`);
console.log(`Домов ${map.buildings.length} (без этажности в данных: ${noLevels}), дорог ${map.roads.length}, дорожек ${map.paths.length}, зон ${map.areas.length}, воды ${map.water.length}+${map.streams.length}, заборов ${map.fences.length}, деревьев ${map.trees.length / 2}, скамеек ${map.benches.length / 2}`);
console.log('Домов с адресом по Хабаровской:', map.buildings.filter((b) => /Хабаровская/.test(b.s ?? '')).length);
console.log('Улицы:', names.join(', '));
