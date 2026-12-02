// Downloads the ONS council area boundaries (Local Authority Districts, May 2026,
// UK, ultra generalised) and saves them as one JSON file for the price map, in
// data/boundaries (the local server) and desktop/data/boundaries (the Windows app
// build). Owner's yes first: it fetches from the ONS map service only.
//
//   node scripts/fetch-boundaries.mjs
//
// Licence: Open Government Licence v3.0, see src/area/boundaries.js.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOUNDARY_ATTRIBUTION } from '../src/area/boundaries.js';

const LAYER = 'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/Local_Authority_Districts_May_2026_Boundaries_UK_BUC/FeatureServer/0';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const q = new URLSearchParams({
  where: '1=1',
  outFields: 'LAD26CD,LAD26NM',
  outSR: '4326',
  geometryPrecision: '4',
  resultRecordCount: '2000',
  f: 'geojson',
});
const res = await fetch(`${LAYER}/query?${q}`);
if (!res.ok) throw new Error(`The boundary service answered ${res.status}.`);
const raw = await res.json();
if (!Array.isArray(raw.features) || raw.features.length < 300) throw new Error(`Only ${raw.features?.length ?? 0} areas came back. Expected about 361.`);

const features = raw.features
  .filter((f) => f.geometry && ['Polygon', 'MultiPolygon'].includes(f.geometry.type))
  .map((f) => ({ type: 'Feature', properties: { code: f.properties.LAD26CD, name: f.properties.LAD26NM }, geometry: f.geometry }));

const out = {
  edition: 'Local Authority Districts (May 2026) Boundaries UK BUC',
  source: LAYER,
  licence: 'Open Government Licence v3.0',
  attribution: BOUNDARY_ATTRIBUTION,
  fetched: new Date().toISOString().slice(0, 10),
  features,
};
const text = JSON.stringify(out);
for (const dir of [join(root, 'data', 'boundaries'), join(root, 'desktop', 'data', 'boundaries')]) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'boundaries.json'), text);
}
console.log(`${features.length} council areas saved (${(text.length / 1048576).toFixed(2)} MB).`);
