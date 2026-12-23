// Opens the app in a real browser with a pretend claude.ai around it: a database, a Firecrawl
// connection and file downloads. Skipped without Playwright or without the product list (see README.md).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let chromium = null;
for (const from of [import.meta.url, '/usr/lib/node_modules/', '/usr/local/lib/node_modules/']) {
  try { chromium ||= createRequire(from)('playwright').chromium; } catch { /* not there */ }
}
const skip = !chromium ? 'Playwright is not installed'
  : !fs.existsSync(path.join(ROOT, 'app/data/products.json')) && 'the product list is not here';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

let server; let browser; let base;
test.before(async () => {
  if (skip) return;
  server = http.createServer((q, r) => {
    const file = path.join(ROOT, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html'));
    fs.readFile(file, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' }); r.end(e ? '' : d); });
  });
  await new Promise((ok) => { server.listen(0, ok); });
  base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

// Runs inside the page, before the app
function pretend({ stored = {}, mode = 'cloud', fail = null, broken = null, delay = 0, pages = {} }) {
  const data = {}; for (const [k, v] of Object.entries(stored)) data[k] = { ...v };
  const watchers = []; window.calls = []; window.saved = []; window.db = data;
  const send = (name) => { for (const w of watchers) if (w.name === name) w.next({ docs: Object.entries(data[name] || {}).map(([id, d]) => ({ id, data: () => Object.freeze(structuredClone(d)) })), metadata: { fromCache: false } }); };
  const db = {
    collection: (name) => ({ onSnapshot(next) { watchers.push({ name, next }); setTimeout(() => send(name), delay); return () => {}; } }),
    doc: (p) => { const [name, id] = p.split('/'); return {
      async set(v) { if (broken) throw Object.assign(new Error('no'), { code: broken }); if (!/^[\w\-.~:@+]+$/.test(id)) throw Object.assign(new Error('bad id'), { code: 'invalid_argument' }); JSON.stringify(v, (k, x) => { if (x === undefined) throw new Error(`undefined at ${k}`); return x; }); (data[name] ||= {})[id] = structuredClone(v); send(name); },
      async delete() { delete data[name]?.[id]; send(name); } }; },
  };
  const page = (asin) => ({
    title: `Acme Test Grill ${asin}`, brand: 'Visit the Acme Store', price: asin.endsWith('3') ? '£99.00' : '$199.00', bought: '2K+ bought in past month', badge: '2 VIDEOS',
    row: JSON.stringify([{ aciContentId: 'amzn1.vse.video.1', creatorType: 'Influencer', publicName: '<img src=x onerror=window.hacked=1>', formattedDuration: '1:00', videoAge: 'Mar 1, 2026' }]),
    group: 'gl_lawn_and_garden', crumbs: ['Patio, Lawn & Garden', 'Grills'], variants: [], returned: null, availability: 'In Stock',
  });
  const answer = (x) => ({ content: [{ type: 'text', text: JSON.stringify(x) }] });
  const mcp = { async callTool(srv, tool, input) {
    window.calls.push({ srv, tool, input });
    if (fail) throw Object.assign(new Error('no'), { code: fail, retryable: false });
    if (tool === 'firecrawl_scrape') { const asin = /dp\/(\w{10})/.exec(input.url)[1]; if (pages[asin]) return answer({ parsed: pages[asin] }); if (asin.endsWith('9')) throw Object.assign(new Error('x'), { code: 'tool_error' }); return answer(asin.endsWith('8') ? { parsed: { title: null } } : { parsed: page(asin) }); }
    const cap = input.calls[0].capability;
    const results = Array.from({ length: 12 }, (_, i) => ({ asin: `B0TESTNEW${i % 10}`.slice(0, 10), title: i < 9 ? `Grill ${i}` : null, rank: i + 1, price: { amount: 100 + i, currency: 'USD' }, bought_past_month: cap.includes('search') ? '1K+' : undefined }));
    return answer({ data: { alexandria: [{ data: { results } }] } });
  } };
  const downloads = { async save(f) { window.saved.push(f); } };
  if (mode !== 'none') window.claude = { use: async (n) => ({ db: mode === 'cloud' ? db : null, mcp, downloads })[n] ?? null, hot: { data: {}, snapshot() {} } };
}

async function open(tab = 'picks', options = {}, width = 1240, scheme = 'light') {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  if (options.now) await page.clock.setFixedTime(options.now);
  await page.addInitScript(pretend, options);
  await page.goto(`${base}#${tab}`);
  await page.waitForSelector('.screen');
  return page;
}
const close = async (page) => { assert.deepEqual(page.problems, []); await page.context().close(); };

test('every screen opens at every width, with unique ids and no sideways scroll', { skip }, async () => {
  await Promise.all([360, 700, 1240].map(async (width) => {
    const page = await open('picks', {}, width, width === 700 ? 'dark' : 'light');
    for (const tab of ['picks', 'find', 'campaigns', 'videos', 'plan', 'guide']) {
      await page.click(`#nav a[href="#${tab}"]`);
      await page.waitForSelector(`.screen.${tab}`);
      for (const d of await page.$$('details:not([open]) > summary')) if (await d.isVisible()) await d.click();
      const r = await page.evaluate(() => {
        const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
        const small = [...document.querySelectorAll('main button, main select, main input, nav a')].filter((e) => e.offsetParent && e.type !== 'checkbox' && e.getBoundingClientRect().height < 31).map((e) => e.outerHTML.slice(0, 80));
        const bare = [...document.querySelectorAll('main input, main select, main textarea')].filter((e) => !e.labels?.length && !e.getAttribute('aria-label')).map((e) => e.outerHTML.slice(0, 80));
        return { wide: document.documentElement.scrollWidth - innerWidth, twice: ids.filter((x, i) => ids.indexOf(x) !== i), small, bare };
      });
      assert.deepEqual(r, { wide: 0, twice: [], small: [], bare: [] }, `${tab} at ${width}`);
    }
    await close(page);
  }));
});

test('choosing where you are changes the list and is remembered', { skip }, async () => {
  const page = await open();
  await page.click('#stage-start');
  assert.match(await page.textContent('h1'), /already own/);
  assert.match(await page.textContent('#picks-top'), /sign up for onsite commissions/);
  assert.equal(await page.inputValue('#pick-show'), 'own');
  assert.equal(await page.evaluate(() => window.db.prefs.main.stage), 'start');
  // Buying anything is too early until you can join campaigns
  await page.selectOption('#pick-show', 'worth');
  assert.equal(await page.$('#budget'), null);
  await page.click('#stage-campaigns');
  assert.equal(await page.inputValue('#pick-show'), 'worth');
  assert.ok(await page.isVisible('#budget'));
  assert.match(await page.textContent('#picks-top'), /At 10% most campaigns must still run for about \d months/);
  await close(page);
  const again = await open('picks', { stored: { prefs: { main: { stage: 'approved' } } }, delay: 50 });
  await again.waitForFunction(() => document.querySelector('#stage-approved').getAttribute('aria-pressed') === 'true');
  assert.equal(await again.inputValue('#pick-show'), 'own');
  await close(again);
});

test('choices made before the saved lists arrive are added to them', { skip }, async () => {
  const page = await open('picks', { stored: { prefs: { main: { stage: 'campaigns', hidden: ['B0TESTHIDE'], plan: { videosPerWeek: 7 } } } }, delay: 1500 });
  const first = await page.getAttribute('#picks-list .row', 'data-asin');
  await page.click('#picks-list .row .open');
  await page.click('text=Not for me');
  await page.click('#nav a[href="#plan"]');
  await page.fill('#plan-costEach', '45');
  await page.waitForFunction(() => window.db.prefs.main.plan.costEach === 45);
  const main = await page.evaluate(() => window.db.prefs.main);
  assert.deepEqual(main.hidden, ['B0TESTHIDE', first]);
  assert.equal(main.plan.videosPerWeek, 7);
  assert.equal(main.stage, 'campaigns');
  await close(page);
});

test('saving with the keyboard keeps your place', { skip }, async () => {
  const page = await open();
  await page.focus('#picks-list .row:nth-child(3) .save');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Saved');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#picks-list .row')].indexOf(document.activeElement.closest('.row'))), 2);
  await close(page);
});

