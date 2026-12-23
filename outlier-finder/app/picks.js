// The ranked list, set up for wherever you are on the way to your first campaigns.

import {
  h, $, fill, button, select, check, field, money, percent, price, plural, repaint, say, shortDate,
} from './ui.js';
import { saveCsv, canDownload } from './csv.js';
import * as store from './store.js';
import * as data from './data.js';
import { row, spots, when, amazonUrl, spotWords, fromBonus } from './product.js';
import { openAt } from './find.js';
import { ROOMS } from '../engine/rooms.js';
import { spend } from '../engine/budget.js';
import { hasRoom, worthAsking } from '../engine/score.js';
import { daysNeeded, scoreCampaign } from '../engine/campaigns.js';

const STAGES = [
  { id: 'start', label: 'Not approved yet', small: 'Film what you own', show: 'own', sort: 'popular', orders: true,
    title: 'Film three things you already own',
    text: () => 'First join the Amazon Influencer Program. Then upload three videos about things you own and sign up for onsite commissions, Amazon’s pay for videos on its product pages. Don’t buy anything yet. For these three it doesn’t matter whether a spot is free, and anything at home that Amazon sells will do.' },
  { id: 'approved', label: 'Approved, no campaigns yet', small: 'Film what you own, best first', show: 'own', sort: 'base', orders: true,
    title: 'Film what you own, best first',
    text: () => 'Brand campaigns open after a quarter with $1 in shipped sales or 100 link clicks, and new creators find few of them at first. So buy nothing to film yet. Film what you own, then what family, friends and neighbors let you use, and get many videos live.' },
  { id: 'campaigns', label: 'I can join campaigns', small: 'Ask or buy, then film', show: 'worth', sort: 'gain', asks: true,
    title: 'Accept a campaign, then get one of these',
    text: () => `Start with products you’ve filmed: their campaigns cost you nothing. For the ones below, open Creator Connections (in Associates Central under Promotions), search for the brand and paste its campaign on the Campaigns page. If the answer is “Accept, then buy it”, accept it and ask the brand for a free one. Order the product only if that fails.${howMuchLonger()} Many more products are worth filming if the brand sends you one.` },
];

// How long campaigns for the products worth buying usually have to run
function howMuchLonger() {
  const months = (bonus) => { const all = data.list.filter(worth).map((s) => daysNeeded(s, bonus)).filter(Boolean).sort((a, b) => a - b); return Math.round(all[all.length >> 1] / 30); };
  const ten = months(0.1); const twenty = months(0.2);
  return ten && twenty ? ` At 10% most campaigns must still run for about ${plural(ten, 'month')} to pay off.` : '';
}

const SHOW = [['worth', 'Worth buying'], ['bonus', 'Worth buying at 20%'], ['ask', 'Worth asking for'], ['own', 'Worth filming if you have it'], ['skip', 'Not worth filming'], ['all', 'Everything'], ['hidden', 'Hidden']];
const SORTS = [['gain', 'Most profit'], ['free', 'Best if it’s free'], ['needs', 'Lowest bonus needed'], ['campaign', 'Best with a campaign'], ['base', 'Best without one'], ['payback', 'Pays back fastest'], ['cheap', 'Lowest price'], ['popular', 'Most bought'], ['new', 'Newest on Amazon']];
const PRICES = [['', 'Any price'], ['25', 'Up to $25'], ['50', 'Up to $50'], ['100', 'Up to $100'], ['200', 'Up to $200'], ['300', 'Up to $300']];
const TIMES = [['', 'Any season'], ['now', 'Film within 45 days'], ['all', 'Sells all year']];
const PAGE = 30;

let state = { show: 'worth', sort: 'gain', q: '', room: '', max: '', time: '', small: false, free: false, shown: PAGE, budget: '' };
export const snapshot = () => state;

