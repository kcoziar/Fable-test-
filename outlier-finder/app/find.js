// Find more products: scan Amazon's new releases, search, check your own links, or type numbers in.

import {
  h, $, fill, button, select, field, percent, plural, count, toast, daysSince, longDate, repaint, say,
} from './ui.js';
import { readCsv } from './csv.js';
import * as store from './store.js';
import * as data from './data.js';
import { row, withLive, isAsin } from './product.js';
import { checkMany, newReleases, search, COST } from './scan.js';
import { PLACES } from './places.js';
import { RATES } from '../engine/rates.js';
import { findAsins } from '../engine/campaigns.js';

const FRESH = 14; // days before a product is worth checking again
let form = { place: '', many: '20', q: '', min: '', max: '', many2: '20', links: '', hand: {} };
let run = null; // { title, stage, done, total, seen: [asin], failed, note, stop }
let owned = null; // products read from an order history file
const tried = new Set(); // products a scan has already looked at
export const snapshot = () => ({ form, seen: run?.seen || [] });

let jump = null; // a control another screen wants you to land on, and maybe a product code for the form there
export function openAt(id, code) { jump = { id, code }; location.hash = '#find'; }

const best = (p) => (p.free != null ? p.free / p.checked : -1);
const PLACES_SORTED = [...PLACES].map((p, i) => ({ ...p, id: String(i) })).sort((a, b) => best(b) - best(a));

let root;
export function mount(el, saved) {
  root = el;
  if (saved) {
    form = { ...form, ...saved.form };
    if (!run && saved.seen?.length) run = { title: 'Your last scan', stage: 'done', done: saved.seen.length, total: saved.seen.length, seen: saved.seen, failed: 0 };
  }
  if (!form.place) form.place = PLACES_SORTED[0].id;
  if (jump?.code) form.hand = { link: jump.code };
  fill(root,
    h('section.band', h('div.lead', h('h1', 'Find more products with free spots'),
      h('p', 'Bestsellers are taken: creators filmed them long ago. The room is in newer products that already sell but that few people have noticed.'))),
    h('section.wrap.two', findings('Where free spots are', [
      ['Bestseller lists', data.summary.bySource.best], ['Found by searching', data.summary.bySource.search], ['New releases', data.summary.bySource.new],
    ]), findings('By sales last month', data.summary.bySales.map((b) => [b.to ? `${count(b.from)} to ${count(b.to)}` : `${count(b.from)} or more`, b]))),
    h('section.wrap', h('p.small', `Share of ${count(data.summary.pages)} Amazon product pages, read on ${longDate(data.summary.date)}, where the brand has a video and fewer than five creators do. They were picked for this tool, so treat the shares as a guide.`)),
    h('section.wrap', { id: 'find-run' }),
    h('section.wrap.ways', newForm(), searchForm(), linkForm(), orderForm(), handForm()));
  paintRun();
  if (jump) { const target = $(jump.id); jump = null; setTimeout(() => { target.closest('.way').scrollIntoView({ block: 'start' }); target.focus({ preventScroll: true }); }); }
}
export function update(what) { if (what === 'found' || what === 'videos' || what === 'prefs') { if (run?.stop && what === 'found') paintSoon(); else paintRun(); } }

function findings(title, rows) {
  const top = 0.5;
  return h('figure.chart', h('figcaption', title), h('div.hbars', rows.map(([label, { free, checked }]) => {
    const share = free / checked;
    return h('div', { title: `${free} of ${checked} products` }, h('span', label), h('div.track', h('i', { style: `width:${Math.max(0.6, (share / top) * 100)}%` })), h('b', percent(share, share < 0.1 && share > 0 ? 1 : 0)));
  })));
}

const block = (title, text, ...kids) => h('section.way', h('h2', title), h('p', text), ...kids);
const amounts = [['10', '10 products'], ['20', '20 products'], ['40', '40 products']];

function newForm() {
  const go = h('button.btn.go', { type: 'submit' });
  const paint = () => { go.textContent = `Scan (about ${COST.list + Number(form.many)} credits)`; };
  paint();
  const place = h('select', { id: 'place', value: form.place, onchange: (e) => { form.place = e.target.value; } },
    h('optgroup', { label: 'Most free spots in our scan' }, PLACES_SORTED.filter((p) => p.free != null).map((p) => h('option', { value: p.id }, `${p.label} (${p.free} of ${p.checked})`))),
    h('optgroup', { label: 'Barely scanned yet' }, PLACES_SORTED.filter((p) => p.free == null).map((p) => h('option', { value: p.id }, p.label))));
  place.value = form.place;
  return block('Scan new releases', 'The best place to start. Pick a category; the numbers show how many products had a free spot.',
    h('form', { onsubmit: (e) => { e.preventDefault(); withLive(() => scanNew()); } },
      h('div.fields.pairs.wide-first', field('Category', place), field('Check', select('many', amounts, form.many, (v) => { form.many = v; paint(); }))), go));
}

