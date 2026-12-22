// Разовая загрузка карты: Overpass API -> data/osm-raw.json. Запуск: npm run map
import { writeFile, mkdir } from 'node:fs/promises';
import { AREA } from './area.mjs';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const bbox = [AREA.south, AREA.west, AREA.north, AREA.east].join(',');
const query = `[out:json][timeout:120][bbox:${bbox}];
(
  way[building]; relation[building];
  way[highway];
  way[landuse]; relation[landuse];
  way[leisure]; relation[leisure];
  way[natural]; relation[natural];
  way[waterway];
  way[barrier];
  way[amenity=parking];
  nwr[shop]; nwr[craft]; nwr[healthcare]; nwr[leisure=fitness_centre];
  nwr[amenity~"^(cafe|restaurant|fast_food|bar|pub|food_court|ice_cream|pharmacy|bank|post_office|library|clinic|dentist|veterinary|fuel|marketplace)$"];
  node[natural=tree]; node[amenity=bench]; node[barrier=gate]; node[barrier=lift_gate];
);
out body geom;`;

let raw;
for (const url of ENDPOINTS) {
  try {
    console.log('Запрос:', url);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'osm-map-script/1.0' },
      body: 'data=' + encodeURIComponent(query),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    raw = await res.json();
    if (raw.remark) throw new Error(raw.remark);
    if (!raw.elements?.length) throw new Error('пустой ответ ' + (raw.remark ?? ''));
    break;
  } catch (e) {
    console.warn('  не вышло:', e.message);
    raw = undefined;
  }
}
let source = 'OpenStreetMap, Overpass API';
if (!raw) {
  // Overpass бывает перегружен: берём тот же участок у основного сервера OpenStreetMap
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${[AREA.west, AREA.south, AREA.east, AREA.north].join(',')}`;
  console.log('Запрос:', url);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'osm-map-script/1.0' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    raw = withGeometry((await res.json()).elements);
    source = 'OpenStreetMap, основной API';
  } catch (e) {
    console.error('Данные получить не удалось:', e.message, '— старая карта не изменена.');
    process.exit(1);
  }
}

/** Приводит ответ основного API к виду Overpass «out geom»: координаты прямо в линиях. */
function withGeometry(list) {
  const nodes = new Map(), ways = new Map();
  for (const e of list) if (e.type === 'node') nodes.set(e.id, { lat: e.lat, lon: e.lon });
  const line = (w) => w.nodes.map((id) => nodes.get(id)).filter(Boolean);
  for (const e of list) if (e.type === 'way') ways.set(e.id, line(e));
  const elements = [];
  for (const e of list) {
    if (!e.tags || ['route', 'route_master', 'restriction', 'boundary'].includes(e.tags.type)) continue;
    if (e.type === 'node') elements.push({ type: 'node', id: e.id, lat: e.lat, lon: e.lon, tags: e.tags });
    if (e.type === 'way') elements.push({ type: 'way', id: e.id, geometry: ways.get(e.id), tags: e.tags });
    if (e.type === 'relation') elements.push({ type: 'relation', id: e.id, tags: e.tags, members: e.members.map((m) => ({ type: m.type, role: m.role, geometry: m.type === 'way' ? ways.get(m.ref) : undefined })) });
  }
  return { elements, osm3s: { timestamp_osm_base: new Date().toISOString().slice(0, 10) } };
}

await mkdir('data', { recursive: true });
await writeFile('data/osm-raw.json', JSON.stringify({ source, date: raw.osm3s?.timestamp_osm_base ?? '', elements: raw.elements }));
console.log('Объектов:', raw.elements.length);
await import('./build-map.mjs');