const lowest = (f) => (a, b) => Math.min(f(a), 1e6) - Math.min(f(b), 1e6) || b.campaign.likely - a.campaign.likely; // Infinity - Infinity is no order
const compare = {
  gain: (a, b) => b.gain.campaign - a.gain.campaign,
  free: (a, b) => b.ifFree - a.ifFree,
  needs: lowest((s) => s.needs),
  campaign: (a, b) => b.campaign.likely - a.campaign.likely,
  base: (a, b) => b.base.likely - a.base.likely,
  payback: lowest((s) => s.payback.campaign),
  cheap: (a, b) => a.price - b.price,
  popular: (a, b) => b.bought - a.bought || b.base.likely - a.base.likely,
  new: (a, b) => (a.listedDays ?? 1e6) - (b.listedDays ?? 1e6),
};
const worth = (s) => s.verdict === 'buy' || s.verdict === 'campaign';
const atTwenty = (s) => worth(s) || (s.verdict === 'own' && fromBonus(s) && s.needs <= 0.2);

function matching(show = state.show) {
  const hidden = new Set(store.prefs().hidden);
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean).map((w) => [w, w.replace(/s$/, ''), w.replace(/(ch|sh|ss|x|z)es$/, '$1'), w.replace(/ies$/, 'y')].filter((x) => x === w || x.length > 2)); // “toasters” finds a toaster
  return data.list.filter((s) => {
    if (show === 'hidden') { if (!hidden.has(s.asin)) return false; } else if (hidden.has(s.asin)) return false;
    if (show === 'worth' && !worth(s)) return false;
    if (show === 'bonus' && !atTwenty(s)) return false;
    if (show === 'ask' && !worthAsking(s)) return false;
    if (show === 'own' && s.verdict === 'skip') return false;
    if (show === 'skip' && s.verdict !== 'skip') return false;
    if (state.room && s.home !== state.room) return false;
    if (state.max && s.price > Number(state.max)) return false;
    if (state.time === 'now' && !['on', 'soon'].includes(s.timing.state)) return false;
    if (state.time === 'all' && s.timing.state !== 'all') return false;
    if (state.small && s.flags.includes('bulky')) return false;
    if (state.free && !hasRoom(s)) return false;
    // For your first videos, leave out things that are hard to film within the rules
    if (store.prefs().stage === 'start' && show === 'own' && (s.flags.includes('healthClaims') || s.flags.includes('kids'))) return false;
    const text = `${s.title} ${s.brand || ''} ${s.category || ''} ${s.type || ''} ${s.asin}`.toLowerCase();
    return words.every((forms) => forms.some((w) => text.includes(w)));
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
    repaint($('picks-top'), paintTop);
  }
  if (what !== 'campaigns') repaint($('picks-list'), paintList);
  const out = $('budget-out');
  if (out?.childElementCount) repaint(out, () => paintSpend(out));
}

function choose(stage) {
  setUp(stage.id);
  store.setPrefs({ stage: stage.id });
  repaint($('picks-top'), paintTop); paintControls(); paintList();
}

function paintTop() {
  const now = STAGES.find((x) => x.id === store.prefs().stage);
  const free = data.list.filter((s) => s.verdict !== 'skip' && hasRoom(s)).length;
  fill($('picks-top'),
    h('div.lead',
      h('h1', now ? now.title : `${free} products with room for your video`),
      h('p', now ? now.text() : `They sell, and still have a free creator spot. Amazon pays you when shoppers watch your video and buy. Don’t order anything yet: first say where you are, and the list and the advice will follow.`),
      now?.id === 'start' ? h('p', h('a', { href: '#guide' }, 'How to get approved, step by step')) : null,
      now?.orders ? button('Check what you’ve bought on Amazon', () => openAt('order-file')) : null,
      now?.asks ? button(`See ${data.list.filter(worthAsking).length} products to ask brands for`, showAsk) : null),
    h('figure.gallery', spots({ state: 'open', taken: 3 }, 2.1),
      h('figcaption', 'Amazon shows up to five creator videos beside a product’s photos. Orange means nobody has taken that spot yet.')),
    h('div.stages', { role: 'group', 'aria-labelledby': 'stage-ask' }, h('p', { id: 'stage-ask' }, 'Are you approved for Amazon’s onsite commissions?'), STAGES.map((x) => h('button', { type: 'button', id: `stage-${x.id}`, 'aria-pressed': x === now ? 'true' : 'false', onclick: () => choose(x) }, h('b', x.label), h('small', x.small)))));
}

