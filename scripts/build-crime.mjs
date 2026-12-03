// Builds the crime-by-council file for the crime map from the two official tables
// (saved first, owner's yes for each download), and writes it to data/crime (the
// local server) and desktop/data/crime (the Windows app build).
//
//   node scripts/build-crime.mjs --scotland Recorded-Crime-in-Scotland-2025-26-tables.xlsx --ew csptablesyemar24correction.xlsx
//
// Sources (Open Government Licence v3.0):
//   Scotland: https://www.gov.scot/publications/recorded-crime-scotland-2025-26/ (published 2026-06-23)
//   England and Wales: https://www.ons.gov.uk/peoplepopulationandcommunity/crimeandjustice/datasets/recordedcrimedatabycommunitysafetypartnershiparea (published 2024-07-24)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseScotlandCrime, parseOnsCsp, CRIME_BASIS } from '../src/area/crime-data.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const a = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
if (!a.scotland || !a.ew) throw new Error('Give --scotland and --ew, the two saved tables.');

const shapes = JSON.parse(readFileSync(join(root, 'data', 'boundaries', 'boundaries.json'), 'utf8'));
const councils = shapes.features.map((f) => f.properties);
const mapName = new Map(councils.map((c) => [c.code, c.name]));

const scot = parseScotlandCrime(readFileSync(a.scotland), councils);
if (scot.unmatched.length) throw new Error(`Scottish councils not matched to the map: ${scot.unmatched.join(', ')}`);
const ew = parseOnsCsp(readFileSync(a.ew));

const areas = {};
for (const x of scot.areas) areas[x.code] = { nation: 'scotland', rate: x.rate, period: scot.period, series: x.series, note: null };
for (const x of ew.areas) {
  if (!mapName.has(x.code)) continue;
  let note = x.note;
  if (!note && x.name && x.name !== mapName.get(x.code)) note = `Published as ${x.name}.`;
  areas[x.code] = { nation: /^W/.test(x.code) ? 'wales' : 'england', rate: x.rate, period: ew.period, note };
}

const out = {
  built: new Date().toISOString().slice(0, 10),
  basis: CRIME_BASIS,
  sources: {
    scotland: {
      title: `Recorded Crime in Scotland, ${scot.period}, Table 4 (per 10,000 population, shown here per 1,000)`,
      url: 'https://www.gov.scot/publications/recorded-crime-scotland-2025-26/',
      published: '2026-06-23',
      period: scot.period,
      population: 'National Records of Scotland mid-year population estimates',
      attribution: 'Source: Scottish Government, Recorded Crime in Scotland. Licensed under the Open Government Licence v3.0.',
    },
    england_wales: {
      title: `Crime in England and Wales, ${ew.period}, Community Safety Partnership tables, Table C5`,
      url: 'https://www.ons.gov.uk/peoplepopulationandcommunity/crimeandjustice/datasets/recordedcrimedatabycommunitysafetypartnershiparea',
      published: '2024-07-24',
      period: ew.period,
      population: 'ONS mid-2022 population estimates',
      attribution: 'Source: Home Office police recorded crime, published by the Office for National Statistics. Licensed under the Open Government Licence v3.0.',
    },
    northern_ireland: {
      missing: 'No current open file of crime by council area was found on 2026-12-02 (the open data file stops in 2022).',
    },
  },
  notPublished: [...ew.skipped, ...ew.incomplete],
  areas,
};
const text = JSON.stringify(out);
for (const dir of [join(root, 'data', 'crime'), join(root, 'desktop', 'data', 'crime')]) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'crime.json'), text);
}
console.log(`Crime file built: ${Object.keys(areas).length} council areas (Scotland ${scot.areas.length}, England and Wales ${Object.values(areas).filter((x) => x.nation !== 'scotland').length}), ${(text.length / 1024).toFixed(0)} KB.`);
