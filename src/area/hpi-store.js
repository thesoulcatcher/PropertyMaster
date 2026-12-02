// UK House Price Index figures kept in the database: loaded from the official
// download (scripts/import-hpi.mjs) and read back for the area charts.
//
// Every figure is an average SOLD price index for an area and a month, never a
// valuation of one property. Each import records the file, where it came from,
// the date the source published it and the licence, and every answer carries them.

import { tx } from '../core/db.js';
import { AppError, iso, newId } from '../core/context.js';
import { parseHpi, areaTrend, HPI_BASIS, HPI_SOURCE } from './hpi.js';

export const HPI_LICENCE = 'Open Government Licence v3.0';
export const HPI_ATTRIBUTION_REAL = 'Contains HM Land Registry data © Crown copyright and database right. This data is licensed under the Open Government Licence v3.0.';

// Area groups by the first letters of the official area code. Scotland first.
export const HPI_GROUPS = {
  scotland: { label: 'Scotland: council areas', prefixes: ['S12'] },
  england: { label: 'England: regions', prefixes: ['E12'] },
  wales: { label: 'Wales: local authorities', prefixes: ['W06'] },
  northern_ireland: { label: 'Northern Ireland: council areas', prefixes: ['N09'] },
};

export function nationOfCode(code) {
  return { S: 'scotland', E: 'england', W: 'wales', N: 'northern_ireland' }[String(code || '').charAt(0)] || 'uk';
}

// Replaces the stored figures with the contents of one download, in one go, so a
// failed import leaves the earlier figures untouched.
export function importHpi(ctx, { text, fileName, sourceUrl, published = null, importedBy = null }) {
  if (!fileName || !sourceUrl) {
    throw new AppError('bad_import', 'The file name and the address it came from are both required.');
  }
  const { rows, skipped } = parseHpi(text);
  if (!rows.length) {
    throw new AppError('bad_import', 'The file has no usable rows. Check it is the UK HPI average price download.');
  }
  const latest = rows.reduce((m, r) => (r.date > m ? r.date : m), rows[0].date);
  const record = {
    id: newId(),
    fileName,
    sourceUrl,
    published,
    licence: HPI_LICENCE,
    rows: rows.length,
    skipped,
    latestMonth: latest,
    at: iso(ctx),
  };
  tx(ctx.db, () => {
    ctx.db.exec('DELETE FROM hpi_rows');
    const ins = ctx.db.prepare('INSERT OR REPLACE INTO hpi_rows (code, region, month, average_price, idx) VALUES (?, ?, ?, ?, ?)');
    for (const r of rows) ins.run(r.code, r.region, r.date, r.averagePrice, r.index);
    ctx.db
      .prepare('INSERT INTO hpi_imports (id, file_name, source_url, published, licence, rows, skipped, latest_month, imported_by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(record.id, fileName, sourceUrl, published, HPI_LICENCE, rows.length, skipped, latest, importedBy, record.at);
  });
  return record;
}

// What is loaded: null when nothing has been imported yet.
export function hpiStatus(ctx) {
  const row = ctx.db.prepare('SELECT * FROM hpi_imports ORDER BY at DESC LIMIT 1').get();
  if (!row) return { loaded: false };
  return {
    loaded: true,
    fileName: row.file_name,
    sourceUrl: row.source_url,
    published: row.published,
    importedAt: row.at,
    latestMonth: row.latest_month,
    rows: row.rows,
    licence: row.licence,
    attribution: HPI_ATTRIBUTION_REAL,
    basis: HPI_BASIS,
    source: HPI_SOURCE,
  };
}

function needLoaded(ctx) {
  const status = hpiStatus(ctx);
  if (!status.loaded) throw new AppError('not_loaded', 'House price figures are not loaded yet.', 404);
  return status;
}

// Areas whose name matches the search, Scotland first, then by name.
export function hpiAreas(ctx, q = '') {
  needLoaded(ctx);
  const term = String(q).trim().slice(0, 60);
  const rows = ctx.db
    .prepare('SELECT code, region FROM hpi_rows WHERE region LIKE ? GROUP BY code ORDER BY region LIMIT 400')
    .all(`%${term.replace(/[%_]/g, '')}%`);
  const order = { scotland: 0, england: 1, wales: 2, northern_ireland: 3, uk: 4 };
  return rows
    .map((r) => ({ code: r.code, region: r.region, nation: nationOfCode(r.code) }))
    .sort((a, b) => order[a.nation] - order[b.nation] || a.region.localeCompare(b.region))
    .slice(0, 60);
}

function loadRows(ctx, where, params) {
  return ctx.db
    .prepare(`SELECT code, region, month AS date, average_price AS averagePrice, idx AS "index" FROM hpi_rows WHERE ${where}`)
    .all(...params);
}

// One area's series and its 1 and 5 year change, with the source and dates.
export function hpiTrend(ctx, code) {
  const status = needLoaded(ctx);
  if (!/^[A-Z][0-9]{8}$/.test(String(code))) throw new AppError('bad_area', 'That is not an area code from the house price index.');
  const t = areaTrend(loadRows(ctx, 'code = ?', [code]), code);
  if (!t) throw new AppError('not_found', 'No house price figures for that area.', 404);
  return { ...t, nation: nationOfCode(code), attribution: status.attribution, published: status.published, sourceUrl: status.sourceUrl };
}

// The change over one or five years for every area in a group, for the heat map.
export function hpiChange(ctx, group = 'scotland', years = 1) {
  const status = needLoaded(ctx);
  const g = HPI_GROUPS[group];
  if (!g) throw new AppError('bad_group', 'Choose Scotland, England, Wales or Northern Ireland.');
  if (years !== 1 && years !== 5) throw new AppError('bad_years', 'Choose one year or five years.');
  const where = g.prefixes.map(() => 'code LIKE ?').join(' OR ');
  const rows = loadRows(ctx, where, g.prefixes.map((p) => `${p}%`));
  const codes = [...new Set(rows.map((r) => r.code))];
  const cells = codes
    .map((code) => {
      const t = areaTrend(rows, code);
      const c = years === 5 ? t.fiveYear : t.oneYear;
      return c ? { code, name: t.region, value: c.change, from: c.from, to: c.to } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { group, label: g.label, years, cells, attribution: status.attribution, published: status.published, sourceUrl: status.sourceUrl, basis: HPI_BASIS };
}

// The one or five year change for each of the given area codes, for the map.
export function hpiChangeForCodes(ctx, codes, years = 1) {
  needLoaded(ctx);
  if (years !== 1 && years !== 5) throw new AppError('bad_years', 'Choose one year or five years.');
  const clean = [...new Set(codes)].filter((c) => /^[A-Z][0-9]{8}$/.test(c));
  if (!clean.length) return {};
  const rows = loadRows(ctx, `code IN (${clean.map(() => '?').join(',')})`, clean);
  const out = {};
  for (const code of clean) {
    const t = areaTrend(rows, code);
    const c = t && (years === 5 ? t.fiveYear : t.oneYear);
    if (c) out[code] = { value: c.change, from: c.from, to: c.to };
  }
  return out;
}
