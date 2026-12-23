// Creator Connections campaigns: which ones are worth accepting, and which are worth buying for.

import {
  h, $, fill, button, field, price, money, percent, plural, shortDate, toast, copyButton, closeSheet, openSheet,
} from './ui.js';
import * as store from './store.js';
import * as data from './data.js';
import { openProduct, saveVideo, withLive, spots, spotWords, isAsin } from './product.js';
import { checkPage, COST } from './scan.js';
import { parseCampaigns, scoreCampaign, rankCampaigns, findAsins } from '../engine/campaigns.js';

let form = { text: '' };
export const snapshot = () => form;

const VERDICT = {
  buy: 'Accept, then buy it', film: 'Accept, then film it', accept: 'Accept, but don’t buy it', check: 'More details needed', skip: 'Skip',
};

export function mount(el, saved) {
  if (saved) form = { ...form, ...saved };
  fill(el,
    h('section.band', h('div.lead', h('h1', 'Rank your campaigns'),
      h('p', 'In Creator Connections, brands add 10% or more to the normal 1 to 4%. That’s where most of the money is. Paste the campaigns you can see and find out which deserve a video.'))),
    h('section.wrap.two', pasteForm(), brands()),
    h('section.wrap', { id: 'campaign-list' }));
  paintList();
}
export function update(what) { if (what !== 'videos') paintList(); }

function pasteForm() {
  const go = h('button.btn.go', { type: 'submit' }, 'Rank them');
  const box = h('textarea', { id: 'camp-text', rows: 7, value: form.text, placeholder: 'https://www.amazon.com/dp/…  12%  ends Mar 31, 2027  budget left $4,200', oninput: (e) => { form.text = e.target.value; } });
  return h('form.way', { onsubmit: (e) => {
    e.preventDefault();
    const list = parseCampaigns(form.text);
    if (!list.length) { toast('No product codes found. Paste the link to each product, or its code, such as B0ABCD1234.'); return; }
    for (const { asin, ...c } of list) store.change('campaigns', asin, (old) => ({ own: false, ...old, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v != null)), added: old?.added || Date.now() }));
    form.text = ''; box.value = '';
    toast(`${plural(list.length, 'campaign')} added.`);
  } },
  h('h2', 'Paste campaigns'),
  h('p', 'Copy them from the campaign list or a spreadsheet. Each one needs the product’s link or code. The bonus, end date and budget are picked up if they’re there.'),
  field('Campaigns', box, 'They stay in this page. Nothing is sent to Amazon.'), go);
}

// Campaigns can be searched by brand, so start with the brands that make the best products in the list.
function brands() {
  const by = new Map();
  for (const s of data.list) {
    if (!s.brand || !['buy', 'campaign'].includes(s.verdict)) continue;
    const b = by.get(s.brand) || { brand: s.brand, best: s, n: 0 };
    b.n++; if (s.campaign.likely > b.best.campaign.likely) b.best = s;
    by.set(s.brand, b);
  }
  const list = [...by.values()].sort((a, b) => b.best.campaign.likely - a.best.campaign.likely).slice(0, 12);
  return h('div.way', h('h2', 'Brands to look up first'),
    h('p', 'Search for these in Creator Connections. They make the products with the best room and sales in your list.'),
    h('ul.brands', list.map((b) => h('li', h('b', b.brand), h('button.linklike', { type: 'button', onclick: () => openProduct(b.best.asin) }, b.best.title), copyButton(b.brand, 'Copy name')))));
}

function paintList() {
  const box = $('campaign-list');
  if (!box) return;
  const list = rankCampaigns([...store.all('campaigns')].map(([asin, c]) => scoreCampaign({ asin, ...c }, data.product(asin))));
  if (!list.length) {
    fill(box, h('div.empty', h('h2', 'No campaigns yet'),
      h('p', 'Can’t see any in your Amazon account? They open once you’ve had $1 in shipped sales or 100 link clicks in a quarter. The guide explains the quickest way there.'), h('p', h('a', { href: '#guide' }, 'Open the guide'))));
    return;
  }
  fill(box, h('div.listhead', h('h2', plural(list.length, 'campaign')), button('Remove ended ones', () => {
    const ended = list.filter((c) => c.days === 0);
    for (const c of ended) store.change('campaigns', c.asin, () => null);
    toast(ended.length ? `${plural(ended.length, 'campaign')} removed.` : 'None have ended.');
  }, 'small')), h('ol.rows', list.map(line)));
}