function searchForm() {
  const go = h('button.btn', { type: 'submit' });
  const paint = () => { go.textContent = `Search (about ${COST.list + Number(form.many2)} credits)`; };
  paint();
  const text = (key, props) => h('input', { value: form[key], oninput: (e) => { form[key] = e.target.value; }, ...props });
  return block('Search Amazon', 'Be specific, such as “cordless pressure washer”. The best-known products rarely have a free spot.',
    h('form', { onsubmit: (e) => { e.preventDefault(); if (form.q.trim()) withLive(() => scanSearch()); } },
      h('div.fields.pairs.wide-first', field('What to look for', text('q', { type: 'search', id: 'q', required: true })),
        field('Price from $', text('min', { type: 'number', id: 'qmin', min: 0, inputmode: 'numeric', placeholder: '40' })),
        field('to $', text('max', { type: 'number', id: 'qmax', min: 0, inputmode: 'numeric', placeholder: '300' })),
        field('Check', select('many2', amounts, form.many2, (v) => { form.many2 = v; paint(); }))), go));
}

function linkForm() {
  const go = h('button.btn', { type: 'submit' });
  const box = h('textarea', { id: 'links', rows: 4, value: form.links, placeholder: 'https://www.amazon.com/dp/…', oninput: (e) => { form.links = e.target.value; paint(); } });
  const help = h('p.small', { role: 'status' });
  const paint = () => { const n = findAsins(form.links).length; go.textContent = n ? `Check ${plural(n, 'product')} (${n} ${n === 1 ? 'credit' : 'credits'} at most)` : 'Check'; go.disabled = !n; help.textContent = n || form.links.trim().length < 10 ? '' : NO_CODE; };
  paint();
  return block('Check products you found yourself', 'Paste Amazon links or product codes, as many as you like.',
    h('form', { onsubmit: (e) => { e.preventDefault(); const list = findAsins(form.links).map((asin) => ({ asin })); withLive(() => start('Your products', async () => list, list.length)); } },
      field('Links or codes', box), help, go));
}
// Links shared from the Amazon app are short ones without the code
const NO_CODE = 'There’s no product code in that link. On the product page, scroll down to the product details, copy the code next to “ASIN” and paste it here. It usually starts with B0.';

// ---- things you already bought ----

function orderForm() {
  const out = h('div', { id: 'orders' });
  const file = h('input', { type: 'file', id: 'order-file', accept: '.csv,text/csv', onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const list = readOrders(await f.text());
    if (!list.length) { fill(out, h('p', 'No products found in that file. Choose the file with “OrderHistory” in its name.')); say(out.textContent); return; }
    owned = list; paintOrders(out); say(out.querySelector('p').textContent);
  } });
  if (owned) paintOrders(out);
  return block('Check what you’ve already bought', 'The cheapest videos are about things you own. On Amazon, open Account, then “Request your data”, and choose your orders. After a few days you’ll get an email with a zip file. Open it and choose Retail.OrderHistory.1.csv here.',
    field('Order history file (.csv)', file, 'The file is read on your device and isn’t saved. Only the product codes you check are looked up.'), out);
}

function readOrders(text) {
  const rows = readCsv(text); const head = (rows[0] || []).map((x) => x.trim().toLowerCase());
  const col = (...names) => names.map((n) => head.findIndex((x) => x === n)).find((i) => i >= 0) ?? -1;
  const asin = col('asin', 'asin/isbn'); const title = col('product name', 'title'); const cost = col('unit price', 'purchase price per unit'); const day = col('order date');
  if (asin < 0) return [];
  const found = new Map();
  for (const r of rows.slice(1)) {
    const id = (r[asin] || '').trim().toUpperCase();
    if (!isAsin(id) || found.has(id)) continue;
    found.set(id, { asin: id, title: title >= 0 ? r[title] : null, price: cost >= 0 ? Number(String(r[cost]).replace(/[^\d.]/g, '')) || null : null, day: day >= 0 ? String(r[day]).slice(0, 10) : '' });
  }
  return [...found.values()];
}