function showAsk() {
  state = { ...state, show: 'ask', sort: 'free', shown: PAGE };
  paintControls(); paintList();
  const top = $('picks-list').querySelector('h2'); top.tabIndex = -1; top.focus({ preventScroll: true }); $('picks-controls').scrollIntoView();
}

function paintControls() {
  const set = (key) => (value) => { state[key] = value; state.shown = PAGE; paintList(); say($('picks-list').querySelector('h2').textContent); };
  const narrow = window.innerWidth <= 860; // there the box is closed, and the search has to be in sight
  const find = field('Search this list', h('input', { type: 'search', id: 'pick-q', value: state.q, placeholder: 'Product or brand', oninput: (e) => set('q')(e.target.value) }));
  const box = h('details.filter-box', h('summary', 'Filter and order'), h('div.filters', narrow ? null : find,
      field('Show', select('pick-show', SHOW, state.show, (v) => {
        // Each of these lists has an order that suits it
        state.sort = { worth: 'gain', bonus: 'needs', ask: 'free', own: 'base' }[v] || state.sort; $('pick-sort').value = state.sort;
        set('show')(v); paintBudget();
      })),
      field('Room', select('pick-room', [['', 'Whole house'], ...Object.entries(ROOMS)], state.room, set('room'))),
      field('Price', select('pick-max', PRICES, state.max, set('max'))),
      field('Season', select('pick-time', TIMES, state.time, set('time'))),
      field('Order', select('pick-sort', SORTS, state.sort, set('sort')))),
    check('pick-free', 'Only with a free spot', state.free, set('free')), check('pick-small', 'Leave out big items', state.small, set('small')));
  box.open = !narrow || Boolean(state.room || state.max || state.time || state.free || state.small);
  fill($('picks-controls'), narrow ? find : null, box,
    h('div', { id: 'pick-budget' }),
    h('div', { id: 'budget-out' }));
  paintBudget();
}

function paintBudget() {
  const box = $('pick-budget'); const out = $('budget-out');
  fill(out);
  if (state.show !== 'worth' || store.prefs().stage !== 'campaigns') { fill(box); return; } // before that, buying anything is too early
  const input = h('input', { type: 'number', id: 'budget', min: 1, step: 'any', inputmode: 'decimal', value: state.budget, placeholder: '500' });
  const back = h('input', { type: 'number', id: 'resale', min: 0, max: 100, step: 'any', inputmode: 'decimal', value: Math.round(store.prefs().resale * 100),
    onchange: () => { const n = Number(back.value); if (back.value !== '' && n >= 0 && n <= 100) store.setPrefs({ resale: n / 100 }); else back.value = Math.round(store.prefs().resale * 100); } });
  fill(box, h('form.budget', { onsubmit: (e) => { e.preventDefault(); state.budget = input.value; paintSpend(out); say(out.querySelector('h2, p')?.textContent || ''); } },
    h('span', h('label', { for: 'budget' }, 'I can spend $'), input),
    h('span', h('label', { for: 'resale' }, 'and resell for'), back, '% of the price'),
    h('button.btn', { type: 'submit' }, 'Choose for me')));
  if (state.budget) paintSpend(out);
}

// Not what you've ordered or filmed already, and not what has only a poor campaign
function toBuy(s) {
  const step = store.get('videos', s.asin)?.status; const campaign = store.get('campaigns', s.asin);
  return worth(s) && (!step || step === 'film') && (!campaign || ['buy', 'check'].includes(scoreCampaign({ asin: s.asin, ...campaign, myCost: null }, s).verdict));
}

function paintSpend(out) {
  const budget = Number(state.budget);
  if (!(budget > 0)) { fill(out); return; }
  const best = spend(budget, matching().filter(toBuy));
  if (!best.list.length) { fill(out, h('p', `Nothing in this list fits into ${price(budget)}. Try a higher amount or fewer filters.`)); return; }
  fill(out, h('div.shopping',
    h('h2', `${plural(best.list.length, 'product')} for ${price(Math.round(best.price))} with sales tax`),
    h('p', `If every one of them has a 10% campaign for six months, that should leave about ${money(best.net)} after a year: ${money(best.earn)} in commissions plus ${money(best.resale)} from reselling them, less what you paid. Treat it as a best case.`),
    h('p', 'Most may lose money and a few earn a lot. So start with one, and buy more once the report inside Creator Connections shows income from it.'),
    h('ol.rows', best.list.map((s) => row(s, { main: 'gain' })))));
}

