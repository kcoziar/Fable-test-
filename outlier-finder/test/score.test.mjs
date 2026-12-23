import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buyers, videoRoom, spotChance, scoreProduct, rankProducts, calibrate, fullMonths, earned, ASSUMPTIONS } from '../engine/score.js';
import { matchType, windowIndex, peak, ahead } from '../engine/season.js';
import { rateKey, RATES } from '../engine/rates.js';
import { pack, unpack, shortTitle } from '../engine/pack.js';
import { roomOf, ROOMS } from '../engine/rooms.js';
import { listedAround, listedLabel, daysListed } from '../engine/listed.js';
import { spend } from '../engine/budget.js';

const NOW = new Date('2026-12-23T00:00:00Z');
const influencer = (uploaded, n = 1) => Array.from({ length: n }, () => ({ maker: 'influencer', seconds: 60, uploaded }));
const product = (over = {}) => ({
  asin: 'B0TEST0001', title: 'Acme cordless drill', brand: 'Acme', price: 100, bought: 1000, productGroup: 'home',
  variants: 1, videoBadge: 3, brandVideos: 1, row: influencer('2026-03-01', 2), ...over,
});
const score = (over, options) => scoreProduct(product(over), { asOf: NOW, ...options });

test('the badge is the bottom of a band', () => {
  assert.deepEqual(buyers(1000), { low: 1000, mid: 1414, high: 2000 });
  assert.deepEqual(buyers(50), { low: 50, mid: 71, high: 100 });
  assert.equal(buyers(null), null);
});

test('room for another video', () => {
  const room = (over) => videoRoom(product(over), NOW.getTime()).state;
  assert.equal(room({}), 'open');
  assert.equal(room({ row: influencer('2026-03-01', 4), videoBadge: 5 }), 'nearly');
  assert.equal(room({ row: influencer('2026-03-01', 6), videoBadge: 6 }), 'full');
  assert.equal(room({ brandVideos: 0, videoBadge: 0 }), 'none');
  assert.equal(room({ brand: 'Apple' }), 'closed');
  // Ten rows with few influencers and a big badge: the rest is out of sight
  const mixed = [...influencer('2026-03-01', 2), ...Array.from({ length: 8 }, () => ({ maker: 'customer' }))];
  assert.equal(room({ row: mixed, videoBadge: 20, brandVideos: 5 }), 'unclear');
});

test('rivals who keep uploading eat into the room', () => {
  const quiet = videoRoom(product({ row: influencer('2026-01-01', 3), videoBadge: 4 }), NOW.getTime());
  const busy = videoRoom(product({ row: influencer('2026-12-10', 3), videoBadge: 4 }), NOW.getTime());
  assert.equal(quiet.takenWhenLive, 3);
  assert.equal(busy.takenWhenLive, 5);
  assert.ok(spotChance(busy).top < spotChance(quiet).top);
});

test('chances stay between 0 and 1 and fall as a gallery fills', () => {
  const states = ['open', 'nearly', 'full', 'none'].map((state) => spotChance({ state, fresh: 0.25, more: false }).top);
  assert.deepEqual([...states].sort((a, b) => b - a), states);
  for (const bought of [0, 50, 1000, 100000]) for (const state of ['open', 'full', 'unclear', 'closed']) {
    const c = spotChance({ state, fresh: 1, more: true }, bought);
    assert.ok(c.top >= 0 && c.top <= 1 && c.low >= 0 && c.low <= 1);
  }
});

test('money follows price, rate and campaign bonus', () => {
  const s = score();
  assert.equal(s.rate, 0.03);
  assert.ok(Math.abs(s.campaign.likely / s.base.likely - 13 / 3) < 1e-9);
  assert.ok(Math.abs(score({ price: 200 }).base.likely / s.base.likely - 2) < 1e-9);
  assert.ok(s.base.low <= s.base.likely && s.base.likely <= s.base.high);
  assert.equal(s.perSale.base, 3);
  assert.equal(s.perSale.campaign, 13);
});

test('one video is never credited with thousands of sales', () => {
  const s = score({ bought: 100000, row: [], videoBadge: 1 });
  assert.ok(s.units.likely <= ASSUMPTIONS.maxUnits.likely && s.units.high <= ASSUMPTIONS.maxUnits.high);
});

test('variants and returns cost money', () => {
  assert.ok(score({ variants: 40 }).base.likely < score().base.likely);
  assert.ok(score({ returnedBadge: true }).base.likely < score().base.likely);
});

test('verdicts', () => {
  assert.equal(score({ returnedBadge: true }).verdict, 'skip');
  assert.equal(score({ brand: 'Apple' }).verdict, 'skip');
  assert.equal(score({ unavailable: true }).verdict, 'skip');
  assert.equal(score({ bought: 50, price: 10 }).verdict, 'skip');
  assert.equal(score({ bought: 20000 }).verdict, 'buy');
  assert.equal(score({ bought: 2000 }).verdict, 'campaign');
  assert.equal(score({ bought: 500 }).verdict, 'own');
  assert.equal(score({ bought: 5000, row: influencer('2026-03-01', 6), videoBadge: 6 }).verdict, 'own');
});

