// Turns checked product pages into the files the app loads.
//
//   node cli/build-data.mjs checked.jsonl cards.json 2026-12-23
//
// checked.jsonl  what cli/ingest.mjs wrote, one product page per line
// cards.json     what the search or list showed for each product: { ASIN: { price, bought, brand,
//                type, rate, rating, from } }. Fills gaps where a page hid its price or sales, and
//                holds the star rating, which is used here to leave out poor products and then dropped.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rankProducts, videoRoom } from '../engine/score.js';
import { matchType } from '../engine/season.js';
import { rateKey } from '../engine/rates.js';
import { guessBrandVideos, cleanBrand, brandFromTitle } from '../engine/parse.js';
import { pack, dontBuy } from '../engine/pack.js';

// An older check can hold only the first word of a name like “Hotel Chocolat”.
const brandOf = (brand, full) => (brand && !full?.startsWith(`${brand} `) ? brand : full);

const [checkedFile, cardsFile, date] = process.argv.slice(2);
if (!checkedFile || !cardsFile || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
  console.error('Usage: node cli/build-data.mjs checked.jsonl cards.json YYYY-MM-DD');
  process.exit(1);
}
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const seasons = JSON.parse(fs.readFileSync(path.join(root, 'data/seasons.json'), 'utf8'));
const types = Object.keys(seasons);
const cards = JSON.parse(fs.readFileSync(cardsFile, 'utf8'));
const asOf = new Date(`${date}T00:00:00Z`);

const LOWEST_RATING = 4.0; // below this, returns eat the commission
const LOWEST_TO_BUY = 4.2; // for products you would spend money on
// Gun lights and dog fences are no subject for a first video, and no filming plan fits spare parts.
const NOT_FOR_VIDEO = /shock collar|electric fence for dogs|dog.{0,12}fence|tactical.{0,30}(green|red) (beam|laser)|head only|soft starter/i;

const pages = new Map();
for (const line of fs.readFileSync(checkedFile, 'utf8').split('\n')) {
  if (!line) continue;
  const page = JSON.parse(line);
  const card = cards[page.asked] || {};
  const p = {
    ...page,
    asin: page.asked,
    price: page.price || card.price || null,
    bought: page.bought || card.bought || null,
    brand: brandOf(cleanBrand(page.brand) || cleanBrand(card.brand), brandFromTitle(page.title)),
    brandVideos: page.brandVideos || page.topVideos?.length || guessBrandVideos(page.videoBadge, page.row),
    rateKey: rateKey({ ...page, fallback: card.rate }),
    type: matchType(page.title, types, card.type),
    from: card.from,
    checked: date,
  };
  p.rating = page.rating ?? card.rating ?? null;
  pages.set(p.asin, p);
}

const all = [...pages.values()];
// "Bought in past month" looks back 30 days, the sales rank shows today. When a product ranks ten times
// worse than others with the same badge, it has probably stopped selling.
const main = (p) => p.ranks?.[0];
const peers = Map.groupBy(all.filter((p) => main(p) && p.bought), (p) => `${main(p).category} ${p.bought}`);
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
for (const p of all) {
  const same = main(p) && p.bought ? peers.get(`${main(p).category} ${p.bought}`) : [];
  p.dontBuy = dontBuy(p) || (same.length >= 5 && main(p).rank >= 10 * middle(same.map((x) => main(x).rank)) ? 'slow' : null);
}
// Judged at an experienced creator's results, so the stricter rating also covers what becomes worth buying as you improve.
const { list } = rankProducts(all, { seasons, asOf, scale: 1 });
const left = { rating: 0, sameListing: 0, notForVideo: 0 };
const seen = new Set();
const keep = [];
for (const s of list) { // best first, so the first variant of a listing is the best one
  const buying = s.verdict === 'buy' || s.verdict === 'campaign';
  if (s.rating && s.rating < (buying ? LOWEST_TO_BUY : LOWEST_RATING)) { left.rating++; continue; }
  if (NOT_FOR_VIDEO.test(s.title)) { left.notForVideo++; continue; }
  const listing = s.parentAsin || s.asin;
  if (seen.has(listing)) { left.sameListing++; continue; }
  seen.add(listing);
  keep.push(s);
}

const { typical, list: ranked } = rankProducts(keep, { seasons, asOf });
const rows = all.map((p) => ({ from: p.from, bought: p.bought || 0, room: videoRoom(p, asOf.getTime()).state }));
const share = (x) => ({ checked: x.length, free: x.filter((r) => r.room === 'open' || r.room === 'nearly').length });
const bands = [[50, 500], [500, 1000], [1000, 2000], [2000, 5000], [5000, 10000], [10000, null]];
const summary = {
  date,
  pages: all.length,
  typical: Math.round(typical * 100) / 100,
  verdicts: Object.fromEntries(['buy', 'campaign', 'own', 'skip'].map((v) => [v, ranked.filter((s) => s.verdict === v).length])),
  bySource: Object.fromEntries(['best', 'search', 'new'].map((k) => [k, share(rows.filter((r) => r.from === k))])),
  bySales: bands.map(([from, to]) => ({ from, to, ...share(rows.filter((r) => r.bought >= from && (!to || r.bought < to))) })),
};

const out = path.join(root, 'app/data');
fs.mkdirSync(out, { recursive: true });
const lines = (x) => `[\n${x.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`;
fs.writeFileSync(path.join(out, 'products.json'), lines(keep.map(pack)));
fs.writeFileSync(path.join(out, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
fs.copyFileSync(path.join(root, 'data/seasons.json'), path.join(out, 'seasons.json'));
console.log(summary, 'left out', left, 'written', keep.length);
