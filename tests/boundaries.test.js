// The price map: council area shapes joined to house price changes. The shapes and
// prices below are made up for the test, in the shape of the official files.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext } from '../src/core/context.js';
import { createApiServer } from '../src/server/api.js';
import * as auth from '../src/core/auth.js';
import { importHpi } from '../src/area/hpi-store.js';
import { loadBoundaries, boundariesFor, BOUNDARY_ATTRIBUTION } from '../src/area/boundaries.js';

const square = (x, y) => ({ type: 'Polygon', coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] });
const SHAPES = {
  edition: 'Test boundaries',
  attribution: BOUNDARY_ATTRIBUTION,
  features: [
    { type: 'Feature', properties: { code: 'S12000001', name: 'Test Council North' }, geometry: square(-4, 56) },
    { type: 'Feature', properties: { code: 'S12000002', name: 'Test Council South' }, geometry: square(-4, 55) },
    { type: 'Feature', properties: { code: 'S12000009', name: 'Test Council No Prices' }, geometry: square(-3, 55) },
    { type: 'Feature', properties: { code: 'E06000001', name: 'Test Borough' }, geometry: square(-1, 52) },
  ],
};

function prices() {
  const lines = ['Date,Region_Name,Area_Code,Average_Price'];
  for (const [y, k] of [[2025, 0], [2026, 1]]) {
    lines.push(`${y}-09-01,Test Council North,S12000001,${200000 + k * 10000}`);
    lines.push(`${y}-09-01,Test Council South,S12000002,${150000 - k * 6000}`);
    lines.push(`${y}-09-01,Test Borough,E06000001,${300000 + k * 3000}`);
  }
  return lines.join('\n');
}

let dir;
let file;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'pm-boundaries-'));
  file = join(dir, 'boundaries.json');
  writeFileSync(file, JSON.stringify(SHAPES));
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('no file means no shapes, and a broken file is refused', () => {
  assert.equal(loadBoundaries(join(dir, 'missing.json')), null);
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, JSON.stringify({ features: [{ properties: {}, geometry: null }] }));
  assert.throws(() => loadBoundaries(bad), /without a code or shape/);
});

test('shapes are picked by nation from their council area code', () => {
  const data = loadBoundaries(file);
  assert.deepEqual(boundariesFor(data, 'scotland').features.map((f) => f.properties.code), ['S12000001', 'S12000002', 'S12000009']);
  assert.deepEqual(boundariesFor(data, 'england').features.map((f) => f.properties.code), ['E06000001']);
  assert.throws(() => boundariesFor(data, 'mars'));
});

test('the map route joins shapes to price changes and names areas without prices', async () => {
  const ctx = createContext({ config: { scryptCost: 2 ** 10, boundariesPath: file } });
  auth.createStaff(ctx, { email: 'owner@example.com', password: 'correct horse battery', displayName: 'Example Owner', role: 'owner' });
  const server = createApiServer(ctx);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const { token } = await (await fetch(`${base}/api/auth/sign-in`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com', password: 'correct horse battery' }) })).json();
    const get = async (p) => (await fetch(base + p, { headers: { Authorization: `Bearer ${token}` } })).json();

    const before = await get('/api/area/map?group=scotland');
    assert.deepEqual(before, { loaded: false, shapes: true, prices: false });

    importHpi(ctx, { text: prices(), fileName: 'test.csv', sourceUrl: 'https://publicdata.landregistry.gov.uk/test.csv', published: '2026-11-18' });
    const map = await get('/api/area/map?group=scotland&years=1');
    assert.equal(map.loaded, true);
    assert.equal(map.geojson.features.length, 3);
    assert.equal(map.values.S12000001, 0.05);
    assert.equal(map.values.S12000002, -0.04);
    assert.deepEqual(map.missing, ['Test Council No Prices']);
    assert.equal(map.attribution.length, 2);
    assert.match(map.attribution[1], /Office for National Statistics/);
    const wrong = await fetch(`${base}/api/area/map?group=mars`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(wrong.status, 400);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