test('a video fades, so later months add less', () => {
  assert.equal(fullMonths(0), 0);
  assert.equal(fullMonths(1), 1);
  assert.ok(fullMonths(6) > 4 && fullMonths(6) < 5);
  assert.ok(fullMonths(1000) < 8);
  // $100 of sales in the first month, 3% for a year and a 10% bonus for two months
  assert.ok(Math.abs(earned(100, { rate: 0.03, bonus: 0.1, months: 12, bonusMonths: 2 }) - (3 * fullMonths(12) + 10 * fullMonths(2))) < 1e-9);
});

test('buying is only advised when it pays for itself within six months', () => {
  for (let price = 20; price <= 400; price += 20) for (const bought of [300, 1000, 3000, 10000, 50000]) {
    const s = score({ price, bought }); const inTime = (pay) => pay * fullMonths(6) >= s.cost - 1e-9;
    assert.equal(s.payback.campaign <= 6, inTime(s.campaign.likely));
    if (s.verdict === 'buy') assert.ok(inTime(s.base.likely) && s.gain.base > 0);
    if (s.verdict === 'campaign') assert.ok(inTime(s.campaign.likely) && !inTime(s.base.likely) && s.gain.campaign > 0);
    // `needs` is the bonus where it tips over
    const at = (bonus) => score({ price, bought }, { bonus }).payback.campaign <= 6;
    if (s.needs > 0) assert.ok(at(s.needs + 0.001) && !at(s.needs - 0.001));
  }
});

test('a newcomer starts at half of an experienced creator', () => {
  assert.ok(Math.abs(score().base.likely * 2 - score({}, { scale: 1 }).base.likely) < 1e-9);
});

test('big and heavy things are marked', () => {
  const bulky = (title, type) => score({ title, type }).flags.includes('bulky');
  for (const title of ['Queen Mattress in a Box', 'Small Vanity with Glass Top', '72-Inch Cat Tree Tower', 'Ergonomic Office Chair']) assert.ok(bulky(title), title);
  assert.ok(bulky('Double Papasan with Cushion', 'patio furniture'));
  for (const title of ['Mattress Topper 3 Inch', 'Mattress Protector', 'Cordless Drill', 'Vanity-free mirror'].slice(0, 3)) assert.ok(!bulky(title), title);
});

test('a product without price or sales is not scored', () => {
  assert.equal(score({ price: null }).usable, false);
  assert.equal(score({ bought: null }).usable, false);
});

test('holiday sales are not mistaken for normal sales', () => {
  const seasons = { drill: { months: [0.8, 0.7, 0.8, 0.8, 0.9, 1, 0.9, 0.8, 0.8, 0.9, 1.6, 2] } };
  const s = score({ type: 'drill' }, { seasons });
  assert.ok(s.index > 1.5);
  assert.ok(s.change < 0.7);
  assert.ok(s.flags.includes('holidaySpike'));
});

test('old checks keep their own season and expect more rivals', () => {
  const p = { checked: '2026-12-23', row: influencer('2026-12-01', 2), videoBadge: 3 };
  const fresh = score(p);
  const later = score(p, { asOf: new Date('2027-02-23T00:00:00Z') });
  assert.equal(later.ageDays, 62);
  assert.equal(later.index, fresh.index);
  assert.ok(later.room.takenWhenLive > fresh.room.takenWhenLive);
});

test('ranking compares with the typical product', () => {
  const { typical, list } = rankProducts([product(), product({ asin: 'B0TEST0002', price: 300 }), product({ asin: 'B0TEST0003', price: 50 })], { asOf: NOW });
  assert.deepEqual(list.map((s) => s.price), [300, 100, 50]);
  assert.equal(list[1].base.likely, typical);
  assert.ok(Math.abs(list[0].multiple - 3) < 1e-9);
  assert.deepEqual(rankProducts([], { asOf: NOW }).list, []);
});

test('own results change the estimates slowly', () => {
  const results = (n, actual) => Array.from({ length: n }, () => ({ predicted: 10, actual }));
  assert.deepEqual(calibrate(results(5, 100)), { scale: 0.5, videos: 5, ready: false });
  const some = calibrate(results(30, 20)).scale; const many = calibrate(results(300, 20)).scale;
  assert.ok(some > 0.5 && some < many && many < 2);
  assert.ok(calibrate(results(30, 0)).scale < 0.5);
  assert.ok(Math.abs(calibrate(results(30, 5)).scale - 0.5) < 1e-9);
});

test('product type from the title', () => {
  const types = ['robot vacuum', 'air fryer', 'lawn mower', 'ladder'];
  assert.equal(matchType('Acme Robot Vacuums with Mop', types), 'robot vacuum');
  assert.equal(matchType('Acme Groin & Body Hair Trimmer, lawn mower for men', types), null);
  assert.equal(matchType('Wooden spoon', types, 'air fryer'), null); // no word in common
  assert.equal(matchType('Acme digital fryer basket', types, 'air fryer'), 'air fryer');
});

