import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast, pace, lifetime, LEVELS, FADE } from '../engine/plan.js';
import { parseCampaigns, scoreCampaign, rankCampaigns, readDate, findAsins } from '../engine/campaigns.js';
import { scoreProduct } from '../engine/score.js';

const NOW = new Date('2026-12-23T12:00:00');

test('a forecast grows, then levels off', () => {
  const f = forecast({ videosPerWeek: 10, months: 60 }, 'typical');
  const year = (n) => f.rows.slice((n - 1) * 12, n * 12).reduce((t, r) => t + r.profit, 0) / 12;
  assert.ok(year(2) > year(1));
  assert.ok(Math.abs(year(5) / year(4) - 1) < 0.02);
  // Where it settles is uploads a month times what a video earns over its life
  assert.ok(Math.abs(year(5) / (f.uploads * lifetime('typical')) - 1) < 0.1);
});

test('no campaign money before you can join campaigns', () => {
  const f = forecast({ campaignsFrom: 6 }, 'strong');
  assert.ok(f.rows.slice(0, 5).every((r) => r.campaigns === 0));
  assert.ok(f.rows[5].campaigns > 0);
  assert.ok(forecast({ campaignsFrom: 99 }, 'strong').rows.every((r) => r.campaigns === 0));
});

test('buying products costs money every month', () => {
  const free = forecast({ videosPerWeek: 5 }); const paid = forecast({ videosPerWeek: 5, boughtPerWeek: 2, costEach: 50 });
  assert.ok(Math.abs(free.rows[0].profit - paid.rows[0].profit - (2 * 52 / 12) * 50) < 1e-9);
  assert.equal(paid.reached[1000], null);
});

test('goals use an average, so one December does not count', () => {
  const f = forecast({ videosPerWeek: 20, months: 60 }, 'typical');
  assert.ok(f.rows.some((r) => r.profit > 1900));
  assert.equal(f.reached[5000], null);
});

test('pace is the inverse of the settled income', () => {
  for (const level of Object.keys(LEVELS)) assert.ok(Math.abs(pace(30000, level).perMonth * lifetime(level) - 30000) < 1e-6);
  assert.ok(pace(30000, 'typical').perWeek > pace(30000, 'best').perWeek);
  assert.ok(FADE > 0 && FADE < 1);
});

test('finds product codes in links and text', () => {
  assert.deepEqual(findAsins('https://www.amazon.com/Thing/dp/B0TEST0001/ref=x?th=1 and b0test0002'), ['B0TEST0001', 'B0TEST0002']);
  assert.deepEqual(findAsins('amazon.com/gp/product/1234567890?x'), ['1234567890']);
  assert.deepEqual(findAsins('B0TEST0001 B0TEST0001'), ['B0TEST0001']);
  assert.deepEqual(findAsins('nothing, BOLD WORDS, B0SHORT'), []);
  assert.deepEqual(findAsins(null), []);
});

test('reads dates in the usual formats', () => {
  assert.equal(readDate('ends Mar 31, 2027'), '2027-03-31');
  assert.equal(readDate('March 3rd, 2027'), '2027-03-03');
  assert.equal(readDate('3/5/27'), '2027-03-05');
  assert.equal(readDate('2027-3-5'), '2027-03-05');
  assert.equal(readDate('45/45/2027'), null);
  assert.equal(readDate('soon'), null);
});

test('reads campaigns from pasted text', () => {
  const list = parseCampaigns(`Name\tASIN\tRate
Washer\tB0TEST0001\t12%\tJan 5, 2027\tMar 31, 2027\tBudget: $4,200\t640 of 800 slots
https://www.amazon.com/dp/B0TEST0002 15%
ends 6/30/2027, budget left $300
B0TEST0001 10% ends 2027-08-01`);
  assert.deepEqual(list, [
    { asin: 'B0TEST0001', bonus: 0.12, ends: '2027-03-31', budgetLeft: 4200, slotsLeft: 160 },
    { asin: 'B0TEST0002', bonus: 0.15, ends: '2027-06-30', budgetLeft: 300, slotsLeft: null },
  ]);
  assert.deepEqual(parseCampaigns('hello'), []);
});

const product = scoreProduct({
  asin: 'B0TEST0001', title: 'Acme washer', price: 100, bought: 3000, productGroup: 'home', variants: 1, videoBadge: 2, brandVideos: 1,
  row: [{ maker: 'influencer', seconds: 60, uploaded: '2026-03-01' }],
}, { asOf: NOW });
const campaign = (over) => scoreCampaign({ asin: 'B0TEST0001', bonus: 0.12, ends: '2027-06-30', budgetLeft: 4000, slotsLeft: 100, own: false, ...over }, product, { asOf: NOW });

test('a good campaign on a product with room is worth buying for', () => {
  const c = campaign();
  assert.equal(c.verdict, 'buy');
  assert.equal(c.days, 190);
  assert.equal(c.paidDays, 162);
  assert.ok(c.profit > 0);
  assert.ok(c.salesToCover >= 1);
});

test('the bonus only counts while it lasts', () => {
  assert.ok(campaign({ ends: '2027-02-28' }).earn.likely < campaign().earn.likely);
  assert.equal(campaign({ ends: '2027-01-05' }).paidDays, 0);
  assert.notEqual(campaign({ ends: '2027-01-05' }).verdict, 'buy');
  assert.equal(campaign({ ends: '2026-12-01' }).verdict, 'skip');
});

test('empty budgets and full campaigns are skipped', () => {
  assert.equal(campaign({ budgetLeft: 120 }).verdict, 'skip');
  assert.equal(campaign({ slotsLeft: 0 }).verdict, 'skip');
});

test('owned products cost nothing', () => {
  const c = campaign({ own: true });
  assert.equal(c.verdict, 'film');
  assert.equal(c.cost, 0);
  assert.equal(c.profit, c.earn.likely);
});

test('unknown products and missing rates are marked, not guessed', () => {
  assert.equal(scoreCampaign({ asin: 'B0TEST0009', bonus: 0.1, ends: null }, null, { asOf: NOW }).verdict, 'check');
  assert.equal(campaign({ bonus: null }).verdict, 'check');
});

test('best campaigns first, skips last', () => {
  const list = rankCampaigns([campaign({ slotsLeft: 0 }), campaign({ bonus: 0.1 }), campaign({ bonus: 0.2 })]);
  assert.deepEqual(list.map((c) => c.bonus), [0.2, 0.1, 0.12]);
});
