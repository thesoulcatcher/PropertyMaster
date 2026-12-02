// Puts the UK House Price Index "Average price" file where the Windows app build
// picks it up (desktop/data/hpi), with a small hpi.json recording where it came
// from and when the source published it. The app loads it on first start.
//
// From a file already saved:
//   node scripts/fetch-hpi.mjs --file Average-prices-2026-09.csv --published 2026-11-18
// Or fetch the official file (publicdata.landregistry.gov.uk only, owner's yes first):
//   node scripts/fetch-hpi.mjs --url https://publicdata.landregistry.gov.uk/market-trend-data/house-price-index-data/Average-prices-2026-09.csv --published 2026-11-18

import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHpi } from '../src/area/hpi.js';

const OFFICIAL_HOST = 'publicdata.landregistry.gov.uk';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'desktop', 'data', 'hpi');

const a = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  if (!argv[i].startsWith('--')) throw new Error(`Unexpected "${argv[i]}". Options are --file, --url and --published.`);
  a[argv[i].slice(2)] = argv[i + 1];
}
if (!a.file === !a.url) throw new Error('Give either --file or --url.');
if (!/^\d{4}-\d{2}-\d{2}$/.test(a.published || '')) throw new Error('--published is the date the source published the file, like 2026-11-18.');

let text;
let fileName;
let sourceUrl;
if (a.url) {
  const u = new URL(a.url);
  if (u.protocol !== 'https:' || u.hostname !== OFFICIAL_HOST) throw new Error(`Only files from https://${OFFICIAL_HOST} are fetched.`);
  u.search = '';
  const res = await fetch(u);
  if (!res.ok) throw new Error(`The download answered ${res.status}.`);
  text = await res.text();
  fileName = basename(u.pathname);
  sourceUrl = u.href;
} else {
  text = readFileSync(a.file, 'utf8');
  fileName = basename(a.file);
  sourceUrl = `https://${OFFICIAL_HOST}/market-trend-data/house-price-index-data/${fileName}`;
}

// Check it parses before it goes anywhere near a build.
const { rows, skipped } = parseHpi(text);
if (rows.length < 1000) throw new Error(`Only ${rows.length} usable rows. Check it is the UK HPI average price file.`);

mkdirSync(out, { recursive: true });
for (const old of readdirSync(out)) rmSync(join(out, old));
writeFileSync(join(out, fileName), text);
writeFileSync(join(out, 'hpi.json'), `${JSON.stringify({ fileName, sourceUrl, published: a.published, rows: rows.length, skipped }, null, 2)}\n`);
console.log(`${fileName}: ${rows.length} rows ready for the Windows app build (${skipped} skipped).`);
