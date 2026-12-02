// Council area boundary shapes for the price map: the ONS "Local Authority
// Districts (May 2026) Boundaries UK BUC" layer, saved as one JSON file by
// scripts/fetch-boundaries.mjs. BUC means ultra generalised (clipped to the
// coastline), small enough to draw in the browser.
//
// Licence (checked 2026-12-02 at https://www.ons.gov.uk/methodology/geography/licences):
// Open Government Licence v3.0, with the attribution below shown beside the map.

import { readFileSync, existsSync, statSync } from 'node:fs';

export const BOUNDARY_ATTRIBUTION = 'Source: Office for National Statistics licensed under the Open Government Licence v.3.0. Contains OS data © Crown copyright and database right 2026.';

// Council area codes by nation: S12 Scotland, E06 to E09 England, W06 Wales, N09
// Northern Ireland.
const NATION_PATTERNS = {
  scotland: /^S12/,
  england: /^E0[6-9]/,
  wales: /^W06/,
  northern_ireland: /^N09/,
};

let cache = { path: null, mtime: 0, data: null };

// Reads and checks the file, once per change on disk. Returns null when there is no file.
export function loadBoundaries(path) {
  if (!path || !existsSync(path)) return null;
  const mtime = statSync(path).mtimeMs;
  if (cache.path === path && cache.mtime === mtime) return cache.data;
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(data.features) || !data.features.length) throw new RangeError('The boundary file has no areas.');
  for (const f of data.features) {
    const ok = f && f.properties && typeof f.properties.code === 'string' && f.geometry && ['Polygon', 'MultiPolygon'].includes(f.geometry.type);
    if (!ok) throw new RangeError('The boundary file has an area without a code or shape.');
  }
  cache = { path, mtime, data };
  return data;
}

// The areas of one nation, as GeoJSON the choropleth can draw.
export function boundariesFor(data, nation) {
  const pattern = NATION_PATTERNS[nation];
  if (!pattern) throw new RangeError('Choose Scotland, England, Wales or Northern Ireland.');
  return { type: 'FeatureCollection', features: data.features.filter((f) => pattern.test(f.properties.code)) };
}
