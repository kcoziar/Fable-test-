// Creator Connections campaigns: which ones are worth accepting, and which are worth buying for.

import {
  h, $, fill, button, field, price, money, percent, plural, shortDate, toast, copyButton, closeSheet, openSheet, repaint, ymd,
} from './ui.js';
import * as store from './store.js';
import * as data from './data.js';
import { openProduct, saveVideo, setBonus, withLive, spots, spotWords, fromBonus } from './product.js';
import { checkPage, COST } from './scan.js';
import { openAt } from './find.js';
import { askBrand } from './ask.js';
import { parseCampaigns, scoreCampaign, rankCampaigns, beats } from '../engine/campaigns.js';

let form = { text: '' };
export const snapshot = () => form;

const VERDICT = {
  buy: 'Accept, then buy it', film: 'Accept, then film it', join: 'Accept it for the video you have', ask: 'Accept, then ask for a free one', accept: 'Accept, but don’t buy it', check: 'More details needed', skip: 'Skip',
};
const NEXT = { ...VERDICT, buy: 'Buy it, then film it', film: 'Film it', join: 'It pays on the video you have', ask: 'Ask the brand for a free one', accept: 'Don’t buy it', skip: 'Don’t buy it' }; // once you've accepted

export function mount(el, saved) {
  if (saved) form = { ...form, ...saved };
  fill(el,
    h('section.band', h('div.lead', h('h1', 'Rank your campaigns'),
      h('p', 'In Creator Connections, brands add 10% or more to the normal 0.5 to 4%. That’s where most of the money is. Paste the campaigns you can see and find out which deserve a video.'))),
    h('section.wrap.desk', pasteForm(), h('div', { id: 'campaign-list' })),
    h('section.wrap', brands()));
  paintList();
}
export function update() { const box = $('campaign-list'); if (box) repaint(box, paintList); }

const over = (c) => Boolean(c.ends && c.ends < ymd());

// A product can be in several campaigns, but only the best one counts. Returns what became of each.
function keepAll(list) {
  let kept = 0;
  for (const { asin, ...details } of list) {
    const news = Object.fromEntries(Object.entries(details).filter(([, v]) => v != null)); const old = store.get('campaigns', asin);
    // The same campaign with newer details, or another one that you haven't accepted yet?
    const same = old && (news.bonus ?? old.bonus) === old.bonus && (!old.ends || (news.ends ?? old.ends) === old.ends);
    if (old && !same && beats(old, { bonus: old.bonus, ...news }, ymd())) { kept++; continue; }
    const known = same ? { ...old, ...(news.budgetLeft != null ? { emptyOn: undefined } : {}) } : { own: old?.own || false, myCost: old?.myCost ?? null };
    store.change('campaigns', asin, () => ({ own: false, ...known, ...news, added: old?.added || Date.now() }));
    if (same && old.accepted) setBonus(asin, store.get('campaigns', asin));
  }
  return kept;
}

function pasteForm() {
  const go = h('button.btn.go', { type: 'submit' }, 'Rank them');
  const example = ['Commission rate 12%', 'Budget remaining $4,200', 'End date Mar 31, 2027', 'https://www.amazon.com/dp/…'].join('\n');
  const box = h('textarea', { id: 'camp-text', rows: 7, value: form.text, placeholder: example, oninput: (e) => { form.text = e.target.value; } });
  return h('form.way', { onsubmit: (e) => {
    e.preventDefault();
    const list = parseCampaigns(form.text);
    if (!list.length) { toast(NO_CODE); return; }
    const kept = keepAll(list); const added = list.length - kept;
    if (!list.missed) { form.text = ''; box.value = ''; }
    toast([added && `${plural(added, 'campaign')} added.`, kept && `${kept === 1 ? 'One was' : `${kept} were`} left out because you already have a better one for that product.`, list.missed && NO_LINK].filter(Boolean).join(' '));
    $('campaign-list').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } },
  h('h2', 'Paste campaigns'),
  h('p', 'Amazon’s campaign list doesn’t show product codes. Open “View details” for a campaign, copy that text and put the link to its product under it, or all the links if it has several. Do the same for as many campaigns as you like. Rows from a spreadsheet work, too.'),
  field('Campaigns', box, 'The bonus, the end date and the budget that’s left are picked up. Nothing is sent to Amazon.'), go);
}
const NO_LINK = 'A campaign here has no link the app can read. Open its product page and paste the address you see there under it.';
const NO_CODE = 'No product code found. Put the link to each product under its campaign, or its code, such as B0ABCD1234. The code is in the product details on its page, next to “ASIN”.';

