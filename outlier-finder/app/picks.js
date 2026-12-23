// The ranked list, set up for wherever you are on the way to your first campaigns.

import {
  h, $, fill, button, select, check, field, money, percent, price, plural, repaint, shortDate,
} from './ui.js';
import { saveCsv, canDownload } from './csv.js';
import * as store from './store.js';
import * as data from './data.js';
import { row, spots, when, amazonUrl, spotWords, fromBonus } from './product.js';
import { openAt } from './find.js';
import { ROOMS } from '../engine/rooms.js';
import { spend } from '../engine/budget.js';

const STAGES = [
  { id: 'start', label: 'Not approved yet', small: 'Film what you own', show: 'own', sort: 'popular', orders: true,
    title: 'Film three things you already own',
    text: 'Amazon approves you after checking at least three of your videos, so don’t buy anything yet. Look for things you own below. Anything else at home that Amazon sells works too.' },
  { id: 'approved', label: 'Approved, no campaigns yet', small: 'Film what you own, best first', show: 'own', sort: 'base', orders: true,
    title: 'Film what you own, best first',
    text: 'Brand campaigns open once you’ve had $1 in shipped sales or 100 link clicks in a quarter. Until then keep your spending low and get many videos live.' },
  { id: 'campaigns', label: 'I can join campaigns', small: 'Buy and film', show: 'worth', sort: 'gain',
    title: 'Buy these once a campaign accepts you',
    text: 'Look up the brand in Creator Connections first. Accept a campaign that pays 10% or more and has at least 60 days left, then order the product.' },
];

const SHOW = [['worth', 'Worth buying'], ['bonus', 'Worth buying at 20%'], ['own', 'Only if you have it'], ['skip', 'Not worth filming'], ['all', 'Everything'], ['hidden', 'Hidden']];
const SORTS = [['gain', 'Most profit'], ['needs', 'Lowest bonus needed'], ['campaign', 'Best with a campaign'], ['base', 'Best without one'], ['payback', 'Pays back fastest'], ['cheap', 'Lowest price'], ['popular', 'Most bought'], ['new', 'Newest on Amazon']];
const PRICES = [['', 'Any price'], ['25', 'Up to $25'], ['50', 'Up to $50'], ['100', 'Up to $100'], ['200', 'Up to $200'], ['300', 'Up to $300']];
const TIMES = [['', 'Any season'], ['now', 'Film within 45 days'], ['all', 'Sells all year']];
const PAGE = 30;

let state = { show: 'worth', sort: 'gain', q: '', room: '', max: '', time: '', small: false, shown: PAGE, budget: '' };
export const snapshot = () => state;

const compare = {
  gain: (a, b) => b.gain.campaign - a.gain.campaign,
  needs: (a, b) => a.needs - b.needs,
  campaign: (a, b) => b.campaign.likely - a.campaign.likely,
  base: (a, b) => b.base.likely - a.base.likely,
  payback: (a, b) => a.payback.campaign - b.payback.campaign,
  cheap: (a, b) => a.price - b.price,
  popular: (a, b) => b.bought - a.bought || b.base.likely - a.base.likely,
  new: (a, b) => (a.listedDays ?? 1e6) - (b.listedDays ?? 1e6),
};
const worth = (s) => s.verdict === 'buy' || s.verdict === 'campaign';
const atTwenty = (s) => worth(s) || (s.verdict === 'own' && fromBonus(s) && s.needs <= 0.2);

function matching() {
  const hidden = new Set(store.prefs().hidden);
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  return data.list.filter((s) => {
    if (state.show === 'hidden') { if (!hidden.has(s.asin)) return false; } else if (hidden.has(s.asin)) return false;
    if (state.show === 'worth' && !worth(s)) return false;
    if (state.show === 'bonus' && !atTwenty(s)) return false;
    if ((state.show === 'own' || state.show === 'skip') && s.verdict !== state.show) return false;
    if (state.room && s.home !== state.room) return false;
    if (state.max && s.price > Number(state.max)) return false;
    if (state.time === 'now' && !['on', 'soon'].includes(s.timing.state)) return false;
    if (state.time === 'all' && s.timing.state !== 'all') return false;
    if (state.small && s.flags.includes('bulky')) return false;
    // For your first videos, leave out things that are hard to film within the rules
    if (store.prefs().stage === 'start' && state.show === 'own' && (s.flags.includes('healthClaims') || s.flags.includes('kids'))) return false;
    const text = `${s.title} ${s.brand || ''} ${s.category || ''} ${s.type || ''} ${s.asin}`.toLowerCase();
    return words.every((w) => text.includes(w));
  }).sort(compare[state.sort]);
}

