// A small reader for .xlsx spreadsheets (the format official statistics tables
// come in), written for Propertymaster so no spreadsheet library is needed.
// It reads cell values only: text, numbers and true/false. Formulas give their
// saved result. Formatting, merged cells and dates as dates are not interpreted.

import { inflateRawSync } from 'node:zlib';

const MAX_ENTRY = 200 * 1024 * 1024;

// The files inside the zip, by name.
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new RangeError('This is not an .xlsx file.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new RangeError('The spreadsheet is damaged.');
    const method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (size > MAX_ENTRY) throw new RangeError('The spreadsheet is too large.');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + compressed);
    files.set(name, () => (method === 0 ? data : inflateRawSync(data)).toString('utf8'));
  }
  return files;
}

function unescapeXml(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function textOf(xml) {
  return unescapeXml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
}

function colIndex(ref) {
  const letters = ref.match(/^[A-Z]+/)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Opens a workbook: returns its sheet names and a function giving a sheet's rows
// as arrays of values (null for empty cells).
export function readXlsx(buf) {
  const files = unzip(buf);
  const get = (name) => {
    const f = files.get(name);
    if (!f) throw new RangeError(`The spreadsheet has no ${name}.`);
    return f();
  };
  const shared = files.has('xl/sharedStrings.xml') ? [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1])) : [];
  const rels = Object.fromEntries([...get('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = m[0].match(/\bId="([^"]+)"/)[1];
    const target = m[0].match(/\bTarget="([^"]+)"/)[1].replace(/^\/?xl\//, '').replace(/^\//, '');
    return [id, `xl/${target}`];
  }));
  const sheets = [...get('xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: unescapeXml(m[0].match(/\bname="([^"]*)"/)[1]),
    path: rels[m[0].match(/\br:id="([^"]+)"/)[1]],
  }));
  function rows(sheetName) {
    const sheet = sheets.find((s) => s.name === sheetName);
    if (!sheet) throw new RangeError(`No sheet called ${sheetName}.`);
    const xml = get(sheet.path);
    const out = [];
    for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g)) {
      const row = [];
      for (const cm of (rm[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1];
        const ref = attrs.match(/\br="([A-Z]+\d+)"/);
        const idx = ref ? colIndex(ref[1]) : row.length;
        const type = (attrs.match(/\bt="([^"]+)"/) || [])[1];
        const body = cm[2] || '';
        const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let value = null;
        if (type === 's' && v !== undefined) value = shared[Number(v)] ?? null;
        else if (type === 'inlineStr') value = textOf(body);
        else if (type === 'str') value = v !== undefined ? unescapeXml(v) : null;
        else if (type === 'b') value = v === '1';
        else if (v !== undefined) value = Number.isFinite(Number(v)) ? Number(v) : unescapeXml(v);
        while (row.length < idx) row.push(null);
        row[idx] = value;
      }
      out.push(row);
    }
    return out;
  }
  return { sheets: sheets.map((s) => s.name), rows };
}
