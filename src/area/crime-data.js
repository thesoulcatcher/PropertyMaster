// Crime rates by council area, from the official tables, for the crime map.
//
// Scotland: Scottish Government, Recorded Crime in Scotland (Table 4: crimes per
// 10,000 population by local authority, using National Records of Scotland
// mid-year estimates). Shown here per 1,000 (divided by 10).
// England and Wales: Office for National Statistics, Community Safety Partnership
// tables (Table C5: total recorded crime excluding fraud, per 1,000 population,
// mid-2022 population), from Home Office police recorded crime.
// Both under the Open Government Licence v3.0.
//
// Northern Ireland: no current open file found on 2026-12-02 (the open data
// file stops in 2022), so it is left out and the page says so.

import { readXlsx } from './xlsx.js';

export const CRIME_BASIS = 'Crimes recorded by the police per 1,000 residents, by council area, for one year. A guide to an area, not to any one street or property.';

// Turns a council name into a matching key: "Edinburgh, City of", "City of
// Edinburgh" and "Edinburgh City" all become "edinburgh".
export function councilKey(name) {
  let s = String(name || '').toLowerCase().replace(/&/g, ' and ');
  const comma = s.match(/^(.*),\s*(city of)$/);
  if (comma) s = comma[1];
  s = s.replace(/\bcity of\b/g, ' ').replace(/\bcity\b/g, ' ').replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s === 'eilean siar' || s === 'na h eileanan siar' || s === 'comhairle nan eilean siar') s = 'na h eileanan siar';
  return s;
}