let root;
let applied = null; // the answer to "Where are you now?" that the list is set up for
const setUp = (id) => {
  applied = id;
  const stage = STAGES.find((x) => x.id === id);
  if (stage) state = { ...state, show: stage.show, sort: stage.sort, shown: PAGE };
};

export function mount(el, saved) {
  root = el;
  if (saved) { state = { ...state, ...saved }; applied = store.prefs().stage; } else setUp(store.prefs().stage);
  fill(root, h('section.band', { id: 'picks-top' }), h('section.wrap', { id: 'picks-controls' }), h('section.wrap', { id: 'picks-list' }));
  paintTop(); paintControls(); paintList();
}

export function update(what) {
  if (what === 'prefs') {
    const { stage } = store.prefs();
    if (stage !== applied) { setUp(stage); paintControls(); }
    paintTop();
  }
  if (what !== 'campaigns') repaint($('picks-list'), paintList);
  const out = $('budget-out');
  if (out?.childElementCount) repaint(out, () => paintSpend(out));
}

function choose(stage) {
  setUp(stage.id);
  store.setPrefs({ stage: stage.id });
  paintTop(); paintControls(); paintList();
}

function paintTop() {
  const now = STAGES.find((x) => x.id === store.prefs().stage);
  const free = data.list.filter((s) => s.verdict !== 'skip' && ['open', 'nearly'].includes(s.room.state)).length;
  fill($('picks-top'),
    h('div.lead',
      h('h1', now ? now.title : `${free} products with room for your video`),
      h('p', now ? now.text : `They sell, and still have a free creator spot. With a 10% campaign, ${data.list.filter(worth).length} of them are worth buying to film. Don’t order anything yet: first say where you are, and the list and the advice will follow.`),
      now?.orders ? button('Check what you’ve bought on Amazon', () => openAt('order-file')) : null),
    h('figure.gallery', spots({ state: 'open', taken: 3 }, 2.1),
      h('figcaption', 'Amazon shows up to five creator videos beside a product’s photos. Orange means nobody has taken that spot yet.')),
    h('div.stages', { role: 'group', 'aria-label': 'Where are you now?' }, STAGES.map((x) => h('button', { type: 'button', id: `stage-${x.id}`, 'aria-pressed': x === now ? 'true' : 'false', onclick: () => choose(x) }, h('b', x.label), h('small', x.small)))));
}

function paintControls() {
  const set = (key) => (value) => { state[key] = value; state.shown = PAGE; paintList(); };
  const box = h('details.filter-box', h('summary', 'Filter and order'), h('div.filters',
      field('Find', h('input', { type: 'search', id: 'pick-q', value: state.q, placeholder: 'Product or brand', oninput: (e) => set('q')(e.target.value) })),
      field('Show', select('pick-show', SHOW, state.show, (v) => {
        // Each of these lists has an order that suits it
        state.sort = { worth: 'gain', bonus: 'needs', own: 'base' }[v] || state.sort; $('pick-sort').value = state.sort;
        set('show')(v); paintBudget();
      })),
      field('Room', select('pick-room', [['', 'Whole house'], ...Object.entries(ROOMS)], state.room, set('room'))),
      field('Price', select('pick-max', PRICES, state.max, set('max'))),
      field('Season', select('pick-time', TIMES, state.time, set('time'))),
      field('Order', select('pick-sort', SORTS, state.sort, set('sort')))),
    check('pick-small', 'Leave out big items', state.small, set('small')));
  box.open = window.innerWidth > 860 || Boolean(state.q || state.room || state.max || state.time);
  fill($('picks-controls'), box,
    h('div', { id: 'pick-budget' }),
    h('div', { id: 'budget-out' }));
  paintBudget();
}