function paintOrders(out) {
  const known = owned.filter((o) => data.product(o.asin)?.usable);
  // More expensive things pay more a sale, and things bought long ago are more often gone from Amazon.
  const age = (o) => { const y = (Date.now() - Date.parse(o.day)) / 3.156e10; return Number.isFinite(y) ? Math.max(0, y) : 3; };
  const rest = owned.filter((o) => !data.product(o.asin) && !tried.has(o.asin)).sort((a, b) => (b.price || 10) * 0.75 ** age(b) - (a.price || 10) * 0.75 ** age(a));
  const n = Math.min(40, rest.length);
  fill(out,
    h('p', `${plural(owned.length, 'product')} in the file. ${known.length ? `${known.length} already in your list.` : ''}`),
    n ? button(`Check the ${n} most promising (${n} credits)`, () => withLive(() => start('Things you’ve bought', async () => rest.slice(0, n), n)), 'go') : null,
    known.length ? h('ol.rows', known.map((o) => data.product(o.asin)).sort((a, b) => b.base.likely - a.base.likely).slice(0, 20).map((s) => row(s, { main: 'base' }))) : null);
}

// ---- by hand ----

const BADGES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 20000, 50000, 100000];
function handForm() {
  const out = h('div.result');
  const el = h('form', { oninput: () => { form.hand = Object.fromEntries(new FormData(el)); }, onsubmit: (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    const [asin] = findAsins(v.link);
    if (!asin) { fill(out, h('p', NO_CODE)); say(NO_CODE); return; }
    const creators = Number(v.creators); const brand = v.brandVideo === 'yes';
    const id = data.keep({
      asin, title: v.title.trim(), brand: null, price: Number(v.price), bought: Number(v.bought), rateKey: v.rate, crumbs: [], category: RATES[v.rate].label,
      variants: Number(v.variants) || 1, videoBadge: brand ? creators + 1 : 0, brandVideos: brand ? 1 : 0, row: Array.from({ length: creators }, () => ({ maker: 'influencer' })), returnedBadge: v.returned === 'on', unavailable: false,
    });
    data.rescore(); form.hand = {};
    fill(out, h('ol.rows', row(data.product(id))), h('p.small', 'It’s in your list now.')); say('It’s in your list now.');
  } },
  h('div.fields',
    field('Product link or code', h('input', { name: 'link', id: 'h-link', required: true })),
    field('Name', h('input', { name: 'title', id: 'h-title', required: true, maxlength: 120 })),
    field('Price $', h('input', { name: 'price', id: 'h-price', type: 'number', min: 1, step: 0.01, required: true, inputmode: 'decimal' })),
    field('“Bought in past month”', h('select', { name: 'bought', id: 'h-bought' }, BADGES.map((b) => h('option', { value: b }, `${count(b)}+`)))),
    field('Category', h('select', { name: 'rate', id: 'h-rate', required: true }, h('option', { value: '' }, 'Choose'), Object.entries(RATES).map(([k, r]) => h('option', { value: k }, `${r.label} (${percent(r.onsite, 2)})`)))),
    field('Sizes and colors', h('input', { name: 'variants', id: 'h-variants', type: 'number', min: 1, value: 1, inputmode: 'numeric' })),
    field('Does the brand have a video?', h('select', { name: 'brandVideo', id: 'h-brand', required: true }, h('option', { value: '' }, 'Choose'), h('option', { value: 'yes' }, 'Yes'), h('option', { value: 'no' }, 'No')), 'Yes if “VIDEO” or a number of videos shows under the photos.'),
    field('Creator videos', h('select', { name: 'creators', id: 'h-creators', required: true }, h('option', { value: '' }, 'Choose'), [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: n }, n === 5 ? '5 or more' : n))), 'Scroll to the row of videos on the page and count those with a creator’s name.')),
  h('label.check', { for: 'h-returned' }, h('input', { type: 'checkbox', name: 'returned', id: 'h-returned' }), 'It says “Frequently returned item”'),
  h('button.btn', { type: 'submit' }, 'Work it out'));
  for (const [k, v] of Object.entries(form.hand)) { if (k === 'returned') el.elements[k].checked = true; else el.elements[k].value = v; }
  return block('Type the numbers in yourself', 'Free, and it needs no connection. Open the product page on Amazon and copy what you see.', el, out);
}

// ---- running a scan ----

