// Spreadsheet files, in and out.

import { toast } from './ui.js';

export function readCsv(text) {
  const rows = []; let line = []; let cell = ''; let quoted = false;
  const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\t') { line.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      line.push(cell); cell = '';
      if (line.some((x) => x !== '')) rows.push(line);
      line = [];
    } else cell += c;
  }
  line.push(cell);
  if (line.some((x) => x !== '')) rows.push(line);
  return rows;
}

let downloads;
export async function canDownload() {
  if (downloads === undefined) downloads = await window.claude?.use?.('downloads').catch(() => null) ?? null;
  return Boolean(downloads);
}
const cell = (v) => {
  const text = v == null ? '' : String(v);
  const safe = /^[=+\-@]/.test(text) && !/^-?[\d.]+$/.test(text) ? `'${text}` : text; // stops spreadsheets running text as a formula
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
export async function saveCsv(filename, rows) {
  if (!(await canDownload())) { toast('Files can’t be saved from this view.'); return; }
  try {
    await downloads.save({ filename, data: rows.map((r) => r.map(cell).join(',')).join('\r\n') });
    toast(`Saved ${filename}.`);
  } catch (e) {
    if (e?.code !== 'declined') toast('The file could not be saved. Try again in a moment.');
  }
}