test('the first step leads to your order history', { skip }, async () => {
  const page = await open();
  await page.click('#stage-start');
  await page.click('text=Check what you’ve bought on Amazon');
  await page.waitForFunction(() => document.activeElement?.id === 'order-file');
  const top = await page.evaluate(() => document.querySelector('#order-file').closest('.way').getBoundingClientRect().top);
  assert.ok(top >= 40 && top < 400, `section starts at ${top}`);
  await close(page);
});

test('a search looks beyond the list you are on', { skip }, async () => {
  const page = await open();
  await page.fill('#pick-q', 'mattress');
  const said = await page.textContent('.elsewhere');
  const n = parseInt(said, 10);
  assert.ok(n > 3 && /in the whole list match/.test(said), said);
  await page.click('.elsewhere button');
  assert.equal(await page.inputValue('#pick-show'), 'all');
  assert.equal(await page.inputValue('#pick-q'), 'mattress');
  assert.equal(parseInt(await page.textContent('#picks-list h2'), 10), n);
  await page.fill('#pick-q', 'no such thing');
  assert.match(await page.textContent('#picks-list'), /Nothing matches/);
  await close(page);
});

test('on a phone the search is in sight, knows plurals and leads on when nothing matches', { skip }, async () => {
  const page = await open('picks', { stored: { prefs: { main: { stage: 'start' } } } }, 390);
  assert.ok(await page.isVisible('#pick-q'));
  assert.equal(await page.isVisible('#pick-show'), false); // the filters are closed
  const found = async (q) => { await page.fill('#pick-q', q); return parseInt(await page.textContent('#picks-list h2'), 10); };
  assert.ok(await found('toaster') > 0);
  assert.equal(await found('toasters'), await found('toaster'));
  assert.ok(await found('mattresses') >= await found('mattress'));
  await found('no such thing');
  await page.click('text=Type it in yourself');
  await page.waitForSelector('#h-link:focus');
  await close(page);
});

test('something that earns little is still fine as one of the first three videos', { skip }, async () => {
  for (const [stage, says] of [['start', /For your first three videos that doesn’t matter, if you own it/], ['approved', /less than 50 cents a month/]]) {
    const page = await open('picks', { stored: { prefs: { main: { stage } } } });
    await page.selectOption('#pick-show', 'skip'); await page.selectOption('#pick-sort', 'popular');
    await page.click('#picks-list .row .open');
    assert.match(await page.textContent('.verdict p'), says);
    assert.equal(await page.textContent('.verdict strong'), stage === 'start' ? 'Fine for your first three videos' : 'Leave this one');
    await page.keyboard.press('Escape');
    // Things with health claims are riskier while there are only a few attempts
    await page.fill('#pick-q', 'blood pressure');
    await page.click('#picks-list .row .open');
    assert.equal(await page.textContent('.verdict strong'), 'Leave this one');
    await close(page);
  }
});

test('only products with a free spot', { skip }, async () => {
  const page = await open();
  await page.selectOption('#pick-show', 'own');
  const before = parseInt(await page.textContent('#picks-list h2'), 10);
  await page.check('#pick-free');
  assert.ok(parseInt(await page.textContent('#picks-list h2'), 10) < before);
  assert.ok((await page.$$eval('#picks-list .spotbox small', (all) => all.map((x) => x.textContent))).every((t) => /of 5 spots free/.test(t)));
  await close(page);
});

test('messages show above an open panel', { skip }, async () => {
  const page = await open();
  await page.click('#picks-list .row .open');
  await page.click('#sheet .save');
  assert.equal(await page.textContent('#sheet > .toast.on'), 'Added to My videos.');
  assert.ok(await page.evaluate(() => { const r = document.querySelector('#sheet > .toast').getBoundingClientRect(); return document.querySelector('#sheet').contains(document.elementFromPoint(r.left + 2, r.top - 2)) && r.top > 0 && r.bottom <= innerHeight; }));
  await page.click('text=Not for me');
  assert.match(await page.textContent('body > .toast.on'), /Hidden/);
  assert.equal(await page.$('#sheet > .toast.on'), null);
  await close(page);
});

test('products that need a bigger bonus are listed by the bonus they need', { skip }, async () => {
  const page = await open();
  await page.selectOption('#pick-show', 'bonus');
  assert.equal(await page.inputValue('#pick-sort'), 'needs');
  const needs = await page.$$eval('#picks-list .money b', (all) => all.map((b) => parseInt(b.textContent, 10)));
  assert.ok(needs.length >= 30 && needs.every((n) => n >= 10 && n <= 20));
  assert.deepEqual(needs, [...needs].sort((a, b) => a - b));
  await close(page);
});