function paintBudget() {
  const box = $('pick-budget'); const out = $('budget-out');
  fill(out);
  if (state.show !== 'worth') { fill(box); return; }
  const input = h('input', { type: 'number', id: 'budget', min: 20, step: 10, inputmode: 'numeric', value: state.budget, placeholder: '500' });
  const back = h('input', { type: 'number', id: 'resale', min: 0, max: 100, step: 5, inputmode: 'numeric', value: Math.round(store.prefs().resale * 100),
    onchange: () => { const n = Number(back.value); if (back.value !== '' && n >= 0 && n <= 100) store.setPrefs({ resale: n / 100 }); } });
  fill(box, h('form.budget', { onsubmit: (e) => { e.preventDefault(); state.budget = input.value; paintSpend(out); } },
    h('span', h('label', { for: 'budget' }, 'I can spend $'), input),
    h('span', h('label', { for: 'resale' }, 'and get back'), back, '% when I resell things'),
    h('button.btn', { type: 'submit' }, 'Choose for me')));
  if (state.budget) paintSpend(out);
}

function paintSpend(out) {
  const budget = Number(state.budget);
  if (!(budget > 0)) { fill(out); return; }
  const best = spend(budget, matching().filter(worth));
  if (!best.list.length) { fill(out, h('p', `Nothing in this list fits into ${price(budget)}. Try a higher amount or fewer filters.`)); return; }
  fill(out, h('div.shopping',
    h('h2', `${plural(best.list.length, 'product')} for ${price(Math.round(best.price))}`),
    h('p', `If every one of them gets a 10% campaign for six months, that should leave about ${money(best.net)} after a year: ${money(best.earn)} in commissions plus ${money(best.resale)} from reselling them, less what you paid. Treat it as a best case.`),
    h('p', 'A few will earn most of it and some nothing. So start with one or two, and buy more once those are earning.'),
    h('ol.rows', best.list.map((s) => row(s, { main: 'gain' })))));
}

function paintList() {
  const items = matching();
  // Show the amount the list is ordered by. Something you own costs nothing, so there it's the plain earnings.
  const buying = state.show === 'worth';
  const main = ['base', 'campaign', 'needs'].includes(state.sort) ? state.sort : buying ? 'gain' : 'base';
  const shown = items.slice(0, state.shown);
  const box = $('picks-list');
  if (!box) return;
  const download = button('Save as spreadsheet', () => saveCsv('outlier-picks.csv', sheet(items)), 'small');
  canDownload().then((ok) => { download.hidden = !ok; });
  fill(box,
    h('div.listhead', h('h2', plural(items.length, 'product')), h('small', `Read from Amazon on ${shortDate(data.summary.date)}`), download),
    h('p.small', `The amounts are averages for one ${data.ownResults().ready ? 'video, based on your own results' : 'video by a beginner'}. Most videos earn less and a few earn far more, so use them to compare products.${main === 'gain' ? ` Profit is what’s left after you buy the product and resell it for about ${percent(store.prefs().resale)} of its price, with a campaign that lasts six months.` : ''}`),
    items.length ? h('ol.rows', shown.map((s) => row(s, { main })))
      : h('p.empty', state.show === 'hidden' ? 'You haven’t hidden anything.' : 'Nothing matches. Remove a filter or search for something else.'),
    items.length > shown.length ? button(`Show ${Math.min(PAGE, items.length - shown.length)} more`, () => { state.shown += PAGE; paintList(); }, 'more') : null);
}

const sheet = (items) => [
  ['Product code', 'Product', 'Brand', 'Price', 'Bought last month (at least)', 'Creator spots', 'Expected a month at first', 'Expected a month at first with a 10% campaign', 'Expected profit after a year if you buy it for a 10% campaign', 'Lowest campaign bonus worth buying it for', 'Advice', 'When', 'Link'],
  ...items.map((s) => [s.asin, s.title, s.brand, s.price, s.bought, spotWords(s.room), s.base.likely.toFixed(2), s.campaign.likely.toFixed(2), s.gain.campaign.toFixed(2), fromBonus(s) || '',
    { buy: 'Buy', campaign: 'Buy with a campaign', own: 'Film if you have it', skip: 'Skip' }[s.verdict], when(s) || 'All year', amazonUrl(s.asin)]),
];
