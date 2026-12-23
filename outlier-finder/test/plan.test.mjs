import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast, pace, paceToReach, lifetime, LEVELS, FADE } from '../engine/plan.js';
import { parseCampaigns, scoreCampaign, rankCampaigns, daysNeeded, readDate, findAsins, beats } from '../engine/campaigns.js';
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

test('the pace for a goal gets there within three years, and one video fewer doesn’t', () => {
  const input = { boughtPerWeek: 1, costEach: 40 };
  for (const level of Object.keys(LEVELS)) {
    const n = paceToReach(30000, input, level);
    assert.ok(forecast({ ...input, videosPerWeek: n }, level).reached[30000] <= 36);
    assert.equal(forecast({ ...input, videosPerWeek: n - 1 }, level).reached[30000], null);
  }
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
  assert.deepEqual(parseCampaigns(null), []);
});

test('reads the details page of a campaign, with the link above or below it', () => {
  const details = (rate, left, ends) => `Commission rate\n${rate}\nCampaign Budget\n$50,000.00\nBudget Remaining\n${left}\nStart date\nDec 1, 2026\nEnd date\n${ends}`;
  const want = [
    { asin: 'B0TEST0001', bonus: 0.1, ends: '2027-03-31', budgetLeft: 120, slotsLeft: null, emptyOn: '2026-12-23' },
    { asin: 'B0TEST0002', bonus: 0.2, ends: '2027-07-01', budgetLeft: 900.5, slotsLeft: null, emptyOn: '2026-12-23' },
  ];
  const one = details('10%', '$120.00', 'Mar 31, 2027'); const two = details('20%', '$900.50', 'Jul 1, 2027');
  assert.deepEqual(parseCampaigns(`B0TEST0001\n${one}\nB0TEST0002\n${two}`, { asOf: NOW }), want);
  assert.deepEqual(parseCampaigns(`${one}\nhttps://www.amazon.com/dp/B0TEST0001\n${two}\nhttps://www.amazon.com/dp/B0TEST0002`, { asOf: NOW }), want);
  assert.equal(parseCampaigns(`B0TEST0001 ${one.replaceAll('\n', ' ')}`)[0].budgetLeft, 120);
});

test('a campaign with several products gives each of them its details', () => {
  const link = (n) => `https://www.amazon.com/Acme-Washer/dp/B0TEST000${n}/ref=sr_1_1?keywords=10%25+off`; const details = 'Commission rate: 10%\nRemaining budget: $4,589.45\nDates: 12/19/26 - 3/31/27';
  const want = [1, 2, 3].map((n) => ({ asin: `B0TEST000${n}`, bonus: 0.1, ends: '2027-03-31', budgetLeft: 4589.45, slotsLeft: null }));
  const links = [1, 2, 3].map(link).join('\n');
  assert.deepEqual(parseCampaigns(`${links}\n${details}`), want);
  assert.deepEqual(parseCampaigns(`${details}\n${links}`), want);
  assert.deepEqual(parseCampaigns(`${details}\n${links}\nCommission rate: 25%\n${link(4)}`).map((c) => c.bonus), [0.1, 0.1, 0.1, 0.25]);
  // A list with one product a line: the first has no details, and it doesn't borrow any
  assert.deepEqual(parseCampaigns('B0TEST0001\nB0TEST0002 12% ends Mar 31, 2027').map((c) => c.bonus), [null, 0.12]);
  assert.deepEqual(parseCampaigns('https://www.amazon.com/dp/B0TEST0001,15%,2027-03-31')[0].bonus, 0.15);
});

test('a discount or the share of taken places isn’t the bonus', () => {
  assert.equal(parseCampaigns('B0TEST0001 40% off, commission rate 12%, 93% full, 746/800')[0].bonus, 0.12);
  assert.equal(parseCampaigns('B0TEST0001 15% bonus, 93% claimed')[0].bonus, 0.15);
  assert.equal(parseCampaigns('B0TEST0001 93% full')[0].bonus, null);
  assert.equal(parseCampaigns('B0TEST0001 12% ends Mar 1, 2027 Total budget $50,000 Budget remaining: 2%')[0].bonus, 0.12);
  assert.equal(parseCampaigns('B0TEST0001\nBudget remaining\n45%')[0].bonus, null);
  assert.equal(parseCampaigns('B0TEST0001 12% Remaining budget $1.2M until 3/31/2027')[0].bonus, 0.12);
  assert.equal(parseCampaigns('B0TEST0001 No limit on the budget, 15% bonus, 40% used')[0].bonus, 0.15);
  assert.equal(parseCampaigns('B0TEST0001 746/800 places')[0].slotsLeft, 54);
});