test('filters, budget, spreadsheet and hiding', { skip }, async () => {
  const page = await open();
  await page.click('#stage-campaigns');
  const before = await page.textContent('#picks-list h2');
  await page.fill('#pick-q', 'pressure washer');
  assert.notEqual(await page.textContent('#picks-list h2'), before);
  assert.ok((await page.$$('#picks-list .row')).length > 0);
  await page.fill('#pick-q', '');
  await page.fill('#budget', '300');
  await page.click('.budget button');
  assert.match(await page.textContent('#budget-out h2'), /products? for \$\d+ with sales tax/);
  const profit = await page.textContent('#budget-out p');
  await page.fill('#resale', '60');
  await page.press('#resale', 'Tab');
  await page.waitForFunction((old) => document.querySelector('#budget-out p').textContent !== old, profit);
  assert.equal(await page.evaluate(() => window.db.prefs.main.resale), 0.6);
  await page.fill('#resale', '25');
  await page.press('#resale', 'Tab');
  await page.waitForFunction((old) => document.querySelector('#budget-out p').textContent === old, profit);
  // What you've ordered already isn't suggested again
  const chosen = await page.getAttribute('#budget-out .row', 'data-asin');
  await page.click('#budget-out .row .save');
  await page.click('#nav a[href="#videos"]');
  await page.selectOption(`#step-${chosen}`, 'ordered');
  await page.click('#nav a[href="#picks"]');
  await page.waitForSelector('#budget-out .row');
  assert.equal(await page.$(`#budget-out .row[data-asin="${chosen}"]`), null);
  await page.click('#picks-list .listhead button');
  await page.waitForFunction(() => window.saved.length === 1);
  const file = await page.evaluate(() => window.saved[0]);
  assert.match(file.data, /^\uFEFFProduct code,Product,Brand/); // the mark tells Excel how to read the letters
  assert.equal(file.data.split('\r\n').length - 1, parseInt(before, 10));
  const first = await page.getAttribute('#picks-list .row', 'data-asin');
  await page.click('#picks-list .row .open');
  assert.ok(await page.isVisible('#sheet'));
  await page.click('text=Not for me');
  assert.notEqual(await page.getAttribute('#picks-list .row', 'data-asin'), first);
  await page.selectOption('#pick-show', 'hidden');
  assert.equal(await page.getAttribute('#picks-list .row', 'data-asin'), first);
  await close(page);
});

test('a video from saved to earning', { skip }, async () => {
  const page = await open();
  const asin = await page.getAttribute('#picks-list .row', 'data-asin');
  await page.click('#picks-list .row .save');
  assert.equal(await page.textContent('#picks-list .row .save'), 'Saved');
  await page.click('#nav a[href="#videos"]');
  await page.selectOption(`#step-${asin}`, 'live');
  await page.fill(`#earned-${asin}`, '42.5');
  await page.press(`#earned-${asin}`, 'Tab');
  await page.waitForFunction((a) => window.db.videos?.[a]?.earned === 42.5, asin);
  const v = await page.evaluate((a) => window.db.videos[a], asin);
  assert.equal(v.status, 'live');
  assert.match(v.liveOn, /^\d{4}-\d\d-\d\d$/);
  assert.match(await page.textContent('#videos-top'), /\$43|\$42/);
  await page.dblclick('.video button:has-text("Remove")'); // a double tap only asks
  assert.equal(await page.getAttribute('.video .btn.small', 'aria-label').then((t) => /^Remove .+ for good\?$/.test(t)), true);
  assert.ok(await page.evaluate((a) => window.db.videos[a], asin));
  await page.waitForTimeout(750);
  await page.click('.video button:has-text("Remove for good?")');
  await page.waitForFunction((a) => !window.db.videos[a], asin);
  await close(page);
});

test('holding Enter down removes only one video', { skip }, async () => {
  const videos = Object.fromEntries(['live', 'film', 'film'].map((status, i) => [`B0TESTAAA${i}`, { title: `Lamp ${i}`, status, added: i }]));
  const page = await open('videos', { stored: { videos } });
  await page.locator('.video .btn.small').first().focus();
  await page.keyboard.down('Enter');
  for (let i = 0; i < 45; i++) { await page.waitForTimeout(33); await page.keyboard.down('Enter'); }
  await page.keyboard.up('Enter');
  assert.equal(await page.locator('.video').count(), 2);
  assert.equal(await page.evaluate(() => document.activeElement.localName), 'select');
  await close(page);
});

test('the average per video leaves out what isn’t known', { skip }, async () => {
  const ago = (days) => new Date(Date.now() - days * 864e5).toLocaleDateString('en-CA');
  const page = await open('videos', { stored: { videos: {
    B0TEST0001: { title: 'Grill', status: 'live', added: 1, predicted: 2, liveOn: ago(61), earned: 30 },
    B0TEST0002: { title: 'Fan', status: 'live', added: 2, predicted: 2, liveOn: ago(300) }, // no amount entered
    B0TEST0003: { title: 'Lamp', status: 'live', added: 3, predicted: null, liveOn: null, earned: 90 }, // no date
  } } });
  await page.waitForSelector('#step-B0TEST0001');
  assert.match(await page.textContent('#videos-top'), /\$120earned so far\$15per video a month/);
  await close(page);
});

