// Reads the earnings reports that creators can download from Amazon.
//
// The normal one lists products, by name and usually by code. Where few people clicked, Amazon shows a
// dash instead of the amount and adds those amounts up in a row called "Others". Creator Connections has a
// report of its own, which lists campaigns instead of products. Amazon's guides disagree on whether the
// normal report includes campaign income too, so `withBonus` works it out from the sales.

import { RATES } from './rates.js';

const PAY = /ad fees|advertising fees|earnings|commission|bonus|fees/;
const plain = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const amountIn = (cell) => (/[-(−]/.test(cell.replace(/\d.*$/, '')) ? -1 : 1) * (Number(cell.replace(/[^\d.]/g, '')) || 0);

function columns(row) {
  const head = row.map((c) => c.trim().toLowerCase());
  const pay = head.flatMap((c, i) => (PAY.test(c) && !/rate|%/.test(c) ? [i] : []));
  const at = pay.find((i) => /total/.test(head[i])) ?? pay[0];
  return {
    code: head.indexOf('asin'), name: head.findIndex((c) => /^(name|title|product( name| title)?|item name)$/.test(c)), pay: at,
    campaign: head.some((c, i) => c.includes('campaign') && i !== at),
    sold: head.findIndex((c) => /revenue/.test(c) && !/order|return/.test(c)), back: head.findIndex((c) => /return/.test(c) && /revenue/.test(c)),
  };
}

// Normal rates for videos on Amazon end at 4%, and a campaign adds at least 10%. So a product that earned
// more than this share of its sales has a campaign bonus in its amount.
export const withBonus = (p) => p.sales > 0 && p.earned / p.sales > 0.05;
// A bonus on only some of the sales can stay below that. Then the amount fits none of the normal rates.
const NORMAL = [...new Set(Object.values(RATES).map((r) => r.onsite))];
export const oddRate = (p) => p.sales > 0 && p.earned > 0 && !NORMAL.some((rate) => Math.abs(p.earned - rate * p.sales) <= 0.02 + p.earned * 0.03);

// rows: the cells of the file. videos: [[code, { title }], ...], to find products that come without a code.
// Returns null if this isn't an earnings report. Otherwise
//   products  code -> { title, earned, sales }, where `sales` is null if the file doesn't say
//   others    the sum of the amounts Amazon hides, and `hidden`, the number of products shown with a dash
//   unknown   { count, earned } of products without a code that match none of your videos
//   campaign  whether it's campaign income, and `listed`, whether it names products at all
export function readReport(rows, videos = []) {
  const top = rows.findIndex((r) => { const c = columns(r); return c.pay != null && (c.code >= 0 || c.name >= 0 || c.campaign); });
  if (top < 0) return null;
  const { code, name, pay, campaign, sold, back } = columns(rows[top]);
  const mine = videos.map(([asin, v]) => [asin, plain(v.title)]);
  // The app shortens long names and Amazon does too, so it's enough if they begin alike. The longest one is the best match.
  const byName = (text) => {
    const t = plain(text);
    const alike = mine.filter(([, m]) => m === t || (Math.min(m.length, t.length) >= 20 && (m.startsWith(t) || t.startsWith(m))));
    return (alike.find(([, m]) => m === t) || alike.sort((a, b) => b[1].length - a[1].length)[0])?.[0];
  };
  const out = { products: new Map(), others: 0, hidden: 0, unknown: { count: 0, earned: 0 }, campaign, listed: code >= 0 || name >= 0 };
  if (!out.listed) return out;
  for (const r of rows.slice(top + 1)) {
    const title = (r[name] || '').trim(); const id = (r[code] || '').trim().toUpperCase(); const cell = r[pay] || '';
    if (/^others?$/i.test(title) || /^others?$/i.test(id)) { out.others += amountIn(cell); continue; }
    const asin = /^[A-Z0-9]{10}$/.test(id) ? id : title && byName(title);
    if (!/\d/.test(cell)) { if (asin || title) out.hidden++; continue; }
    if (!asin) { if (title) { out.unknown.count++; out.unknown.earned += amountIn(cell); } continue; }
    const p = out.products.get(asin) || { title: title || null, earned: 0, sales: null };
    p.earned += amountIn(cell); out.products.set(asin, p);
    if (/\d/.test(r[sold] || '')) p.sales = (p.sales || 0) + amountIn(r[sold]) - Math.abs(amountIn(r[back] || ''));
  }
  return out;
}
