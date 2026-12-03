// Reads the crime-by-council file built by scripts/build-crime.mjs and joins it
// to the council shapes for one nation, for the crime map.

import { readFileSync, existsSync, statSync } from 'node:fs';
import { boundariesFor } from './boundaries.js';

let cache = { path: null, mtime: 0, data: null };

export function loadCrime(path) {
  if (!path || !existsSync(path)) return null;
  const mtime = statSync(path).mtimeMs;
  if (cache.path === path && cache.mtime === mtime) return cache.data;
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (!data || typeof data.areas !== 'object' || !data.sources) throw new RangeError('The crime file is not in the expected shape.');
  cache = { path, mtime, data };
  return data;
}

const SOURCE_OF = { scotland: 'scotland', england: 'england_wales', wales: 'england_wales', northern_ireland: 'northern_ireland' };

// One nation's crime map: shapes, rate per 1,000 by council, notes, and the source.
export function crimeMap(crime, shapes, nation) {
  const source = crime.sources[SOURCE_OF[nation]];
  if (!source) throw new RangeError('Choose Scotland, England, Wales or Northern Ireland.');
  const geojson = boundariesFor(shapes, nation);
  if (source.missing) return { nation, available: false, reason: source.missing };
  const values = {};
  const notes = [];
  for (const f of geojson.features) {
    const a = crime.areas[f.properties.code];
    if (!a) continue;
    values[f.properties.code] = a.rate;
    if (a.note) notes.push(`${f.properties.name}: ${a.note}`);
  }
  return {
    nation,
    available: true,
    geojson,
    values,
    notes,
    missing: geojson.features.filter((f) => !(f.properties.code in values)).map((f) => f.properties.name),
    basis: crime.basis,
    source,
  };
}