test('reads rows from a spreadsheet by their headings', () => {
  assert.deepEqual(parseCampaigns('Campaign\tASIN\tCommission rate\tEnd date\tBudget left\nA\tB0TEST0001\t12\t3/31/2027\t$4.2k\nB\tB0TEST0002\t15%\t2/28/2027\t300'), [
    { asin: 'B0TEST0001', bonus: 0.12, ends: '2027-03-31', budgetLeft: 4200, slotsLeft: null },
    { asin: 'B0TEST0002', bonus: 0.15, ends: '2027-02-28', budgetLeft: 300, slotsLeft: null },
  ]);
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

test('campaigns pasted as one line keep their own numbers', () => {
  const [A, B, C] = ['B0H5YWS7J9', 'B0HQNVX92R', 'B0HH8QPMVC']; const page = (c) => `https://www.amazon.com/dp/${c}/ref=sr_1_3?keywords=27%22`;
  const read = (text) => parseCampaigns(text).map((c) => [c.asin, c.bonus, c.ends, c.budgetLeft]);
  const wanted = [[A, 0.12, '2027-03-01', null], [B, 0.15, '2027-05-01', null]];
  assert.deepEqual(read(`${A} 12% ends Mar 1, 2027 ${B} 15% ends May 1, 2027`), wanted);
  assert.deepEqual(read(`${page(A)} 12% ends Mar 1, 2027 ${page(B)} 15% ends May 1, 2027`), wanted);
  assert.deepEqual(read(`12% ends Mar 1, 2027 ${A} 15% ends May 1, 2027 ${B}`), wanted);
  assert.deepEqual(read(`Acme hose ${A} ${page(A)} 12% ends Mar 1, 2027 Beta grill ${B} 15% ends May 1, 2027`), wanted);
  assert.deepEqual(read(`${A} 12% 3/1/2027 Budget left $900 ${B} 15% 5/1/2027 Budget left $80 ${C} 20% 6/1/2027 Budget left $3,000`), [[A, 0.12, '2027-03-01', 900], [B, 0.15, '2027-05-01', 80], [C, 0.2, '2027-06-01', 3000]]);
  assert.deepEqual(read(`${A} ${B} 12% ends Mar 1, 2027, now 15% off`), [[A, 0.12, '2027-03-01', null], [B, 0.12, '2027-03-01', null]], 'one campaign for two products stays one');
});

test('a campaign never gets the details of another one', () => {
  const [A, B, C] = ['B0H5YWS7J9', 'B0HH8QPMVC', 'B0H4LFRLMK']; const page = (c) => `https://www.amazon.com/dp/${c}`;
  const details = (rate, ends, left) => `Commission rate: ${rate}%\nRemaining budget: $${left}\nDates: 12/19/26 - ${ends}`;
  const read = (...lines) => { const list = parseCampaigns(lines.join('\n'), { asOf: NOW }); return [list.map((c) => [c.asin, c.bonus, c.ends, c.budgetLeft]), list.missed || 0]; };
  // The last link is a short one without a product code
  assert.deepEqual(read(details(10, '1/31/27', '30,000'), page(A), details(10, '6/30/27', '100.00'), page(B), details(25, '9/30/27', '48,000'), 'https://amzn.to/4kGx2Qp'),
    [[[A, 0.1, '2027-01-31', 30000], [B, 0.1, '2027-06-30', 100]], 1]);
  // The second one has only its name
  assert.deepEqual(read(page(A), details(20, '6/30/27', '9,000'), 'Acme bed frame', page(C)), [[[A, 0.2, '2027-06-30', 9000], [C, null, null, null]], 0]);
});

test('titles, briefs and other columns don’t change the rate or the end', () => {
  const read = (...lines) => parseCampaigns(['https://www.amazon.com/dp/B0TEST0001', ...lines].join('\n'), { asOf: NOW })[0];
  const page = ['20% Commission on Acme Washers', 'Start date', 'Dec 17, 2026', 'End date', 'Jan 31, 2027', 'Commission rate', '10%', 'Campaign budget', '$19,000.00'];
  assert.equal(read(...page).bonus, 0.1);
  const repeated = read(...page, 'Budget remaining', '$17,500.00', 'We love creators! You will earn a commission rate of 10% on every sale. Please post before Jan 15, 2028.');
  assert.deepEqual([repeated.bonus, repeated.ends, repeated.budgetLeft], [0.1, '2027-01-31', 17500]);
  assert.equal(read('Bonus 12%, conversion rate 5%, ends Jan 31, 2027').bonus, 0.12);
  const brief = read(...page, 'Our top creators get an extra bonus of 30%. Please keep your video online until December 31, 2027.');
  assert.deepEqual([brief.bonus, brief.ends], [0.1, '2027-01-31']);
  assert.deepEqual(parseCampaigns('ASIN\tCommission rate\tConversion rate\nB0TEST0001\t10%\t17%\nB0TEST0002\t10%\t22%', { asOf: NOW }).map((c) => c.bonus), [0.1, 0.1]);
});

test('a product in two campaigns keeps the one that still pays', () => {
  const [low, high] = ['Commission rate 10% End date Jun 30, 2027 Budget remaining $37,411.30', 'Commission rate 20% End date Jun 30, 2027 Budget remaining $14.00'];
  for (const [a, b] of [[low, high], [high, low]]) assert.equal(parseCampaigns(`B0TEST0001 ${a}\nB0TEST0001 ${b}`, { asOf: NOW })[0].bonus, 0.1);
  assert.equal(beats({ bonus: 0.1 }, { bonus: 0.2, ends: '2026-12-18' }, '2026-12-23'), true);
  assert.equal(beats({ bonus: 0.1 }, { bonus: 0.2, ends: '2027-12-18' }, '2026-12-23'), false);
});

test('only what is left of the budget counts, not the total, a date or a percentage', () => {
  const left = (text) => parseCampaigns(`https://www.amazon.com/dp/B0TEST0001\nCommission rate 12%\n${text}`)[0].budgetLeft;
  for (const [text, want] of [
    ['Budget Remaining\n$120.00', 120], ['Campaign Budget $50,000.00 Budget Remaining $12.40', 12.4], ['Total budget $50,000 Remaining $120', 120], ['Budget: $4,200 of $5,000 left', 4200], ['Remaining budget: $4.2k', 4200], ['Budget $300', 300],
    ['Budget\n$50,000.00', null], ['Budget still available\nEnds Mar 31', null], ['Total budget $50,000 Budget remaining: 2%', null], ['12 spots left $50,000 budget', null], ['No limit on the budget, 3 places left', null],
  ]) assert.equal(left(text), want, text);
});

test('buying needs a campaign that runs long enough', () => {
  const day = (n) => new Date(NOW.getTime() + (n - 1) * 86400000).toLocaleDateString('en-CA'); // 2027-03-31, and today counts
  for (const bonus of [0.1, 0.15, 0.2]) {
    const n = daysNeeded(product, bonus);
    assert.equal(campaign({ bonus, ends: day(n) }).verdict, 'buy');
    const short = campaign({ bonus, ends: day(n - 1) });
    assert.equal(short.verdict, 'accept');
    assert.match(short.reasons.join(' '), new RegExp(`${n} more days`));
    assert.ok(campaign({ bonus, ends: day(n) }).profit > 0);
  }
  assert.ok(daysNeeded(product, 0.2) < daysNeeded(product, 0.1));
  assert.equal(daysNeeded(product, 0.001), null);
  assert.equal(campaign({ ends: null }).verdict, 'check', 'no end date, no purchase');
});

test('no purchase for a bonus that starts too late or whose budget won’t last', () => {
  assert.equal(campaign().verdict, 'buy');
  const late = campaign({ starts: '2027-06-01' });
  assert.equal(late.verdict, 'accept');
  assert.ok(late.paidDays <= 30 && late.earn.likely < campaign().earn.likely);
  assert.match(campaign({ budgetLeft: 900 }).reasons.join(' '), /Little of its budget is left/);
  // $3,520 of $5,000 used in 13 days
  const [fast] = parseCampaigns('B0TEST0001 Start date Dec 10, 2026 End date Jun 30, 2027 Commission rate 12% Campaign budget $5,000.00 Budget remaining $1,480.00', { asOf: NOW });
  assert.equal(fast.emptyOn, '2026-12-29');
  assert.equal(campaign(fast).verdict, 'accept');
  assert.match(campaign(fast).reasons.join(' '), /At this pace its budget lasts about 7 more days/);
  const [slow] = parseCampaigns('B0TEST0001 Start date Oct 20, 2026 End date Jun 30, 2027 Commission rate 12% Campaign budget $50,000.00 Budget remaining $37,411.30', { asOf: NOW });
  assert.equal(campaign(slow).verdict, 'buy');
});

test('a campaign that doesn’t pay for the product may still be one to ask for it', () => {
  const six = Array.from({ length: 6 }, () => ({ maker: 'influencer', seconds: 60, uploaded: '2026-03-01' }));
  const judge = (over = {}, terms = {}) => scoreCampaign({ asin: 'B0TEST0001', bonus: 0.1, ends: '2027-12-01', ...terms }, scoreProduct({ asin: 'B0TEST0001', title: 'Acme washer', price: 250, bought: 1000, productGroup: 'home', variants: 1, videoBadge: 2, brandVideos: 1, row: [], ...over }, { asOf: NOW }), { asOf: NOW });
  const c = judge();
  assert.equal(c.verdict, 'accept'); assert.equal(c.ask, true); assert.ok(c.value >= 20);
  assert.equal(judge({}, { bonus: 0.5 }).verdict, 'buy'); assert.equal(judge({}, { bonus: 0.5 }).ask, true, 'worth buying, but free is better');
  assert.ok(!judge({}, { own: true }).ask, 'you have it');
  const small = { price: 70, bought: 500 }; const better = judge(small, { bonus: 0.2 });
  assert.ok(!judge(small).ask); assert.equal(better.verdict, 'accept'); assert.equal(better.ask, true, 'a better campaign makes it worth asking');
  assert.ok(!judge({ row: six, videoBadge: 7 }).ask, 'no free spot');
  assert.ok(!judge({ price: 15, bought: 100 }).ask, 'too little money');
  assert.ok(!judge({}, { budgetLeft: 100 }).ask, 'no budget left');
  assert.ok(!judge({ price: 80, bought: 1000 }, { ends: '2027-01-05' }).ask, 'it ends before a video could be live');
});

test('a used or discounted product is judged by what it really costs', () => {
  const washer = scoreProduct({ asin: 'B0TEST0001', title: 'Acme washer', price: 250, bought: 1000, productGroup: 'home', variants: 1, videoBadge: 2, brandVideos: 1, row: [] }, { asOf: NOW });
  const judge = (terms) => scoreCampaign({ asin: 'B0TEST0001', bonus: 0.1, ends: '2027-12-01', ...terms }, washer, { asOf: NOW });
  const full = judge({}); const used = judge({ myCost: 30 });
  assert.equal(full.verdict, 'accept'); assert.equal(full.cost, washer.cost);
  assert.equal(used.verdict, 'buy'); assert.equal(used.cost, 30); assert.ok(Math.abs(used.profit - (used.earn.likely - 30)) < 1e-9);
  assert.ok(used.salesToCover < full.salesToCover); assert.ok(used.needed > 0 && full.needed == null);
  assert.equal(judge({ myCost: 30, own: true }).cost, 0);
  assert.match(used.reasons.join(' '), /ask the brand for a free one first\. Before you order/);
});

test('no purchase without a free spot, or when something speaks against it', () => {
  const six = Array.from({ length: 6 }, () => ({ maker: 'influencer', seconds: 60, uploaded: '2026-03-01' }));
  const judge = (over) => scoreCampaign({ asin: 'B0TEST0001', bonus: 0.3, ends: '2027-12-01' }, scoreProduct({ asin: 'B0TEST0001', title: 'Acme washer', price: 100, bought: 8000, productGroup: 'home', variants: 1, videoBadge: 2, brandVideos: 1, row: six.slice(0, 1), ...over }, { asOf: NOW }), { asOf: NOW });
  assert.equal(judge({}).verdict, 'buy');
  assert.equal(judge({ row: six, videoBadge: 7 }).verdict, 'accept');
  assert.equal(judge({ dontBuy: 'woot' }).verdict, 'accept');
  assert.match(judge({ dontBuy: 'woot' }).reasons.join(' '), /Woot/);
  assert.match(judge({}).reasons.join(' '), /there’s budget left, a creator spot is still free and “Sold by” names the seller who runs the campaign/);
  assert.equal(judge({ unavailable: true }).verdict, 'accept');
  assert.equal(judge({ returnedBadge: true }).verdict, 'skip');
  assert.equal(judge({ brand: 'Apple' }).verdict, 'skip');
});

test('a video you already have needs no purchase and earns sooner', () => {
  for (const [step, wait] of [['film', 21], ['ordered', 28], ['filmed', 18], ['uploaded', 16], ['live', 0]]) {
    const c = campaign({ step, own: step === 'film' });
    assert.equal(c.wait, wait, step); assert.equal(c.cost, 0);
    assert.equal(c.verdict, step === 'film' || step === 'ordered' ? 'film' : 'join');
  }
  assert.ok(campaign({ step: 'live' }).earn.likely > campaign({ step: 'ordered' }).earn.likely);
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