test('an earnings report updates the totals', { skip }, async () => {
  const page = await open('videos', { stored: { videos: {
    B0TEST0001: { title: 'Grill', status: 'live', added: 1, earned: 5, liveOn: '2026-01-01', predicted: 2 },
    B0TEST0003: { title: 'Fan', status: 'live', added: 1, liveOn: '2026-01-01', predicted: 2 },
    B0TEST0004: { title: 'Hose', status: 'film', added: 1, predicted: 2 },
  } } });
  await page.waitForSelector('#step-B0TEST0001');
  await page.setInputFiles('#report-file', { name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from('Fee report\nCategory,Name,ASIN,Ad Fees($)\nGarden,"Grill, big",B0TEST0001,"$1,010.50"\nGarden,Grill,B0TEST0001,-10.50\nHome,Lamp,B0TEST0002,3\n') });
  await page.waitForSelector('#report button');
  assert.match(await page.textContent('#report'), /\$1,000 from 2 products. 1 of them is in My videos.1 live video has no amount in the file and will count as \$0/);
  assert.match(await page.textContent('#said'), /^The file has \$1,000 from 2 products/);
  await page.click('text=Replace the totals');
  await page.waitForFunction(() => window.db.videos.B0TEST0001.earned === 1000);
  assert.equal(await page.evaluate(() => window.db.videos.B0TEST0003.earned), 0);
  assert.equal(await page.evaluate(() => window.db.videos.B0TEST0004.earned), undefined);
  // The amounts belong to today, and the second step is still there after the first
  assert.match(await page.evaluate(() => window.db.videos.B0TEST0001.counted), /^20\d\d-\d\d-\d\d$/);
  assert.equal(await page.$('#report >> text=Add to the totals'), null);
  await page.click('text=Add them to My videos');
  await page.waitForFunction(() => window.db.videos.B0TEST0002?.earned === 3);
  assert.equal(await page.evaluate(() => window.db.videos.B0TEST0001.earned), 1000);
  await close(page);
});