// Campaigns can be searched by brand, so start with the brands that make the best products in the list.
function brands() {
  const by = new Map();
  for (const s of data.list) {
    if (!s.brand || s.verdict === 'skip' || !fromBonus(s)) continue;
    const b = by.get(s.brand) || { brand: s.brand, best: s };
    if (s.gain.campaign > b.best.gain.campaign) b.best = s;
    by.set(s.brand, b);
  }
  const list = [...by.values()].sort((a, b) => b.best.gain.campaign - a.best.gain.campaign).slice(0, 25);
  return h('div.way.narrow', h('h2', 'Brands to look up first'),
    h('p', 'Search for these in Creator Connections. The percentage is the lowest bonus at which buying the product pays off. Many more are worth filming if the brand sends you one: choose “Worth asking for” under ', h('a', { href: '#picks' }, 'Your picks'), '.'),
    h('ul.brands', list.map((b) => h('li', h('b', b.brand), h('span', fromBonus(b.best)), h('button.linklike', { type: 'button', onclick: () => openProduct(b.best.asin) }, b.best.title), copyButton(b.brand, 'Copy name')))));
}

function paintList() {
  const box = $('campaign-list');
  if (!box) return;
  const list = rankCampaigns([...store.all('campaigns')].map(([asin, c]) => scoreCampaign({ asin, ...c, step: store.get('videos', asin)?.status }, data.product(asin))));
  if (!list.length && !store.isReady('campaigns')) { fill(box, h('p.empty', 'Your saved campaigns haven’t loaded yet.')); return; }
  if (!list.length) {
    fill(box, h('div.empty', h('h2', 'No campaigns yet'),
      h('p', 'Can’t see any in your Amazon account? They open after a quarter with $1 in shipped sales or 100 link clicks, and new creators find few of them at first. The guide explains the quickest way in.'), h('p', h('a', { href: '#guide' }, 'Open the guide'))));
    return;
  }
  const ended = list.filter((c) => c.days === 0);
  const groups = [['Not accepted yet', list.filter((c) => !c.accepted)], ['Accepted', list.filter((c) => c.accepted)]].filter(([, items]) => items.length);
  fill(box, h('div.listhead', h('h2', plural(list.length, 'campaign')), ended.length ? button(`Remove ${plural(ended.length, 'ended campaign')}`, () => {
    for (const c of ended) store.change('campaigns', c.asin, () => null);
    toast(`${plural(ended.length, 'campaign')} removed.`);
    box.querySelector('.rows button, a')?.focus({ preventScroll: true });
  }, 'small') : null),
  groups.length === 1 && !list[0].accepted ? h('ol.rows', list.map(line)) : groups.map(([label, items]) => h('section.step', h('h3', `${label} (${items.length})`), h('ol.rows', items.map(line)))));
}

// Accepting happens on Amazon. This only notes it, so that the video's estimate counts the bonus.
function accept(c) {
  const on = !c.accepted;
  store.change('campaigns', c.asin, (old) => ({ ...old, accepted: on ? ymd() : undefined }));
  if (on) { saveVideo(data.product(c.asin)); toast('It’s in My videos, with the bonus.'); } else setBonus(c.asin, null);
}

const answer = (c) => (c.ask && c.verdict === 'accept' ? 'ask' : c.verdict);
const words = (c) => (!c.accepted ? VERDICT[answer(c)] : c.ask && c.verdict === 'buy' ? 'Ask for a free one, or buy it' : NEXT[answer(c)]);

