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
function pretend({ stored = {}, mode = 'cloud', fail = null, delay = 0 }) {
  const data = {}; for (const [k, v] of Object.entries(stored)) data[k] = { ...v };
  const watchers = []; window.calls = []; window.saved = []; window.db = data;
  const send = (name) => { for (const w of watchers) if (w.name === name) w.next({ docs: Object.entries(data[name] || {}).map(([id, d]) => ({ id, data: () => Object.freeze(structuredClone(d)) })), metadata: { fromCache: false } }); };
  const db = {
    collection: (name) => ({ onSnapshot(next) { watchers.push({ name, next }); setTimeout(() => send(name), delay); return () => {}; } }),
    doc: (p) => { const [name, id] = p.split('/'); return {
      async set(v) { if (!/^[\w\-.~:@+]+$/.test(id)) throw Object.assign(new Error('bad id'), { code: 'invalid_argument' }); JSON.stringify(v, (k, x) => { if (x === undefined) throw new Error(`undefined at ${k}`); return x; }); (data[name] ||= {})[id] = structuredClone(v); send(name); },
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
    if (tool === 'firecrawl_scrape') { const asin = /dp\/(\w{10})/.exec(input.url)[1]; if (asin.endsWith('9')) throw Object.assign(new Error('x'), { code: 'tool_error' }); return answer(asin.endsWith('8') ? { parsed: { title: null } } : { parsed: page(asin) }); }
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
  assert.equal(await page.inputValue('#pick-show'), 'own');
  assert.equal(await page.evaluate(() => window.db.prefs.main.stage), 'start');
  await page.click('#stage-campaigns');
  assert.equal(await page.inputValue('#pick-show'), 'worth');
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
  const before = await page.textContent('#picks-list h2');
  await page.fill('#pick-q', 'mattress');
  assert.notEqual(await page.textContent('#picks-list h2'), before);
  assert.ok((await page.$$('#picks-list .row')).length > 0);
  await page.fill('#pick-q', '');
  await page.fill('#budget', '300');
  await page.click('.budget button');
  assert.match(await page.textContent('#budget-out h2'), /products? for \$/);
  const profit = await page.textContent('#budget-out p');
  await page.fill('#resale', '60');
  await page.press('#resale', 'Tab');
  await page.waitForFunction((old) => document.querySelector('#budget-out p').textContent !== old, profit);
  assert.equal(await page.evaluate(() => window.db.prefs.main.resale), 0.6);
  await page.fill('#resale', '40');
  await page.press('#resale', 'Tab');
  await page.waitForFunction((old) => document.querySelector('#budget-out p').textContent === old, profit);
  await page.click('#picks-list .listhead button');
  await page.waitForFunction(() => window.saved.length === 1);
  const file = await page.evaluate(() => window.saved[0]);
  assert.match(file.data, /^Product code,Product,Brand/);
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
  await page.click('.video button:has-text("Remove")');
  await page.click('.video button:has-text("Remove for good?")');
  await page.waitForFunction((a) => !window.db.videos[a], asin);
  await close(page);
});

test('an earnings report updates the totals', { skip }, async () => {
  const page = await open('videos', { stored: { videos: { B0TEST0001: { title: 'Grill', status: 'live', added: 1, earned: 5, liveOn: '2026-01-01', predicted: 2 } } } });
  await page.waitForSelector('#step-B0TEST0001');
  await page.setInputFiles('#report-file', { name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from('Fee report\nCategory,Name,ASIN,Ad Fees($)\nGarden,"Grill, big",B0TEST0001,"$1,010.50"\nGarden,Grill,B0TEST0001,-10.50\nHome,Lamp,B0TEST0002,3\n') });
  await page.waitForSelector('#report button');
  assert.match(await page.textContent('#report'), /1 of them are in My videos/);
  await page.click('text=Replace the totals');
  await page.waitForFunction(() => window.db.videos.B0TEST0001.earned === 1000);
  await close(page);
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
  await page.fill('#h-link', 'https://www.amazon.com/Acme/dp/B0TEST0007?th=1');
  await page.fill('#h-title', 'Acme cordless pressure washer');
  await page.fill('#h-price', '120');
  await page.selectOption('#h-bought', '2000');
  await page.selectOption('#h-creators', '1');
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