test('Amazon’s report without product codes is matched by name', { skip }, async () => {
  const washer = 'Westinghouse ePX3100s Electric Pressure Washer, 2100 Max PSI'; const live = { status: 'live', added: 1, liveOn: '2026-01-01', predicted: 2 };
  const page = await open('videos', { stored: { videos: {
    B0TEST0001: { title: washer, ...live, campaign: 0.1, extra: 7 }, B0TEST0003: { title: 'Acme 20-inch Fan', ...live }, B0TEST0004: { title: 'Acme Garden Hose', ...live, earned: 3 },
  } } });
  await page.waitForSelector('#step-B0TEST0001');
  const cells = (...x) => x.join('\t');
  await page.setInputFiles('#report-file', { name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from(`\uFEFF${[
    cells('Product Title', 'Clicks', 'Commission Rate', 'Items Shipped Earnings', 'Total Earnings'),
    cells(`${washer} 1.76 GPM, 12" wand`, '1,204', '3.00%', '$1,250.50', '$1,240.50'),
    cells('Acme 20-inch Fan', '3', '–', '–', '–'), cells('Acme Garden Hose', '2', '–', '–', '–'),
    cells('Storefront', '9', '0.00%', '$0.00', '$0.00'), cells('Others', '14', '2.10%', '$8.20', '$8.20')].join('\r\n')}`) });
  await page.waitForSelector('#report button');
  assert.match(await page.textContent('#report'), /small amounts up as “Others”, \$8.20 here. 2 live videos without an amount of their own will get about \$4.10 each/);
  await page.click('text=Replace the totals');
  await page.waitForFunction(() => window.db.videos.B0TEST0001.earned === 1240.5);
  assert.equal(await page.evaluate(() => window.db.videos.B0TEST0003.earned), 4.1);
  // Campaign income has a report of its own and is typed in
  await page.fill('#fromCampaign-B0TEST0001', '300');
  await page.press('#fromCampaign-B0TEST0001', 'Tab');
  await page.waitForFunction(() => window.db.videos.B0TEST0001.fromCampaign === 300);
  assert.match(await page.textContent('#videos-top'), /\$1,550earned so far/);
  await page.setInputFiles('#report-file', { name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('Campaign title,Clicks,Shipped items,Revenue,Commission rate,Commission income\nSpring washers,20,2,$200,10%,$20\n') });
  await page.waitForFunction(() => /lists campaigns, not products/.test(document.querySelector('#report').textContent));
  await close(page);
});

test('campaign income that is already in the report isn’t counted twice', { skip }, async () => {
  const live = { status: 'live', added: 1, liveOn: '2026-01-01', predicted: 2 };
  const page = await open('videos', { stored: { videos: {
    B0TEST0001: { title: 'Acme Cordless Pressure Washer', ...live, campaign: 0.1, extra: 7 }, B0TEST0002: { title: 'Acme Retractable Hose Reel', ...live, campaign: 0.1, extra: 7 }, B0TEST0003: { title: 'Acme Fan', ...live },
  } } });
  await page.waitForSelector('#step-B0TEST0001');
  const bring = async (washer, answer) => {
    await page.setInputFiles('#report-file', { name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from([['Product Title', 'Items Shipped Revenue', 'Items Returned Revenue', 'Total Earnings'],
      ['Acme Cordless Pressure Washer', '$1,100.00', '$100.00', washer], ['Acme Retractable Hose Reel', '$200.00', '$0.00', '$6.00'], ['Acme Fan', '$100.00', '$0.00', '$3.00']].map((r) => r.join('\t')).join('\n')) });
    await page.waitForFunction((t) => document.querySelector('#report').textContent.includes(t), answer);
  };
  const saved = () => page.evaluate(() => Object.fromEntries(Object.entries(window.db.videos).map(([a, v]) => [a, [v.earned, v.fromCampaign]])));
  // Normal commission only: the app asks for the rest
  await bring('$30.00', 'Campaign income doesn’t seem to be in this report');
  await page.click('text=Replace the totals');
  await page.waitForFunction(() => window.db.videos.B0TEST0001.earned === 30);
  assert.deepEqual(await saved(), { B0TEST0001: [30, undefined], B0TEST0002: [6, undefined], B0TEST0003: [3, undefined] });
  // $130 on $1,000 of sales is more than any normal rate, so the bonus is in it
  await bring('$130.00', 'Campaign income is already in these amounts');
  await page.click('text=Replace the totals');
  await page.waitForFunction(() => window.db.videos.B0TEST0001.fromCampaign === 100);
  assert.deepEqual(await saved(), { B0TEST0001: [30, 100], B0TEST0002: [6, 0], B0TEST0003: [3, undefined] });
  await bring('$130.00', 'Campaign income is already in these amounts');
  await page.click('text=Add to the totals');
  await page.waitForFunction(() => window.db.videos.B0TEST0001.fromCampaign === 200);
  assert.deepEqual(await saved(), { B0TEST0001: [60, 200], B0TEST0002: [12, 0], B0TEST0003: [6, undefined] });
  assert.match(await page.textContent('#videos-top'), /\$278earned so far/);
  await close(page);
});

test('a change that can’t be saved is reported where you are', { skip }, async () => {
  const page = await open('picks', { broken: 'permission_denied' });
  await page.click('#picks-list .row .save');
  await page.waitForFunction(() => /could not be saved/.test(document.querySelector('body > .toast.on')?.textContent));
  assert.match(await page.textContent('#status'), /The last change could not be saved, so it was undone/);
  assert.equal(await page.textContent('#picks-list .row .save'), 'Save');
  await page.click('#picks-list .row .open');
  await page.click('#sheet .save');
  await page.waitForFunction(() => /could not be saved/.test(document.querySelector('#sheet > .toast.on')?.textContent));
  assert.equal(await page.textContent('#sheet .save'), 'Save');
  await close(page);
});

test('the first three videos are counted toward approval', { skip }, async () => {
  const page = await open('videos', { stored: { prefs: { main: { stage: 'start' } }, videos: { B0TEST0001: { title: 'Grill', status: 'film', added: 1, predicted: 2 } } } });
  await page.waitForSelector('#step-B0TEST0001');
  assert.match(await page.textContent('#videos-top'), /0 of 3uploaded for your approval/);
  await page.selectOption('#step-B0TEST0001', 'uploaded');
  assert.match(await page.textContent('#videos-top'), /1 of 3uploaded for your approval/);
  await close(page);
  // After the third the app says what has to be done next
  const done = await open('videos', { stored: { prefs: { main: { stage: 'start' } }, videos: Object.fromEntries([1, 2, 3].map((n) => [`B0TEST000${n}`, { title: `Lamp ${n}`, status: 'uploaded', uploadedOn: '2026-12-20', added: n, predicted: 2 }])) } });
  await done.waitForSelector('#step-B0TEST0001');
  assert.match(await done.textContent('#videos-top'), /sign up for onsite commissions/);
  await close(done);
});

test('campaigns are ranked, edited and removed', { skip }, async () => {
  const page = await open('campaigns');
  await page.fill('#camp-text', 'https://www.amazon.com/dp/B0H5YWS7J9 12% ends Dec 31, 2099 budget left $4,200\nB0TESTAAAA 15% ends Dec 31, 2099');
  await page.click('text=Rank them');
  await page.waitForSelector('.camp');
  assert.match(await page.textContent('.camp[data-asin="B0H5YWS7J9"]'), /Accept, then buy it/);
  assert.match(await page.textContent('.camp[data-asin="B0TESTAAAA"]'), /More details needed/);
  await page.click('.camp[data-asin="B0H5YWS7J9"] >> text="Edit"');
  await page.check('#c-own');
  await page.click('.sheet-foot >> text=Save');
  await page.waitForFunction(() => window.db.campaigns.B0H5YWS7J9.own === true);
  assert.match(await page.textContent('.camp[data-asin="B0H5YWS7J9"]'), /Accept, then film it/);
  await page.click('.camp[data-asin="B0TESTAAAA"] >> text="Edit"');
  await page.click('text=Remove campaign');
  await page.waitForFunction(() => !window.db.campaigns.B0TESTAAAA);
  // A campaign that pays less doesn't replace a better one, but newer details of the same one are taken over
  await page.fill('#camp-text', 'B0H5YWS7J9 10% ends Dec 31, 2099');
  await page.click('text=Rank them');
  assert.match(await page.textContent('.toast.on'), /left out because you already have a better one/);
  assert.equal(await page.evaluate(() => window.db.campaigns.B0H5YWS7J9.bonus), 0.12);
  await page.fill('#camp-text', 'B0H5YWS7J9 12% ends Dec 31, 2099 budget left $900');
  await page.click('text=Rank them');
  await page.waitForFunction(() => window.db.campaigns.B0H5YWS7J9.budgetLeft === 900);
  assert.equal(await page.evaluate(() => window.db.campaigns.B0H5YWS7J9.own), true);
  // The same campaign, now nearly out of money. After that, one that pays less but still has some takes its place.
  await page.fill('#camp-text', 'B0H5YWS7J9 12% ends Dec 31, 2099 budget left $12');
  await page.click('text=Rank them');
  await page.waitForFunction(() => window.db.campaigns.B0H5YWS7J9.budgetLeft === 12);
  assert.match(await page.textContent('.camp[data-asin="B0H5YWS7J9"]'), /Skip/);
  await page.fill('#camp-text', 'B0H5YWS7J9 10% ends Dec 31, 2099 budget left $9,000');
  await page.click('text=Rank them');
  await page.waitForFunction(() => window.db.campaigns.B0H5YWS7J9.bonus === 0.1);
  await page.fill('#camp-text', '12% ends Dec 31, 2099 https://a.co/d/abc1234');
  await page.click('text=Rank them');
  assert.match(await page.textContent('.toast.on'), /No product code found/);
  await close(page);
});

test('a campaign for a product that isn’t in the list leads to the form, which keeps what you typed', { skip }, async () => {
  const page = await open('campaigns', { mode: 'none' }, 390);
  await page.fill('#camp-text', 'B0TESTAAAA 15% ends Dec 31, 2099\nCommission rate 20% ends Dec 31, 2099 https://a.co/d/abc1234');
  await page.click('text=Rank them');
  // The second one has no link the app can read, so the text stays there to be completed
  assert.match(await page.textContent('.toast.on'), /has no link the app can read/);
  assert.match(await page.inputValue('#camp-text'), /a\.co/);
  assert.match(await page.textContent('.camp[data-asin="B0TESTAAAA"]'), /15% bonus/);
  await page.click('.camp[data-asin="B0TESTAAAA"] >> text="Type it in"');
  await page.waitForSelector('#h-title:focus');
  assert.equal(await page.inputValue('#h-link'), 'B0TESTAAAA');
  await page.fill('#h-title', 'Acme lamp'); await page.fill('#h-price', '80');
  await page.click('#nav a[href="#guide"]'); await page.waitForSelector('.steps');
  await page.click('#nav a[href="#find"]');
  assert.equal(await page.inputValue('#h-title'), 'Acme lamp');
  await page.reload(); await page.waitForSelector('#h-price');
  assert.equal(await page.inputValue('#h-price'), '80');
  // Nothing is answered for you: an empty choice stops the form
  await page.click('text=Work it out');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'h-rate');
  await page.selectOption('#h-bought', '3000'); await page.selectOption('#h-rate', 'home'); await page.selectOption('#h-brand', 'yes'); await page.selectOption('#h-creators', '0');
  await page.click('text=Work it out');
  assert.match(await page.textContent('.way .result'), /5 of 5 spots free/);
  await page.click('#nav a[href="#campaigns"]');
  assert.match(await page.textContent('.camp[data-asin="B0TESTAAAA"]'), /Accept, then buy it/);
  await close(page);
});

test('an accepted campaign gives the video its bonus until it ends', { skip }, async () => {
  const page = await open('campaigns', { stored: { campaigns: { B0H5YWS7J9: { bonus: 0.12, ends: '2099-12-31', own: false, added: 1 } } } });
  const line = '.camp[data-asin="B0H5YWS7J9"]';
  await page.waitForSelector(line);
  await page.click(`${line} .done`);
  assert.equal(await page.textContent(`${line} .done`), 'Accepted');
  const v = await page.evaluate(() => window.db.videos.B0H5YWS7J9);
  assert.equal(v.campaign, 0.12); assert.equal(v.ends, '2099-12-31'); assert.match(v.since, /^\d{4}-\d\d-\d\d$/);
  assert.ok(Math.abs(v.extra / v.predicted - 0.12 / 0.03) < 0.01, 'the bonus is kept apart from the normal commission');
  await page.click('#nav a[href="#videos"]');
  assert.match(await page.textContent('.video .what'), /campaign pays 12% extra until Dec 31, 2099/);
  await page.selectOption('#step-B0H5YWS7J9', 'ordered');
  await page.click('#nav a[href="#campaigns"]');
  assert.match(await page.textContent(`${line} strong`), /^Film it$/);
  await page.click(`${line} .done`);
  await page.waitForFunction(() => !window.db.campaigns.B0H5YWS7J9.accepted);
  assert.equal(await page.evaluate(() => window.db.videos.B0H5YWS7J9.campaign), undefined);
  await close(page);
});

test('brands can be asked for a free product', { skip }, async () => {
  const page = await open('picks', { stored: { prefs: { main: { stage: 'campaigns' } } } });
  const opener = page.locator('#picks-top button', { hasText: 'to ask brands for' });
  const n = parseInt((await opener.textContent()).replace(/\D+/, ''), 10);
  await opener.click();
  assert.equal(await page.textContent('#picks-list h2'), `${n} products`);
  assert.equal(await page.inputValue('#pick-show'), 'ask');
  const amounts = await page.$$eval('#picks-list .row .money b', (l) => l.map((b) => Number(b.textContent.replace(/[$,]/g, ''))));
  assert.ok(amounts.every((x, i) => x >= 20 && (!i || x <= amounts[i - 1])), 'at least $20 in a year, the best first');
  // The message names the product and is complete without a video of your own
  const asin = await page.getAttribute('#picks-list .row', 'data-asin');
  await page.click('#picks-list .row .open');
  const message = () => page.textContent('.ask blockquote');
  assert.ok((await message()).includes(`(${asin})`)); assert.doesNotMatch(await message(), /undefined|null|\[|https?:/);
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.copied = t; }; });
  await page.fill('#my-video', 'https://a.co/d/abc123');
  assert.doesNotMatch(await message(), /a\.co/); assert.match(await page.textContent('#my-video-hint'), /copy the full address/);
  await page.fill('#my-video', 'https://www.amazon.com/vdp/abc123?tag=me-20');
  assert.doesNotMatch(await message(), /me-20/);
  await page.click('.ask >> text=Copy message');
  assert.equal(await page.evaluate(() => window.copied), await message()); assert.match(await message(), /amazon\.com\/vdp\/abc123/);
  await page.waitForFunction(() => window.db.prefs.main.myVideo === 'https://www.amazon.com/vdp/abc123');
  assert.equal(await page.evaluate(() => window.db.prefs.main.stage), 'campaigns');
  await page.keyboard.press('Escape');
  // A mattress costs more than a campaign brings back. You can write to the brand once you've accepted.
  await page.click('#nav a[href="#campaigns"]');
  await page.fill('#camp-text', 'B0GZ268RN1 10% ends Dec 31, 2099 budget left $20,000');
  await page.click('text=Rank them');
  const line = '.camp[data-asin="B0GZ268RN1"]';
  assert.match(await page.textContent(`${line} strong`), /^Accept, then ask for a free one$/);
  const ask = page.locator(`${line} button`, { hasText: 'Ask for a free one' });
  assert.equal(await ask.count(), 0);
  await page.click(`${line} .done`);
  assert.match(await page.textContent(`${line} strong`), /^Ask the brand for a free one$/);
  await ask.click();
  assert.match(await message(), /\(B0GZ268RN1\)[^]*vdp\/abc123/);
  await page.keyboard.press('Escape');
  // Bought used it costs far less, and then buying it can pay
  await page.click(`${line} >> text="Edit"`);
  await page.fill('#c-cost', '40');
  await page.click('.sheet-foot >> text=Save');
  await page.waitForFunction(() => window.db.campaigns.B0GZ268RN1.myCost === 40);
  assert.match(await page.textContent(`${line} strong`), /^Ask for a free one, or buy it$/); assert.match(await page.textContent(line), /costs you \$40/);
  assert.equal(await ask.count(), 1, 'a free one is still better');
  await page.click(`${line} >> text="Edit"`);
  assert.equal(await page.inputValue('#c-cost'), '40');
  await page.check('#c-own');
  await page.click('.sheet-foot >> text=Save');
  await page.waitForFunction(() => window.db.campaigns.B0GZ268RN1.own === true);
  assert.equal(await ask.count(), 0);
  await close(page);
});

test('what a brand is asked depends on where you are', { skip }, async () => {
  for (const [stage, how] of [[null, null], ['start', null], ['approved', /contact form on the brand’s website/], ['campaigns', /If the brand has a campaign for it, accept that first/]]) {
    const page = await open('picks', { stored: { prefs: { main: { stage } } } });
    if (await page.locator('.filter-box:not([open])').count()) await page.click('.filter-box summary');
    await page.selectOption('#pick-show', 'ask');
    await page.click('#picks-list .row .open');
    assert.equal(await page.locator('.ask').count(), how ? 1 : 0, stage);
    if (how) { assert.match(await page.textContent('.ask'), how); assert.doesNotMatch(await page.textContent('.ask blockquote'), /accepted your campaign/); }
    await close(page);
  }
});

test('an accepted campaign is mentioned wherever you ask from, and nothing is sold to you twice', { skip }, async () => {
  const page = await open('campaigns', { stored: { prefs: { main: { stage: 'approved' } }, campaigns: { B0H5YWS7J9: { bonus: 0.12, ends: '2099-12-31', budgetLeft: 9000, accepted: '2026-12-20', own: false } } } });
  const line = '.camp[data-asin="B0H5YWS7J9"]';
  await page.click(`${line} .linklike`);
  assert.match(await page.textContent('.ask blockquote'), /accepted your campaign/); assert.match(await page.textContent('.ask'), /Tap the message icon[^]*tick “I have this product”/);
  assert.match(await page.textContent('#sheet'), /Before you spend money/);
  await page.keyboard.press('Escape');
  await page.click(`${line} >> text="Edit"`);
  await page.check('#c-own');
  await page.click('.sheet-foot >> text=Save');
  await page.waitForFunction(() => window.db.campaigns.B0H5YWS7J9.own === true);
  await page.click(`${line} .linklike`);
  assert.match(await page.textContent('.verdict'), /^Film it if you have it[^]*you don’t have to buy it/);
  assert.equal(await page.locator('.ask').count(), 0); assert.doesNotMatch(await page.textContent('#sheet'), /Before you spend money/);
  await close(page);
});

test('a campaign that only pays for a used one doesn’t put a new one on the shopping list', { skip }, async () => {
  const ends = new Date(Date.now() + 71 * 864e5).toISOString().slice(0, 10);
  const page = await open('picks', { stored: { prefs: { main: { stage: 'campaigns' } }, campaigns: { B0HQJPTM6Z: { bonus: 0.1, ends, budgetLeft: 9000, myCost: 15, own: false } } } });
  await page.fill('#budget', '500');
  await page.click('.budget button');
  await page.waitForSelector('#budget-out .row');
  assert.equal(await page.locator('#budget-out .row[data-asin="B0HQJPTM6Z"]').count(), 0);
  // A share that can’t be right is put back
  for (const wrong of ['', '150', '-5']) { await page.fill('#resale', wrong); await page.press('#resale', 'Tab'); assert.equal(await page.inputValue('#resale'), '25', wrong); }
  await page.click('#nav a[href="#campaigns"]');
  assert.match(await page.textContent('.camp[data-asin="B0HQJPTM6Z"] strong'), /^Accept, then buy it$/);
  await close(page);
});

test('live checks ask first, then scan, save and show results', { skip }, async () => {
  const page = await open('find');
  await page.selectOption('#many', '10');
  await page.click('text=/^Scan \\(/');
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  await page.click('button:text-is("Turn on live checks")');
  await page.waitForFunction(() => /checked|worth/.test(document.querySelector('#find-run')?.textContent) && !document.querySelector('#find-run progress'));
  const calls = await page.evaluate(() => window.calls);
  assert.equal(calls[0].input.calls[0].options.list_type, 'new-releases');
  assert.ok(calls.slice(1).every((c) => c.srv === 'Firecrawl' && c.tool === 'firecrawl_scrape' && !('location' in c.input)));
  const found = await page.evaluate(() => window.db.found);
  assert.ok(Object.keys(found).length >= 7);
  const one = found.B0TESTNEW1;
  assert.equal(one.brand, 'Acme'); assert.equal(one.price, 199); assert.equal(one.bought, 2000); assert.deepEqual(one.row, ['i60@2026-03-01']);
  assert.equal(found.B0TESTNEW3.price, 103); // foreign price, so the list price is used
  assert.match(await page.textContent('#find-run'), /could not be opened/);
  assert.match(await page.textContent('#find-run'), /failed/);
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert.doesNotMatch(JSON.stringify(found), /onerror/);
  // The same scan again costs only the list and the ones that failed
  const n = calls.length;
  await page.click('text=/^Scan \\(/');
  await page.waitForFunction(() => /cost nothing/.test(document.querySelector('#find-run')?.textContent) && !document.querySelector('#find-run progress'));
  assert.ok(await page.evaluate(() => window.calls.length) - n < 6);
  await close(page);
});

test('turning on live checks from a product leads back to it', { skip }, async () => {
  for (const width of [320, 1240]) {
    const page = await open('picks', { stored: { prefs: { main: { stage: 'campaigns' } } } }, width);
    const asin = await page.evaluate(() => [...document.querySelectorAll('#picks-list .row')].map((r) => r.dataset.asin).find((a) => !/[389]$/.test(a)));
    await page.click(`.row[data-asin="${asin}"] .open`);
    const title = await page.textContent('#sheet-title');
    await page.click('.sheet-foot button:has-text("Recheck")');
    await page.click('#sheet >> text="Keep them off"');
    assert.equal(await page.textContent('#sheet-title'), title);
    await page.click('.sheet-foot button:has-text("Recheck")');
    await page.click('#sheet .go');
    await page.waitForFunction((a) => document.getElementById('sheet-title').textContent === `Acme Test Grill ${a}`, asin);
    await page.waitForFunction(() => document.querySelector('#sheet > .toast.on')?.textContent === 'Up to date.');
    await page.waitForTimeout(250); // it slides in
    assert.ok(await page.evaluate(() => document.querySelector('.sheet-foot').getBoundingClientRect().top - document.querySelector('#sheet > .toast').getBoundingClientRect().bottom) >= 8, 'the buttons stay free');
    await close(page);
  }
});

test('checking a product again changes nothing when its page is still the same', { skip }, async () => {
  const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/products.json'), 'utf8'));
  const chosen = [
    all.find((r) => r.badge === 1 && r.variants > 5), // a single video, many sizes
    all.find((r) => r.badge > 6 && r.brandVideos === 2 && r.row.length < 10 && !r.row.some((v) => v[0] === 'b')), // brand videos that the row doesn't show
    all.find((r) => r.dontBuy === 'slow' && r.badge), // its sales have dropped
    all.find((r) => r.sellers >= 3 && r.badge && r.group),
  ].filter(Boolean);
  // The same page as a short check sees it: no brand, group or sellers, and only the size that is open
  const ID = { i: 'amzn1.vse.video.1', b: 'amzn1.ive.seller.video.1', c: 'amzn1.productreview.1', a: 'amzn1.ive.video.1' };
  const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const short = (r) => ({
    title: r.title, brand: null, price: `$${r.price}`, bought: `${r.bought}+ bought in past month`, badge: r.badge === 1 ? 'VIDEO' : `${r.badge} VIDEOS`,
    row: JSON.stringify(r.row.map((v) => { const [, maker, seconds, date] = /^(\w)(\d*)(?:@(.+))?$/.exec(v); return { aciContentId: ID[maker], formattedDuration: `0:${seconds}`, videoAge: date && day(date) }; })),
    group: null, groupId: null, crumbs: [], variants: [r.asin], returned: r.returned ? 'Frequently returned item' : null, availability: null, seller: null,
  });
  const sold = all.find((r) => r.badge === 1 && !chosen.includes(r)); // and one that has sold out since
  const pages = Object.fromEntries([...chosen, sold].map((r) => [r.asin, short(r)]));
  Object.assign(pages[sold.asin], { price: null, availability: 'Currently unavailable. We don’t know when or if this item will be back in stock.' });
  const woot = all.filter((r) => r.dontBuy === 'woot' && r.badge).slice(0, 3); // Woot sold these: now the brand does, Woot still does, and one page doesn’t say
  woot.forEach((r, n) => { pages[r.asin] = { ...short(r), seller: [r.brand, 'Woot', null][n] }; });
  const page = await open('picks', { now: `${chosen[0].checked}T12:00:00`, pages, stored: { prefs: { main: { stage: 'campaigns', live: true } } } });
  const panel = () => page.evaluate(() => [...document.querySelectorAll('#sheet .facts, #sheet .verdict, #sheet section')].map((e) => e.textContent));
  assert.equal(woot.length, 3);
  for (const r of [...chosen, sold, ...woot]) {
    const row = `.row[data-asin="${r.asin}"] .open`;
    await page.fill('#pick-q', r.asin);
    await page.waitForSelector(`${row}, .elsewhere button`);
    if (!await page.locator(row).count()) await page.click('.elsewhere button');
    await page.click(row);
    const before = await panel(); assert.ok(before.length > 5);
    await page.click('.sheet-foot button:has-text("Recheck")');
    await page.waitForFunction((a) => window.db.found?.[a], r.asin);
    await page.waitForFunction(() => document.querySelector('#sheet > .toast.on')?.textContent === 'Up to date.');
    if (r === sold) assert.match(await page.textContent('#sheet .verdict'), /out of stock/);
    else if (r === woot[0]) { assert.match(before.join(' '), /Woot sells it/); assert.doesNotMatch((await panel()).join(' '), /Woot/); }
    else assert.deepEqual(await panel(), before, `${r.asin} ${r.title}`);
    await page.keyboard.press('Escape');
  }
  assert.ok(await page.evaluate(() => window.calls.every((c) => c.input.onlyMainContent === false))); // or the service leaves out the stock
  await close(page);
});

test('a broken connection is explained and stops the scan', { skip }, async () => {
  const page = await open('find', { fail: 'server_not_connected', stored: { prefs: { main: { live: true } } } });
  await page.fill('#links', 'B0TEST0001 B0TEST0002 B0TEST0003 B0TEST0004 B0TEST0005 B0TEST0006');
  await page.click('text=/^Check 6 products/');
  await page.waitForSelector('.problem');
  assert.match(await page.textContent('.problem'), /Firecrawl isn’t connected/);
  assert.ok(await page.evaluate(() => window.calls.length) <= 4);
  await close(page);
});

test('typing the numbers in needs no connection', { skip }, async () => {
  const page = await open('find', { mode: 'none' });
  await page.fill('#links', 'https://a.co/d/abc1234');
  assert.match(await page.textContent('.way:has(#links)'), /no product code in that link/);
  await page.fill('#h-link', 'https://www.amazon.com/Acme/dp/B0TEST0007?th=1');
  await page.fill('#h-title', 'Acme cordless pressure washer');
  await page.fill('#h-price', '120');
  await page.selectOption('#h-bought', '2000');
  await page.selectOption('#h-rate', 'home'); await page.selectOption('#h-brand', 'yes'); await page.selectOption('#h-creators', '1');
  await page.click('text=Work it out');
  assert.match(await page.textContent('.way .result'), /4 of 5 spots free/);
  await page.reload(); await page.waitForSelector('.screen');
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('outlier-finder')).found.B0TEST0007));
  await close(page);
});

test('an order history file lists what you own', { skip }, async () => {
  const page = await open('find');
  await page.setInputFiles('#order-file', { name: 'Retail.OrderHistory.1.csv', mimeType: 'text/csv', buffer: Buffer.from('"Website","Order Date","Unit Price","ASIN","Product Name"\n"Amazon.com","2026-01-05T10:00:00Z","99.99","B0H5YWS7J9","Washer"\n"Amazon.com","2025-01-05","20","B0TEST0002","Lamp"\n') });
  await page.waitForSelector('#orders p');
  assert.match(await page.textContent('#orders'), /2 products in the file. 1 already in your list/);
  assert.equal(await page.getAttribute('#orders .row', 'data-asin'), 'B0H5YWS7J9');
  await close(page);
});

test('the plan follows your numbers and keeps them', { skip }, async () => {
  const page = await open('plan');
  const before = await page.textContent('#plan-out figcaption');
  await page.fill('#plan-videosPerWeek', '20');
  assert.notEqual(await page.textContent('#plan-out figcaption'), before);
  assert.match(await page.textContent('.answer'), /At 20 new videos a week you wouldn’t reach \$30,000 a month within three years/);
  await page.waitForFunction(() => window.db.prefs?.main.plan.videosPerWeek === 20);
  assert.equal(await page.inputValue('#plan-videosPerWeek'), '20');
  await page.focus('.plot svg'); await page.keyboard.press('ArrowLeft');
  assert.match(await page.textContent('.tip'), /Month 35/);
  await close(page);
});

test('the panel closes with Escape and gives focus back', { skip }, async () => {
  const page = await open();
  await page.focus('#picks-list .row .open');
  await page.keyboard.press('Enter');
  assert.ok(await page.isVisible('#sheet'));
  await page.keyboard.press('Escape');
  assert.ok(!(await page.isVisible('#sheet')));
  assert.ok(await page.evaluate(() => document.activeElement.matches('.row .open')));
  await close(page);
});