function line(c) {
  const s = data.product(c.asin);
  const facts = [c.bonus ? `${percent(c.bonus, 1)} bonus` : 'No bonus rate', c.earn && `${money(c.perSale)} a sale`, c.myCost != null && !c.own && `costs you ${money(c.myCost)}`, c.salesToCover ? `${plural(c.salesToCover, 'sale')} to cover its cost` : null, c.ends ? `ends ${shortDate(c.ends)}` : 'no end date', c.budgetLeft != null && `${price(c.budgetLeft)} left`, c.slotsLeft != null && `${plural(c.slotsLeft, 'place')} left`];
  return h('li.row.camp', { 'data-asin': c.asin },
    h('div.open',
      s ? h('span.spotbox', spots(s.room), h('small', spotWords(s.room))) : h('span.spotbox', h('small', 'Not checked')),
      h('span.what',
        h(`strong.is-${answer(c)}`, words(c)),
        s ? h('button.linklike', { type: 'button', onclick: () => openProduct(c.asin) }, s.title || c.asin) : h('b', c.asin),
        h('small', facts.filter(Boolean).join(' · ')),
        h('small.note', c.reasons.join(' '))),
      c.earn && c.verdict !== 'skip' ? h('span.money', h('b', money(c.value)), h('small', c.verdict === 'accept' ? 'in a year, if you borrow it or get it free' : c.own ? 'in a year' : 'average profit in a year')) : h('span.money')),
    h('div.actions',
      s ? null : button('Type it in', () => openAt('h-title', c.asin), 'small'),
      s ? null : button(`Check product (${COST.page} credit)`, (e) => withLive(() => look(c.asin, e.target)), 'small'),
      c.accepted && c.ask ? button('Ask for a free one', () => openSheet({ title: 'Ask the brand for a free one', body: h('section.ask', askBrand(s, c)) }), 'small') : null,
      button('Edit', () => edit(c), 'small'),
      c.accepted || (s?.usable && c.bonus && c.verdict !== 'skip') ? button(c.accepted ? 'Accepted' : 'I’ve accepted it', () => accept(c), 'small.done', { 'aria-pressed': c.accepted ? 'true' : 'false' }) : null));
}

async function look(asin, b) {
  b.disabled = true; b.textContent = 'Checking…';
  try {
    const page = await checkPage(asin);
    if (page) data.keep(page); else toast('Amazon didn’t show this product page. Check the code.');
  } catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = `Check product (${COST.page} credit)`; }
}

function edit(c) {
  const input = (name, props) => h('input', { name, id: `c-${name}`, ...props }); const normal = data.product(c.asin)?.cost;
  openSheet({
    title: data.product(c.asin)?.title || c.asin,
    body: h('form', { id: 'camp-edit', onsubmit: (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.target)); const number = (x) => (x === '' || x == null ? null : Number(x));
      store.change('campaigns', c.asin, (old) => ({ ...old, bonus: v.bonus ? Number(v.bonus) / 100 : null, ends: v.ends || null, budgetLeft: number(v.budget), slotsLeft: number(v.slots), own: v.own === 'on', myCost: number(v.cost), emptyOn: number(v.budget) === (c.budgetLeft ?? null) ? old?.emptyOn : undefined }));
      if (c.accepted) setBonus(c.asin, v.bonus ? store.get('campaigns', c.asin) : null);
      closeSheet();
    } },
    h('div.fields',
      field('Bonus %', input('bonus', { type: 'number', min: 1, max: 60, step: 'any', inputmode: 'decimal', value: c.bonus ? Math.round(c.bonus * 1000) / 10 : '' })),
      field('Ends', input('ends', { type: 'date', value: c.ends || '' })),
      field('Budget left $', input('budget', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: c.budgetLeft ?? '' })),
      field('Places left', input('slots', { type: 'number', min: 0, inputmode: 'numeric', value: c.slotsLeft ?? '' }))),
    field('Your cost $', input('cost', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: c.myCost ?? '' }), `Only if you’d pay less than the normal price, because it’s used or the brand gives you a discount. Enter what you’d pay, less what you’d get when you sell it again. If you’d pay $60 and get $40 back, enter 20.${normal ? ` Left empty, the app counts ${money(normal)}.` : ''}`),
    h('label.check', { for: 'c-own' }, Object.assign(h('input', { type: 'checkbox', name: 'own', id: 'c-own' }), { checked: Boolean(c.own) }), 'I have this product, can borrow it or get it free')),
    foot: [h('button.btn.go', { type: 'submit', form: 'camp-edit' }, 'Save'), button('Remove campaign', () => { store.change('campaigns', c.asin, () => null); if (c.accepted && !over(c)) setBonus(c.asin, null); closeSheet(); }, 'quiet')],
  });
}