// Scotland: the latest year's total crimes per 1,000 for each council, plus the
// ten-year series. `councils` is [{ code, name }] from the boundary file.
export function parseScotlandCrime(buf, councils) {
  const rows = readXlsx(buf).rows('Table_4');
  const headerAt = rows.findIndex((r) => r[0] === 'Local Authority' && r[1] === 'Crime group');
  if (headerAt < 0) throw new RangeError('Table 4 has changed shape. Check the Scottish crime file.');
  const header = rows[headerAt];
  const yearCols = header.map((h, i) => [String(h || '').replace(/\s*\[.*$/, '').trim(), i]).filter(([h]) => /^\d{4}-\d{2}$/.test(h));
  const latest = yearCols[yearCols.length - 1][0];
  const byKey = new Map(councils.filter((c) => /^S12/.test(c.code)).map((c) => [councilKey(c.name), c]));
  const areas = [];
  const unmatched = [];
  for (const r of rows.slice(headerAt + 1)) {
    if (r[1] !== 'Total Crimes' || r[2] !== 'Total' || r[0] === 'Scotland') continue;
    const council = byKey.get(councilKey(r[0]));
    if (!council) {
      unmatched.push(r[0]);
      continue;
    }
    const series = yearCols.map(([year, i]) => ({ year, rate: Number.isFinite(r[i]) ? Math.round((r[i] / 10) * 10) / 10 : null }));
    areas.push({ code: council.code, name: council.name, rate: series[series.length - 1].rate, series });
  }
  return { nation: 'scotland', period: latest, areas, unmatched };
}

// Councils whose code changed with no change of area.
const RECODED = { E08000016: 'E08000038', E08000019: 'E08000039' };

// Councils merged in April 2023: the new council's rate is worked out from the old
// councils' rates, weighted by their population, only when every old council is in
// the table.
const MERGED = {
  E06000063: { name: 'Cumberland', from: ['E07000026', 'E07000028', 'E07000029'] },
  E06000064: { name: 'Westmorland and Furness', from: ['E07000027', 'E07000030', 'E07000031'] },
  E06000061: { name: 'North Northamptonshire', from: ['E07000150', 'E07000152', 'E07000153', 'E07000156'] },
  E06000062: { name: 'West Northamptonshire', from: ['E07000151', 'E07000154', 'E07000155'] },
};

// Table C1: which councils share one combined figure.
function combinedCouncils(book) {
  const rows = book.rows('Table C1');
  const headerAt = rows.findIndex((r) => r.includes('Local Authority code'));
  const out = new Map();
  let csp = null;
  for (const r of rows.slice(headerAt + 1)) {
    const cells = r.filter((v) => v !== null);
    const code = cells.find((v) => /^[EW]0[6-9]\d{6}$/.test(String(v)));
    if (cells.length >= 4) csp = cells[1];
    if (csp && code) out.set(code, csp);
  }
  return out;
}

// England and Wales: total recorded crime (excluding fraud) per 1,000 for each
// council area in the year ending March of the edition.
export function parseOnsCsp(buf) {
  const book = readXlsx(buf);
  const rows = book.rows('Table C5');
  const title = String(rows[0][0] || '');
  const period = (title.match(/year ending (\w+ \d{4})/i) || [])[1] || null;
  const headerAt = rows.findIndex((r) => r.includes('Local Authority code'));
  if (headerAt < 0 || !period) throw new RangeError('Table C5 has changed shape. Check the ONS crime file.');
  const header = rows[headerAt];
  const col = (re) => header.findIndex((h) => re.test(String(h || '')));
  const codeCol = col(/^Local Authority code$/);
  const nameCol = col(/^Local Authority name$/);
  const cspCol = col(/^Community Safety Partnership name$/);
  const popCol = col(/^Population figures/);
  const rateCol = col(/^Total recorded crime/);
  const byCode = new Map();
  const byCsp = new Map();
  const skipped = [];
  for (const r of rows.slice(headerAt + 1)) {
    const rate = r[rateCol];
    const code = r[codeCol];
    if (/^[EW]0[6-9]\d{6}$/.test(String(code || ''))) {
      if (!Number.isFinite(rate)) {
        skipped.push(r[nameCol]);
        continue;
      }
      const row = { name: r[nameCol], csp: r[cspCol], rate, population: r[popCol], parts: 1 };
      const seen = byCode.get(code);
      if (seen && Number.isFinite(seen.population) && Number.isFinite(row.population)) {
        // One council published as two partnership areas (East Suffolk as Suffolk
        // Coastal and Waveney): combine them, weighted by population.
        const pop = seen.population + row.population;
        byCode.set(code, { name: `${seen.name} and ${row.name}`, csp: null, rate: (seen.rate * seen.population + row.rate * row.population) / pop, population: pop, parts: seen.parts + 1 });
      } else byCode.set(code, row);
    } else if (r[cspCol] && Number.isFinite(rate)) {
      byCsp.set(r[cspCol], { rate });
    }
  }
  const round = (v) => Math.round(v * 10) / 10;
  const areas = [];
  for (const [code, a] of byCode) {
    if (Object.values(MERGED).some((m) => m.from.includes(code))) continue;
    let note = null;
    if (RECODED[code]) note = 'Published under the council’s earlier code.';
    else if (a.parts > 1) note = `Published as two areas (${a.name}), combined here by population.`;
    else if (a.csp && a.csp !== a.name) note = `Published for the ${a.csp} partnership area.`;
    areas.push({ code: RECODED[code] || code, name: a.name, rate: round(a.rate), note });
  }
  for (const [code, csp] of combinedCouncils(book)) {
    const shared = byCsp.get(csp);
    if (shared) areas.push({ code, name: null, rate: round(shared.rate), note: `Shared figure for ${csp}, published for these councils together.` });
  }
  const incomplete = [];
  for (const [code, m] of Object.entries(MERGED)) {
    const parts = m.from.map((c) => byCode.get(c));
    if (parts.some((p) => !p || !Number.isFinite(p.population))) {
      incomplete.push(m.name);
      continue;
    }
    const pop = parts.reduce((s, p) => s + p.population, 0);
    const rate = parts.reduce((s, p) => s + p.rate * p.population, 0) / pop;
    areas.push({ code, name: m.name, rate: round(rate), note: 'Worked out from the councils it replaced in April 2023, weighted by their population.' });
  }
  return { nation: 'england_wales', period: `year ending ${period}`, areas, skipped, incomplete };
}