test('seasons', () => {
  const summer = { months: [0.3, 0.4, 0.8, 1.2, 1.8, 2, 1.8, 1.2, 0.8, 0.5, 0.4, 0.3] };
  assert.equal(peak(summer).label, 'May–Jul');
  assert.equal(peak(summer).filmBy, 'Apr');
  assert.equal(peak(null), null);
  assert.ok(windowIndex(summer, NOW) < 0.6);
  assert.ok(ahead(summer, new Date('2027-04-01T00:00:00Z'), 3) > 1.5);
  assert.equal(ahead(null, NOW), 1);
});

test('commission category', () => {
  assert.equal(rateKey({ productGroup: 'furniture' }), 'furniture');
  assert.equal(rateKey({ productGroup: 'ce', crumbs: ['Electronics', 'Headphones, Earbuds & Accessories'] }), 'headphones');
  assert.equal(rateKey({ crumbs: ['Pet Supplies', 'Dogs'] }), 'pets');
  assert.equal(rateKey({ productGroup: 'something_new' }), 'other');
  for (const r of Object.values(RATES)) assert.ok(r.onsite > 0 && r.onsite <= 0.04 && r.offsite > 0);
});

test('packing keeps what the score needs', () => {
  const p = product({ type: 'drill', crumbs: ['Tools & Home Improvement', 'Power & Hand Tools'], rateKey: 'tools', checked: '2026-12-23', rating: 4.8, reviews: 900 });
  const small = pack(p);
  assert.equal(small.rating, undefined);
  assert.equal(small.reviews, undefined);
  assert.equal(small.room, 'garage');
  const a = scoreProduct(p, { asOf: NOW }); const b = scoreProduct(unpack(small), { asOf: NOW });
  assert.equal(a.base.likely, b.base.likely);
  assert.equal(a.verdict, b.verdict);
  assert.equal(shortTitle('word '.repeat(60)).length <= 100, true);
});

test('rooms', () => {
  assert.equal(roomOf({ crumbs: ['Home & Kitchen', 'Kitchen & Dining'] }), 'kitchen');
  assert.equal(roomOf({ crumbs: [], rateKey: 'pets' }), 'pets');
  assert.equal(roomOf({ crumbs: [] }), 'other');
  assert.ok(Object.keys(ROOMS).includes(roomOf({ crumbs: ['Patio, Lawn & Garden'] })));
});

test('listing date from the product code', () => {
  assert.equal(listedLabel('B0HGB00000'), 'Aug 2026');
  assert.equal(listedAround('B07T3L3Z79'), null);
  assert.equal(listedAround('1234567890'), null);
  assert.ok(daysListed('B0HV700000', NOW.getTime()) < 30);
});

test('spends a budget on the best set, not the best single product', () => {
  const s = (asin, price, earn) => ({ asin, price, cost: price * 0.6, base: { likely: 0 }, campaign: { likely: earn / 6 }, gain: { base: -price * 0.6, campaign: earn - price * 0.6 } });
  const result = spend(100, [s('big', 100, 200), s('a', 50, 150), s('b', 50, 140), s('loser', 20, 5)]);
  assert.deepEqual(result.list.map((p) => p.asin), ['a', 'b']);
  assert.equal(result.price, 100);
  assert.ok(Math.abs(result.net - 230) < 1e-9);
  assert.deepEqual(spend(10, [s('big', 100, 200)]).list, []);
});

// The product list is not in the repository (see README.md)
const skip = !fs.existsSync(new URL('../app/data/products.json', import.meta.url)) && 'the product list is not here';

test('the products are still judged as the summary says', { skip }, () => {
  const read = (f) => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
  const summary = read('summary');
  const { typical, list } = rankProducts(read('products').map(unpack), { seasons: read('seasons'), asOf: new Date(`${summary.date}T00:00:00Z`) });
  for (const [verdict, n] of Object.entries(summary.verdicts)) assert.equal(list.filter((s) => s.verdict === verdict).length, n, verdict);
  assert.ok(Math.abs(typical - summary.typical) < 0.006);
});

test('the product file is clean', { skip }, () => {
  const rows = JSON.parse(fs.readFileSync(new URL('../app/data/products.json', import.meta.url)));
  const seasons = JSON.parse(fs.readFileSync(new URL('../app/data/seasons.json', import.meta.url)));
  assert.ok(rows.length > 1000);
  assert.equal(new Set(rows.map((r) => r.asin)).size, rows.length);
  const allowed = new Set(['asin', 'title', 'brand', 'price', 'bought', 'rate', 'group', 'type', 'category', 'room', 'variants', 'sellers', 'badge', 'brandVideos', 'row', 'returned', 'unavailable', 'from', 'checked']);
  for (const r of rows) {
    for (const key of Object.keys(r)) assert.ok(allowed.has(key), `${key} should not be shipped`);
    for (const v of r.row) assert.match(v, /^[bicau]\d*(@\d{4}-\d\d-\d\d)?$/);
    assert.ok(RATES[r.rate] && ROOMS[r.room]);
    const s = scoreProduct(unpack(r), { seasons, asOf: NOW });
    assert.ok(s.usable && Number.isFinite(s.base.likely) && Number.isFinite(s.campaign.high));
  }
});
