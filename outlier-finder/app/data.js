// The product list: what ships with the app, plus everything you check yourself, scored.

import { rankProducts, scoreProduct, calibrate, resultOf } from '../engine/score.js';
import { matchType, timing } from '../engine/season.js';
import { rateKey } from '../engine/rates.js';
import { pack, unpack } from '../engine/pack.js';
import { listedLabel } from '../engine/listed.js';
import * as store from './store.js';
import { ymd, daysSince } from './ui.js';

const base = new Map(); // asin -> record that came with the app
let scored = new Map(); // asin -> scored record
export let list = []; // scored records, best first
export let typical = 1; // what the middle product earns a month
export let seasons = {};
export let summary = null;

async function json(file) {
  const answer = await fetch(new URL(`data/${file}`, import.meta.url));
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  return answer.json();
}

export async function load() {
  const [products, s, sum] = await Promise.all([json('products.json'), json('seasons.json'), json('summary.json')]);
  seasons = s; summary = sum;
  for (const r of products) base.set(r.asin, unpack(r));
  rescore();
}

// How your own videos did against what an experienced creator's would have earned.
// An amount counts up to the day you entered it. What the video earned since then isn't in it.
export const countedTo = (v) => (v.counted ? Date.parse(`${v.counted}T12:00:00`) : Date.now());
export function ownResults() {
  const results = [...store.all('videos').values()]
    .filter((v) => v.liveOn && v.predicted > 0 && v.earned != null && daysSince(v.liveOn) - daysSince(v.counted || ymd()) >= 61)
    .map((v) => resultOf(v, countedTo(v)));
  return calibrate(results);
}

const options = () => ({ seasons, asOf: new Date(), resale: store.prefs().resale, scale: ownResults().scale });

export function rescore() {
  const records = new Map(base);
  for (const [asin, r] of store.all('found')) {
    const mine = unpack({ ...r, asin });
    const old = base.get(asin);
    if (!old || !old.checked || (mine.checked || '') >= old.checked) records.set(asin, { ...mine, from: 'you' });
  }
  const ranked = rankProducts([...records.values()], options());
  typical = ranked.typical; list = ranked.list;
  scored = new Map(list.map((s) => [s.asin, finish(s)]));
  for (const [asin, r] of records) if (!scored.has(asin)) scored.set(asin, finish(scoreProduct(r, options())));
}

// The few extra facts the page shows
function finish(s) {
  s.timing = timing(seasons[s.type], new Date());
  s.listed = listedLabel(s.asin);
  return s;
}

export const product = (asin) => scored.get(asin) || null;

// Score a record that is not in the list, such as numbers typed in by hand.
export const score = (record) => {
  const s = scoreProduct(record, options());
  if (s.usable) s.multiple = s.base.likely / typical;
  return finish(s);
};

// Give a freshly read page its product type and commission category, and keep it. A live check sees less of
// a page than the full reading this app came with, so what doesn't change is taken from there.
export function keep(record, known = {}) {
  const came = base.get(record.asin) || {};
  const sameVideos = record.brandVideos && record.videoBadge === came.videoBadge;
  const full = {
    ...record,
    brand: came.brand || record.brand,
    price: record.price ?? known.price ?? null,
    bought: record.bought ?? known.bought ?? null,
    type: came.type || record.type || matchType(record.title, Object.keys(seasons)),
    rateKey: record.rateKey || came.rateKey || rateKey(record),
    productGroup: came.productGroup || record.productGroup,
    category: came.category || record.category,
    home: came.home,
    variants: Math.max(came.variants || 1, record.variants || 1),
    offers: came.offers,
    dontBuy: came.dontBuy === 'woot' && record.seller ? null : came.dontBuy, // pack() looks at the seller again
    brandVideos: sameVideos ? came.brandVideos : record.brandVideos,
    checked: ymd(),
  };
  const { asin: id, from, ...rest } = pack(full);
  store.change('found', id, () => rest);
  return id;
}
