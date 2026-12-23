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

// The last breadcrumb is the category, but some only make sense with the one above them:
// "Portable" under "Air Conditioners", "Trees" under "Cats", "Meat" under "Thermometers & Timers".
const SORT = /^(portable|split-system|window|digital|analog|programmable|convertible|sonic|rotating|upright|canister|handheld|robotic|electric|manual|standard)$/i;
const VAGUE = /^(accessories|benches|brushes|chairs|containers|covers|cushions|feeders|hardware|kits|masks|meat|parts|players|pumps|racks|reels|sets|shelves|stands|tables|trays)$/i;
export function categoryOf(crumbs = []) {
  const [above, leaf] = crumbs.length > 1 ? crumbs.slice(-2) : [null, crumbs[0]];
  if (!above || /\s/.test(leaf)) return leaf;
  const pet = crumbs.map((c) => /^(Dog|Cat|Bird)s$/.exec(c)?.[1]).find(Boolean);
  if (pet) return leaf.startsWith(pet) ? leaf : `${pet} ${leaf}`;
  if (SORT.test(leaf)) return `${leaf} ${above}`;
  return VAGUE.test(leaf) ? `${above}: ${leaf}` : leaf;
}

// Reasons never to advise buying a product, however good its numbers look:
//   bare  it comes without the battery it needs. The title often says so at its very end, or only
//         as "for DeWALT 20V Battery".
//   woot  Woot sells it, and a brand's campaign doesn't pay on another seller's sales.
//   slow  its sales rank says that sales have dropped. Only cli/build-data.mjs can tell.
const BARE = /\b(bare tool|tool only|no battery|without (a )?battery|battery sold separately|batter(y|ies)( (and|&) charger)?[ ,-]*(is |are )?not included)\b|\bfor (dewalt|milwaukee|makita|ryobi)\b.{0,12}\bbattery\b/i;
export const dontBuy = (p) => p.dontBuy || (BARE.test(p.title || '') ? 'bare' : /^woot\b/i.test(p.seller || '') ? 'woot' : null);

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
    category: p.category || categoryOf(p.crumbs) || undefined,
    room: p.home || roomOf(p),
    variants: p.variants > 1 ? p.variants : undefined,
    sellers: p.offers > 1 ? p.offers : undefined,
    badge: p.videoBadge || undefined,
    brandVideos: p.brandVideos || undefined,
    row: (p.row || []).map((v) => `${LETTER[v.maker] || 'u'}${v.seconds || ''}${v.uploaded ? `@${v.uploaded}` : ''}`),
    returned: p.returnedBadge || undefined,
    unavailable: p.unavailable || undefined,
    dontBuy: dontBuy(p) || undefined,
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
    dontBuy: r.dontBuy || null,
    from: r.from || null,
    checked: r.checked || null,
  };
}
