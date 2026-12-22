// Разовая загрузка карты: Overpass API -> data/osm-raw.json. Запуск: npm run map
import { writeFile, mkdir } from 'node:fs/promises';
import { AREA } from './area.mjs';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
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
  node[natural=tree]; node[amenity=bench]; node[barrier=gate]; node[barrier=lift_gate];
);
out tags geom;`;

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
    if (!raw.elements?.length) throw new Error('пустой ответ ' + (raw.remark ?? ''));
    break;
  } catch (e) {
    console.warn('  не вышло:', e.message);
    raw = undefined;
  }
}
if (!raw) { console.error('Ни один сервер Overpass не ответил. Старая карта не изменена.'); process.exit(1); }

await mkdir('data', { recursive: true });
await writeFile('data/osm-raw.json', JSON.stringify({ source: 'OpenStreetMap, Overpass API', date: raw.osm3s?.timestamp_osm_base ?? '', elements: raw.elements }));
console.log('Объектов:', raw.elements.length);
await import('./build-map.mjs');
