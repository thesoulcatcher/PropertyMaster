// Crime by council area: the spreadsheet reader, the Scottish and ONS tables, and
// the crime map. The spreadsheets are made up in the test, in the official shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readXlsx } from '../src/area/xlsx.js';
import { councilKey, parseScotlandCrime, parseOnsCsp } from '../src/area/crime-data.js';
import { crimeMap } from '../src/area/crime-store.js';

const CRC = new Uint32Array(256).map((_, k) => {
  let c = k;
  for (let i = 0; i < 8; i += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8');
    const comp = deflateRawSync(data);
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, comp);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const col = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));

// A workbook from { sheetName: rows }. Text goes in inline strings, numbers as numbers.
function xlsx(sheets) {
  const names = Object.keys(sheets);
  const files = {
    'xl/workbook.xml': `<workbook xmlns:r="r"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="ws" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  };
  names.forEach((n, i) => {
    const rows = sheets[n].map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      if (v === null || v === undefined) return '';
      const ref = `${col(ci)}${ri + 1}`;
      return typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
    }).join('')}</row>`);
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet><sheetData>${rows.join('')}</sheetData></worksheet>`;
  });
  return zip(files);
}

test('the spreadsheet reader gives text, numbers and gaps in the right columns', () => {
  const w = readXlsx(xlsx({ One: [['a', null, 3.5], [null, 'b & c']] }));
  assert.deepEqual(w.sheets, ['One']);
  assert.deepEqual(w.rows('One'), [['a', null, 3.5], [null, 'b & c']]);
  assert.throws(() => readXlsx(Buffer.from('not a zip')), /not an \.xlsx/);
});

test('council names match whichever way round they are written', () => {
  assert.equal(councilKey('Edinburgh, City of'), councilKey('City of Edinburgh'));
  assert.equal(councilKey('Argyll & Bute'), councilKey('Argyll and Bute'));
  assert.equal(councilKey('Eilean Siar'), councilKey('Na h-Eileanan Siar'));
  assert.equal(councilKey('Glasgow City'), councilKey('City of Glasgow'));
});

test('Scotland: the latest total crimes per 10,000 becomes a rate per 1,000 for each council', () => {
  const buf = xlsx({
    Table_4: [
      ['Table 4: Crimes and offences recorded in Scotland per 10,000 population'],
      ['Local Authority', 'Crime group', 'Crime/offence type', '2024-25 [note 38]', '2025-26'],
      ['Scotland', 'Total Crimes', 'Total', 560, 570],
      ['Edinburgh, City of', 'Total Crimes', 'Total', 718.2, 744.0],
      ['Edinburgh, City of', 'Sexual crimes', 'Total', 24.7, 23.1],
      ['Argyll & Bute', 'Total Crimes', 'Total', 400, 410],
      ['Nowhere', 'Total Crimes', 'Total', 1, 1],
    ],
  });
  const s = parseScotlandCrime(buf, [{ code: 'S12000036', name: 'City of Edinburgh' }, { code: 'S12000035', name: 'Argyll and Bute' }]);
  assert.equal(s.period, '2025-26');
  assert.deepEqual(s.areas.map((a) => [a.code, a.rate]), [['S12000036', 74.4], ['S12000035', 41]]);
  assert.deepEqual(s.areas[0].series, [{ year: '2024-25', rate: 71.8 }, { year: '2025-26', rate: 74.4 }]);
  assert.deepEqual(s.unmatched, ['Nowhere']);
});

test('England and Wales: combined, recoded, merged and doubled areas are all handled', () => {
  const header = ['Police Force Area code', 'Police Force Area name', 'Community Safety Partnership code', 'Community Safety Partnership name', 'Local Authority code', 'Local Authority name', 'Population figures (mid-2022) - rounded to 100', 'Household figures', 'Total recorded crime\r\n (excluding fraud)'];
  const buf = xlsx({
    'Table C1': [
      ['Table C1'],
      ['Police Force Area name', 'Community Safety Partnership name', 'Local Authority code', 'Local Authority name'],
      ['Devon and Cornwall', 'East and Mid Devon', 'E07000040', 'East Devon'],
      [null, null, 'E07000042', 'Mid Devon'],
    ],
    'Table C5': [
      ['Table C5: Recorded crime rate per 1,000 population, year ending March 2024 [note 1]'],
      header,
      ['E23000035', 'Devon and Cornwall', 'E22000362', 'East and Mid Devon', 'Combined Local Authorities', null, 238300, 1, 41.71],
      ['E23000010', 'South Yorkshire', 'E22000001', 'Barnsley', 'E08000016', 'Barnsley', 245000, 1, 105.66],
      ['E23000002', 'Cumbria', 'E22000002', 'Allerdale', 'E07000026', 'Allerdale', 100000, 1, 60],
      ['E23000002', 'Cumbria', 'E22000003', 'Carlisle', 'E07000028', 'Carlisle', 100000, 1, 90],
      ['E23000002', 'Cumbria', 'E22000004', 'Copeland', 'E07000029', 'Copeland', 200000, 1, 75],
      ['E23000025', 'Suffolk', 'E22000274', 'Suffolk Coastal', 'E07000244', 'Suffolk Coastal', 100000, 1, 40],
      ['E23000025', 'Suffolk', 'E22000278', 'Waveney', 'E07000244', 'Waveney', 100000, 1, 70],
      ['E23000001', 'Metropolitan Police', 'E22000005', 'City of London', 'E09000001', 'City of London', 8600, 1, '[u1]'],
      ['E23000001', 'Metropolitan Police', null, 'Unassigned', null, null, '[x]', '[x]', '[x]'],
    ],
  });
  const o = parseOnsCsp(buf);
  const by = Object.fromEntries(o.areas.map((a) => [a.code, a]));
  assert.equal(o.period, 'year ending March 2024');
  assert.equal(by.E07000040.rate, 41.7);
  assert.equal(by.E07000042.rate, 41.7);
  assert.match(by.E07000042.note, /Shared figure for East and Mid Devon/);
  assert.equal(by.E08000038.rate, 105.7);
  assert.equal(by.E08000016, undefined);
  assert.equal(by.E06000063.rate, 75);
  assert.match(by.E06000063.note, /weighted by their population/);
  assert.equal(by.E07000244.rate, 55);
  assert.deepEqual(o.skipped, ['City of London']);
  assert.ok(o.incomplete.includes('Westmorland and Furness'));
});

test('the crime map joins rates to shapes and says plainly when a nation has none', () => {
  const sq = (x) => ({ type: 'Polygon', coordinates: [[[x, 55], [x + 1, 55], [x + 1, 56], [x, 56], [x, 55]]] });
  const shapes = { features: [
    { properties: { code: 'S12000036', name: 'City of Edinburgh' }, geometry: sq(-3) },
    { properties: { code: 'S12000035', name: 'Argyll and Bute' }, geometry: sq(-5) },
    { properties: { code: 'N09000001', name: 'Test NI Council' }, geometry: sq(-6) },
  ] };
  const crime = {
    basis: 'Test basis',
    sources: { scotland: { period: '2025-26', attribution: 'Scottish Government' }, england_wales: {}, northern_ireland: { missing: 'No current file.' } },
    areas: { S12000036: { rate: 74.4, note: 'A note' } },
  };
  const m = crimeMap(crime, shapes, 'scotland');
  assert.equal(m.available, true);
  assert.deepEqual(m.values, { S12000036: 74.4 });
  assert.deepEqual(m.missing, ['Argyll and Bute']);
  assert.deepEqual(m.notes, ['City of Edinburgh: A note']);
  const ni = crimeMap(crime, shapes, 'northern_ireland');
  assert.equal(ni.available, false);
  assert.match(ni.reason, /No current file/);
  assert.throws(() => crimeMap(crime, shapes, 'mars'));
});