function line(c) {
  const s = data.product(c.asin);
  const facts = [c.bonus ? `${percent(c.bonus, 1)} bonus` : 'No bonus rate', c.ends ? `ends ${shortDate(c.ends)}` : 'no end date', c.budgetLeft != null && `${price(c.budgetLeft)} left`, c.slotsLeft != null && `${plural(c.slotsLeft, 'place')} left`];
  return h('li.row.camp', { 'data-asin': c.asin },
    h('div.open',
      s ? h('span.spotbox', spots(s.room), h('small', spotWords(s.room))) : h('span.spotbox', h('small', 'Not checked')),
      h('span.what',
        h(`strong.is-${c.verdict}`, VERDICT[c.verdict]),
        s ? h('button.linklike', { type: 'button', onclick: () => openProduct(c.asin) }, s.title || c.asin) : h('b', c.asin),
        h('small', facts.filter(Boolean).join(' · ')),
        h('small.note', c.reasons.join(' '))),
      c.earn ? h('span.money', h('b', money(c.profit)), h('small', c.own ? 'expected in 6 months' : 'expected in 6 months, after its cost'), h('small', `${money(c.perSale)} a sale${c.salesToCover ? `, ${plural(c.salesToCover, 'sale')} to cover it` : ''}`)) : h('span.money')),
    h('div.actions',
      s ? null : button(`Check product (${COST.page} credit)`, (e) => withLive(() => look(c.asin, e.target)), 'small'),
      button('Edit', () => edit(c), 'small'),
      s && c.verdict !== 'skip' ? button(store.all('videos').has(c.asin) ? 'In My videos' : 'Add to My videos', (e) => { saveVideo(s, { campaign: c.bonus }); e.target.textContent = 'In My videos'; }, 'small') : null));
}

async function look(asin, b) {
  b.disabled = true; b.textContent = 'Checking…';
  try {
    const page = await checkPage(asin);
    if (page) data.keep(page); else toast('Amazon didn’t show this product page. Check the code.');
  } catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = `Check product (${COST.page} credit)`; }
}

function edit(c) {
  const input = (name, props) => h('input', { name, id: `c-${name}`, ...props });
  openSheet({
    title: data.product(c.asin)?.title || c.asin,
    body: h('form', { id: 'camp-edit', onsubmit: (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.target)); const number = (x) => (x === '' || x == null ? null : Number(x));
      store.change('campaigns', c.asin, (old) => ({ ...old, bonus: v.bonus ? Number(v.bonus) / 100 : null, ends: v.ends || null, budgetLeft: number(v.budget), slotsLeft: number(v.slots), own: v.own === 'on' }));
      closeSheet();
    } },
    h('div.fields',
      field('Bonus %', input('bonus', { type: 'number', min: 1, max: 60, step: 0.5, inputmode: 'decimal', value: c.bonus ? Math.round(c.bonus * 1000) / 10 : '' })),
      field('Ends', input('ends', { type: 'date', value: c.ends || '' })),
      field('Budget left $', input('budget', { type: 'number', min: 0, inputmode: 'numeric', value: c.budgetLeft ?? '' })),
      field('Places left', input('slots', { type: 'number', min: 0, inputmode: 'numeric', value: c.slotsLeft ?? '' }))),
    h('label.check', { for: 'c-own' }, Object.assign(h('input', { type: 'checkbox', name: 'own', id: 'c-own' }), { checked: Boolean(c.own) }), 'I already have this product or can borrow it')),
    foot: [h('button.btn.go', { type: 'submit', form: 'camp-edit' }, 'Save'), button('Remove campaign', () => { store.change('campaigns', c.asin, () => null); closeSheet(); }, 'quiet')],
  });
}
