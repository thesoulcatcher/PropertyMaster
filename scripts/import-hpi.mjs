// Loads the UK House Price Index "Average price" download into a Propertymaster
// database. Run on this machine only; nothing is sent anywhere.
//
// From a file already saved:
//   node scripts/import-hpi.mjs --file Average-prices-2026-09.csv --published 2026-11-18
// Or fetch the official file first (publicdata.landregistry.gov.uk only):
//   node scripts/import-hpi.mjs --url https://publicdata.landregistry.gov.uk/market-trend-data/house-price-index-data/Average-prices-2026-09.csv --published 2026-11-18
//
// Options: --db <path> (default PM_DB_PATH or ./data/propertymaster.db).
// The list of downloads and their publication date:
//   https://www.gov.uk/government/collections/uk-house-price-index-reports

import { readFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { createContext } from '../src/core/context.js';
import { importHpi } from '../src/area/hpi-store.js';

const OFFICIAL_HOST = 'publicdata.landregistry.gov.uk';

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--')) throw new Error(`Unexpected "${argv[i]}". Options are --file, --url, --published and --db.`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

const a = args(process.argv.slice(2));
if (!a.file === !a.url) throw new Error('Give either --file or --url.');
if (a.published && !/^\d{4}-\d{2}-\d{2}$/.test(a.published)) throw new Error('--published is a date like 2026-11-18.');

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
  sourceUrl = a.source || `https://${OFFICIAL_HOST}/market-trend-data/house-price-index-data/${fileName}`;
}

const dbPath = resolve(a.db || process.env.PM_DB_PATH || './data/propertymaster.db');
mkdirSync(dirname(dbPath), { recursive: true });
const ctx = createContext({ dbPath });
const r = importHpi(ctx, { text, fileName, sourceUrl, published: a.published || null, importedBy: 'import script' });
console.log(`Loaded ${r.rows} rows from ${r.fileName} (latest month ${r.latestMonth}, ${r.skipped} rows skipped).`);
