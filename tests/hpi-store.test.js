// House price figures loaded into the database and read back for the charts.
// The CSV below is made up for the test, in the shape of the official download.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from '../src/core/context.js';
import { importHpi, hpiStatus, hpiAreas, hpiTrend, hpiChange, nationOfCode } from '../src/area/hpi-store.js';

function csv() {
  const lines = ['Date,Region_Name,Area_Code,Average_Price,Monthly_Change,Annual_Change,Average_Price_SA'];
  const areas = [['Test Council North', 'S12000001', 200000], ['Test Council South', 'S12000002', 150000], ['Test Region', 'E12000001', 300000]];
  for (let y = 2020; y <= 2026; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      if (y === 2026 && m > 9) break;
      const k = (y - 2020) * 12 + m;
      for (const [name, code, base] of areas) {
        const drift = code === 'S12000002' ? -150 : 400;
        lines.push(`${y}-${String(m).padStart(2, '0')}-01,${name},${code},${base + k * drift},0.1,1.2,`);
      }
    }
  }
  lines.push('not a date,Broken,S12000003,abc,,,');
  return lines.join('\n');
}

const SRC = 'https://publicdata.landregistry.gov.uk/market-trend-data/house-price-index-data/Average-prices-2026-09.csv';

test('nothing is shown until figures are loaded', () => {
  const ctx = createContext();
  assert.deepEqual(hpiStatus(ctx), { loaded: false });
  assert.throws(() => hpiAreas(ctx), (e) => e.code === 'not_loaded' && e.status === 404);
});

test('an import is stored with its file, source, publication date and licence', () => {
  const ctx = createContext();
  const r = importHpi(ctx, { text: csv(), fileName: 'Average-prices-2026-09.csv', sourceUrl: SRC, published: '2026-11-18' });
  assert.equal(r.skipped, 1);
  assert.equal(r.latestMonth, '2026-09');
  const s = hpiStatus(ctx);
  assert.equal(s.loaded, true);
  assert.equal(s.published, '2026-11-18');
  assert.match(s.licence, /Open Government Licence v3\.0/);
  assert.match(s.attribution, /HM Land Registry/);
  assert.match(s.basis, /Not a valuation/);
});

test('a second import replaces the first, and a bad file leaves the figures as they were', () => {
  const ctx = createContext();
  importHpi(ctx, { text: csv(), fileName: 'a.csv', sourceUrl: SRC });
  assert.throws(() => importHpi(ctx, { text: 'Date,Region_Name,Area_Code,Average_Price\nx,y,z,w', fileName: 'b.csv', sourceUrl: SRC }), /no usable rows/);
  assert.equal(hpiStatus(ctx).fileName, 'a.csv');
  importHpi(ctx, { text: csv(), fileName: 'c.csv', sourceUrl: SRC });
  const n = ctx.db.prepare('SELECT COUNT(*) AS n FROM hpi_rows').get().n;
  assert.equal(n, 3 * (6 * 12 + 9));
});

test('areas list Scotland first and search by name', () => {
  const ctx = createContext();
  importHpi(ctx, { text: csv(), fileName: 'a.csv', sourceUrl: SRC });
  const all = hpiAreas(ctx);
  assert.equal(all[0].nation, 'scotland');
  assert.equal(all.at(-1).nation, 'england');
  assert.deepEqual(hpiAreas(ctx, 'south').map((a) => a.code), ['S12000002']);
  assert.equal(nationOfCode('W06000001'), 'wales');
});

test('one area trend gives one and five year change with dates', () => {
  const ctx = createContext();
  importHpi(ctx, { text: csv(), fileName: 'a.csv', sourceUrl: SRC, published: '2026-11-18' });
  const t = hpiTrend(ctx, 'S12000001');
  assert.equal(t.latest.date, '2026-09');
  assert.equal(t.oneYear.from, '2025-09');
  assert.equal(t.fiveYear.from, '2021-09');
  assert.ok(t.oneYear.change > 0);
  assert.equal(t.published, '2026-11-18');
  assert.throws(() => hpiTrend(ctx, "S12'; DROP"), (e) => e.code === 'bad_area');
  assert.throws(() => hpiTrend(ctx, 'S12999999'), (e) => e.status === 404);
});

test('the heat map group holds only that nation, with rises and falls', () => {
  const ctx = createContext();
  importHpi(ctx, { text: csv(), fileName: 'a.csv', sourceUrl: SRC });
  const c = hpiChange(ctx, 'scotland', 1);
  assert.deepEqual(c.cells.map((x) => x.code), ['S12000001', 'S12000002']);
  assert.ok(c.cells[0].value > 0 && c.cells[1].value < 0);
  assert.equal(hpiChange(ctx, 'england', 5).cells.length, 1);
  assert.throws(() => hpiChange(ctx, 'mars'), (e) => e.code === 'bad_group');
  assert.throws(() => hpiChange(ctx, 'scotland', 3), (e) => e.code === 'bad_years');
});
