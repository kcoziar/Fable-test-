// Product records in the short form the app downloads and saves, and back again.
//
// Videos are packed as maker + seconds + upload date: "i80@2026-07-04" is an influencer video of
// 80 seconds. No creator names, star ratings or review counts are kept.

import { roomOf } from './rooms.js';

const LETTER = { influencer: 'i', brand: 'b', customer: 'c', amazon: 'a', unknown: 'u' };
const MAKER = Object.fromEntries(Object.entries(LETTER).map(([k, v]) => [v, k]));

export function shortTitle(title, max = 100) {
  const text = (title || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  // Drop the half word at the end, then loose punctuation and words such as "with" or "and"
  return cut.slice(0, Math.max(40, cut.lastIndexOf(' '))).replace(/(?:[\s,;:|\-–—&/(+]+|\s(?:and|with|for|of|the|a|an|in|to|or|by|on|from|includes?|features?))+$/i, '');
}

export function pack(p) {
  const r = {
    asin: p.asin,
    title: shortTitle(p.title),
    brand: p.brand || undefined,
    price: p.price ?? undefined,
    bought: p.bought ?? undefined,
    rate: p.rateKey,
    group: p.productGroup || undefined,
    type: p.type || undefined,
    category: p.category || p.crumbs?.at(-1) || undefined,
    room: p.home || roomOf(p),
    variants: p.variants > 1 ? p.variants : undefined,
    sellers: p.offers > 1 ? p.offers : undefined,
    badge: p.videoBadge || undefined,
    brandVideos: p.brandVideos || undefined,
    row: (p.row || []).map((v) => `${LETTER[v.maker] || 'u'}${v.seconds || ''}${v.uploaded ? `@${v.uploaded}` : ''}`),
    returned: p.returnedBadge || undefined,
    unavailable: p.unavailable || undefined,
    from: p.from || undefined,
    checked: p.checked || undefined,
  };
  return JSON.parse(JSON.stringify(r)); // drops the undefined fields
}

export function unpack(r) {
  return {
    asin: r.asin,
    title: r.title || null,
    brand: r.brand || null,
    price: r.price ?? null,
    bought: r.bought ?? null,
    rateKey: r.rate,
    productGroup: r.group || null,
    type: r.type || null,
    category: r.category || null,
    home: r.room || 'other',
    variants: r.variants || 1,
    offers: r.sellers || 1,
    videoBadge: r.badge || 0,
    brandVideos: r.brandVideos || 0,
    row: (r.row || []).map((s) => {
      const m = /^([a-z])(\d*)(?:@(.+))?$/.exec(s) || [];
      return { maker: MAKER[m[1]] || 'unknown', seconds: m[2] ? Number(m[2]) : null, uploaded: m[3] || null };
    }),
    returnedBadge: Boolean(r.returned),
    unavailable: Boolean(r.unavailable),
    from: r.from || null,
    checked: r.checked || null,
  };
}