function paintList() {
  const items = matching();
  // Show the amount the list is ordered by. Something you own costs nothing, so there it's the plain earnings.
  const buying = state.show === 'worth';
  const main = ['base', 'campaign', 'needs', 'free'].includes(state.sort) ? state.sort : { worth: 'gain', ask: 'free' }[state.show] || 'base';
  const shown = items.slice(0, state.shown);
  const box = $('picks-list');
  if (!box) return;
  const download = button('Save as spreadsheet', () => saveCsv('outlier-picks.csv', sheet(items)), 'small');
  canDownload().then((ok) => { download.hidden = !ok; });
  fill(box,
    h('div.listhead', h('h2', plural(items.length, 'product')), h('small', `Read from Amazon on ${shortDate(data.summary.date)}`), download),
    h('p.small', `The amounts are averages for one ${data.ownResults().ready ? 'video, based partly on your own results' : 'video by a beginner'}. Most videos earn less and a few earn far more, so use them to compare products.${main === 'gain' ? ` Profit is what’s left in a year after you buy the product, pay sales tax and resell it for about ${percent(store.prefs().resale)} of its price, with a campaign that lasts six months. Things few people buy used count as worth nothing afterward.` : main === 'free' ? ' These are for the first year, with a campaign that lasts six months, if the brand sends you the product.' : ''}`),
    items.length ? h('ol.rows', shown.map((s) => row(s, { main })))
      : h('p.empty', state.show === 'hidden' && !store.prefs().hidden.length ? 'You haven’t hidden anything.' : state.q && !matching('all').length ? 'Nothing matches. Remove a filter or type it in under Find.' : 'Nothing matches. Remove a filter or search for something else.', state.q && !matching('all').length ? button('Type it in yourself', () => openAt('h-link')) : null),
    items.length > shown.length ? button(`Show ${Math.min(PAGE, items.length - shown.length)} more`, () => { const from = state.shown; state.shown += PAGE; paintList(); box.querySelectorAll('.row .open')[from]?.focus({ preventScroll: true }); }, 'more') : elsewhere(items.length));
}

// Someone who looks for a thing they own should find it, even if it isn't in the part of the list they're on
function elsewhere(n) {
  if (state.show === 'all' || state.show === 'hidden' || (n && !state.q)) return null;
  const more = matching('all').length - n;
  return more > 0 ? h('div.listhead.elsewhere', h('p', `${plural(more, n ? 'more product' : 'product')} in the whole list ${more === 1 ? 'matches' : 'match'}.`),
    h('button.btn', { type: 'button', onclick: () => { state.show = 'all'; state.shown = PAGE; if (['gain', 'free', 'needs', 'payback'].includes(state.sort)) state.sort = 'base'; paintControls(); paintList(); } }, more === 1 ? 'Show it' : 'Show them')) : null;
}

const sheet = (items) => [
  ['Product code', 'Product', 'Brand', 'Price', 'Bought last month (at least)', 'Creator spots', 'Expected a month at first', 'Expected a month at first with a 10% campaign', 'Expected profit after a year if you buy it for a 10% campaign', 'Expected in a year with a 10% campaign if it’s free', 'Lowest campaign bonus worth buying it for', 'Advice', 'When', 'Link'],
  ...items.map((s) => [s.asin, s.title, s.brand, s.price, s.bought, spotWords(s.room), s.base.likely.toFixed(2), s.campaign.likely.toFixed(2), s.gain.campaign.toFixed(2), s.ifFree.toFixed(2), fromBonus(s) || '',
    { buy: 'Buy', campaign: 'Buy with a campaign', own: 'Film if you have it', skip: 'Skip' }[s.verdict], when(s) || 'All year', amazonUrl(s.asin)]),
];