// Newer lists have no sales figure, so the first guess is price times how high it ranks.
const byHope = (a, b) => (b.price || 40) * b.rank ** -0.6 - (a.price || 40) * a.rank ** -0.6;
const bySales = (a, b) => (b.price || 0) * (b.bought || 20) ** 0.7 - (a.price || 0) * (a.bought || 20) ** 0.7;

function scanNew() {
  const place = PLACES_SORTED.find((p) => p.id === form.place); const n = Number(form.many);
  start(`New releases: ${place.label}`, async (signal) => (await newReleases(place, signal)).filter((r) => r.asin).sort(byHope), n);
}
function scanSearch() {
  const q = { query: form.q.trim(), min: Number(form.min) || null, max: Number(form.max) || null };
  // A product with more than 5,000 sales a month almost never has a free spot, so those wait their turn.
  start(`Search: ${q.query}`, async (signal) => (await search(q, signal)).sort((a, b) => (a.bought >= 5000) - (b.bought >= 5000) || bySales(a, b)), Number(form.many2));
}

async function start(title, getList, most) {
  if (run?.stop) { toast('A scan is still running.'); return; }
  const stop = new AbortController();
  run = { title, stage: 'list', done: 0, total: 0, seen: [], failed: 0, gone: 0, skipped: 0, note: null, stop };
  paintRun(); say('Scanning…');
  $('find-run').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  try {
    const all = await getList(stop.signal);
    const known = (item) => { const r = data.product(item.asin); return r?.checked && daysSince(r.checked) < FRESH; };
    const old = all.filter(known); const todo = all.filter((x) => !known(x)).slice(0, most);
    run.skipped = old.length; run.seen.push(...old.map((x) => x.asin));
    run.total = todo.length; run.stage = 'pages';
    paintRun();
    await checkMany(todo, (item, page, error) => {
      run.done++; if (!error) tried.add(item.asin);
      if (error) { if (error.code !== 'cancelled') { run.failed++; run.why = error.message; } } else if (!page) run.gone++; else { run.seen.push(item.asin); data.keep(page, item); }
      paintSoon();
    }, stop.signal);
    run.note = null;
  } catch (e) { run.note = e.message; }
  run.stage = 'done'; run.stop = null;
  paintRun(); say([...document.querySelectorAll('#find-run .said, #find-run .problem')].map((p) => p.textContent).join(' '));
  if (owned && $('orders')) paintOrders($('orders'));
}

// While a scan runs, results come in several times a second. Painting them in batches keeps the list still enough to use.
let later = null;
function paintSoon() { later ||= setTimeout(paintRun, 900); }
function paintRun() { clearTimeout(later); later = null; const box = $('find-run'); if (box) repaint(box, () => showRun(box)); }

function showRun(box) {
  if (!run) { fill(box); return; }
  const list = run.seen.map((a) => data.product(a)).filter(Boolean);
  const scoredOnes = list.filter((s) => s.usable).sort((a, b) => b.campaign.likely - a.campaign.likely);
  const blank = list.length - scoredOnes.length;
  const good = scoredOnes.filter((s) => s.verdict === 'buy' || s.verdict === 'campaign').length;
  const busy = run.stage !== 'done';
  const words = [];
  if (run.stage === 'list') words.push('Getting the list…');
  else if (busy) words.push(`${run.done} of ${run.total} checked.`);
  if (scoredOnes.length) words.push(good ? `${good} worth buying with a campaign.` : 'None worth buying so far.');
  if (run.skipped) words.push(`${run.skipped} were checked in the last ${FRESH} days, so they cost nothing.`);
  if (blank) words.push(`${blank} without a price or sales figure.`);
  if (run.gone) words.push(`${run.gone} could not be opened.`);
  if (run.failed) words.push(`${run.failed} failed. ${run.why || ''}`);
  if (!busy && !run.note && !run.total && !run.seen.length) words.push('Nothing found. Try other words, another category or a wider price range.');
  fill(box, h('div.run',
    h('div.listhead', h('h2', run.title), busy ? button('Stop', () => { run.stop.abort(); toast('Stopping after the current ones.'); }, 'small', { id: 'scan-stop' }) : null),
    busy ? h('progress', { value: run.stage === 'list' ? null : run.done, max: run.total || 1, 'aria-label': 'Scan progress' }) : null,
    h('p.said', words.join(' ')),
    run.note ? h('p.problem', run.note) : null,
    scoredOnes.length ? h('ol.rows', scoredOnes.map((s) => row(s))) : null));
}
