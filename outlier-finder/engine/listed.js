// Roughly when a product was listed on Amazon, read from its ASIN.
//
// ASINs that start with B0 are handed out in order, so the first letters tell the age.
// The dates below are the earliest "Date First Available" seen for each block of codes on
// about 100 product pages checked in December 2026. On 74 other
// products half of the dates were within 45 days and three quarters within 75. A seller can also
// reserve a code and launch much later, so read it as "no earlier than".

const ALPHABET = '0123456789BCDFGHJKLMNPQRSTVWXYZ';
const KNOWN = [
  ['DLZ', '2024-11-05'], ['F18', '2025-03-15'], ['FGB', '2025-07-01'], ['FMR', '2025-08-18'], ['G22', '2025-11-13'],
  ['G3Y', '2025-11-25'], ['GFN', '2026-01-08'], ['GLJ', '2026-02-04'], ['GTT', '2026-03-25'], ['GWM', '2026-04-09'],
  ['H2T', '2026-05-25'], ['H38', '2026-05-30'], ['H71', '2026-06-30'], ['H8Q', '2026-07-13'], ['HDN', '2026-08-10'],
  ['HGB', '2026-08-24'], ['HHR', '2026-09-04'], ['HK3', '2026-09-17'], ['HKT', '2026-09-23'], ['HN1', '2026-10-14'],
  ['HP9', '2026-10-26'], ['HPT', '2026-10-30'], ['HQJ', '2026-11-05'], ['HR3', '2026-11-09'], ['HRY', '2026-11-17'],
  ['HSM', '2026-11-23'], ['HSV', '2026-11-25'], ['HTC', '2026-11-30'], ['HV7', '2026-12-08'],
].map(([code, date]) => ({ n: number(code), t: Date.parse(date) }));

function number(code) {
  let n = 0;
  for (const c of code) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) return null;
    n = n * ALPHABET.length + i;
  }
  return n;
}

// Milliseconds, or null when the ASIN is older than the table or not a B0 code.
export function listedAround(asin) {
  if (!/^B0[0-9A-Z]{8}$/.test(asin || '')) return null;
  const n = number(asin.slice(2, 5));
  if (n == null || n < KNOWN[0].n) return null;
  let i = KNOWN.findIndex((k) => k.n > n);
  if (i < 0) i = KNOWN.length - 1; // newer than the table: carry on at the latest pace
  const a = KNOWN[i - 1]; const b = KNOWN[i];
  return a.t + ((n - a.n) / (b.n - a.n)) * (b.t - a.t);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function listedLabel(asin) {
  const t = listedAround(asin);
  if (t == null) return null;
  const d = new Date(t);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function daysListed(asin, now) {
  const t = listedAround(asin);
  return t == null ? null : Math.max(0, Math.round((now - t) / 86400000));
}
