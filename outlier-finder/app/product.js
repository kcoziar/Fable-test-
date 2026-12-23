// How one product looks in a list, and the panel that explains it.

import {
  h, svg, button, link, copyButton, openSheet, closeSheet, toast, price, money, count, percent, plural, shortDate, monthName,
} from './ui.js';
import * as store from './store.js';
import * as data from './data.js';
import { checkPage, COST } from './scan.js';
import { ASSUMPTIONS, TOP_SPOTS } from '../engine/score.js';
import { RATES } from '../engine/rates.js';
import { brief } from '../engine/brief.js';

export const amazonUrl = (asin) => `https://www.amazon.com/dp/${asin}?psc=1`;
export const isAsin = (id) => /^[A-Z0-9]{10}$/.test(id || '');

// ---- the five creator spots ----

export function spotWords(room) {
  const free = TOP_SPOTS - (room.taken ?? 0);
  return {
    open: `${free} of 5 spots free`, nearly: `${free} of 5 spots free`, full: 'No free spots', unclear: 'Spots unclear', none: 'No gallery yet', closed: 'Closed to creators',
  }[room.state];
}

export function spots(room, size = 1) {
  const kind = (i) => (['open', 'nearly', 'full'].includes(room.state) ? (i < room.taken ? 'taken' : 'free') : room.state);
  const tiles = [0, 1, 2, 3, 4].map((i) => {
    const x = 1 + i * 24.5; const k = kind(i);
    return svg('g', { class: `spot ${k}` },
      svg('rect', { x, y: 1, width: 20, height: 28, rx: 4 }),
      k === 'taken' ? svg('path', { d: `M${x + 7} 10.5v9l7-4.5z` }) : null,
      k === 'free' ? svg('path', { d: `M${x + 10} 10v10M${x + 5} 15h10` }) : null);
  });
  // The same words always stand next to it
  return svg('svg', { class: 'spots', viewBox: '0 0 120 30', width: 120 * size, height: 30 * size, 'aria-hidden': 'true' }, tiles);
}

// ---- one line of a list ----

export function when(s) {
  const t = s.timing;
  if (!t || t.state === 'all') return null;
  return t.state === 'on' ? `In season until ${shortDate(t.date)}` : `Film by ${shortDate(t.date)}`;
}

// The campaign bonus that would make buying it worthwhile, when that is something campaigns really pay.
export function fromBonus(s) {
  const roomy = s.room.state === 'open' || s.room.state === 'nearly';
  return s.usable && roomy && s.needs <= 0.3 ? percent(Math.max(ASSUMPTIONS.campaignBonus, Math.ceil(s.needs * 100) / 100)) : null;
}

const multiple = (s) => (s.multiple >= 1.5 ? `${s.multiple >= 10 ? Math.round(s.multiple) : s.multiple.toFixed(1)}× the typical product` : null);

export function row(s, { main = 'campaign', action = saveButton(s), note } = {}) {
  const has = (f) => s.flags?.includes(f);
  const amount = {
    gain: () => [s.gain.campaign, 'profit in a year with a campaign', `${money(s.campaign.likely)} a month at first`],
    campaign: () => [s.campaign.likely, 'a month at first with a campaign', `${money(s.base.likely)} without`],
    base: () => [s.base.likely, 'a month at first, no campaign', `${money(s.campaign.likely)} with one`],
    needs: () => [fromBonus(s) || 'No', fromBonus(s) ? 'campaign needed to buy it' : 'don’t buy it', `${money(s.campaign.likely)} a month at first at 10%`],
  }[main];
  const [big, label, other] = s.usable ? amount() : [];
  const tags = [multiple(s), when(s), main !== 'needs' && s.verdict === 'own' && fromBonus(s) && `Buy it if a campaign pays ${fromBonus(s)}`, has('fillingFast') && 'Filling up fast', has('newListing') && `Listed ${s.listed}`, has('bulky') && 'Big item', s.from === 'you' && 'Checked by you'];
  return h('li.row', { 'data-asin': s.asin },
    h('button.open', { type: 'button', onclick: () => openProduct(s.asin) },
      h('span.spotbox', spots(s.room), h('small', spotWords(s.room))),
      h('span.what',
        h('b', s.title || s.asin),
        h('small', [price(s.price), s.bought ? `${count(s.bought)}+ bought last month` : 'Sales not shown', s.category].filter(Boolean).join(' · ')),
        note ? h('small.note', note) : null,
        h('span.tags', tags.filter(Boolean).map((t) => h('span', t)))),
      s.usable ? h('span.money', h('b', typeof big === 'string' ? big : money(big)), h('small', label), h('small', other)) : h('span.money', h('small', 'Can’t be scored yet'))),
    action);
}

// ---- saving ----

// The estimate is kept without the adjustment to your own results, so those can be judged by it later.
export function saveVideo(s, bonus = store.get('campaigns', s.asin)?.bonus) {
  const pay = bonus ? s.rate + bonus : s.rate;
  store.change('videos', s.asin, (old) => old || {
    title: s.title, price: s.price, status: 'film', added: Date.now(), campaign: bonus || undefined,
    predicted: s.usable ? (s.units.likely * s.price * pay) / data.ownResults().scale : null, // as if you were an experienced creator
  });
}
export function saveButton(s) {
  const saved = () => store.all('videos').has(s.asin);
  const b = button('', () => {
    if (saved()) {
      const v = store.get('videos', s.asin);
      if (v.status !== 'film' || v.earned != null || v.note) { toast('It’s in My videos. Remove it there if you no longer want it.'); return; }
      store.change('videos', s.asin, () => null);
    } else { saveVideo(s); toast('Added to My videos.'); }
    paint();
  }, 'save');
  const paint = () => {
    b.textContent = saved() ? 'Saved' : 'Save';
    b.setAttribute('aria-pressed', saved());
    b.setAttribute('aria-label', `${saved() ? 'Saved' : 'Save'}: ${s.title || s.asin}`);
  };
  paint();
  return b;
}

// ---- the explanation ----

const VERDICTS = {
  buy: 'Worth buying, even on the normal commission',
  campaign: 'Buy it once a campaign accepts you',
  own: 'Film it if you have it or can borrow it',
  skip: 'Leave this one',
};
export const verdictTitle = (s) => VERDICTS[s.verdict] || 'Not enough numbers yet';

function verdictReason(s) {
  if (!s.usable) return 'Amazon didn’t show a price or sales figure. Add them under Find more, or check again later.';
  const months = (n) => (n > 60 ? 'more than five years' : `about ${plural(Math.max(1, Math.round(n)), 'month')}`);
  if (s.verdict === 'buy') return `It should pay for itself in ${months(s.payback.base)} and leave about ${money(s.gain.base)} after a year. A campaign would raise that to about ${money(s.gain.campaign)}.`;
  if (s.verdict === 'campaign') return `With a 10% campaign it should pay for itself in ${months(s.payback.campaign)} and leave about ${money(s.gain.campaign)} after a year. Without one it ${Number.isFinite(s.payback.base) ? `would take ${months(s.payback.base)}` : 'never would'}, so don’t buy it before a campaign accepts you.`;
  if (s.verdict === 'own') {
    return s.room.state === 'full' || s.room.state === 'unclear'
      ? 'It sells, but there is no clear spot for your video. That’s fine when filming costs you nothing, and a poor reason to spend money.'
      : fromBonus(s) ? `It’s worth a video if you have it. Buy it only if a campaign pays ${fromBonus(s)} or more.`
        : 'It’s worth a video, but buying it would leave you little or nothing.';
  }
  if (s.returnedBadge) return 'Amazon marks it as frequently returned. Every return cancels your commission.';
  if (s.unavailable) return 'It’s out of stock.';
  if (s.room.state === 'closed') return 'This brand’s galleries don’t show creator videos, so yours would hardly be seen.';
  return `It would bring in less than ${Math.round(ASSUMPTIONS.worthFilming * 100)} cents a month, which isn’t worth the time it takes to film.`;
}

function roomText(s) {
  const r = s.room; const n = r.influencers;
  const others = `${n}${r.more ? ' or more' : ''} creator ${n === 1 && !r.more ? 'video' : 'videos'}`;
  const pace = r.recent ? ` ${plural(r.recent, 'creator')} added one in the 60 days before this check.` : '';
  return {
    open: `${n ? `Only ${others} so far` : 'No creator has a video here yet'}. Amazon shows up to five beside the product photos, so there is room for yours.${pace}`,
    nearly: `${others} so far. Amazon shows up to five beside the product photos, so the room is nearly gone.${pace}`,
    full: `${others} compete for five spots. Newer videos do push out older ones, but it’s a gamble.${pace}`,
    unclear: `There are many videos here and Amazon doesn’t show how many are from creators. Look at the product page and count the videos marked with a person’s name.${pace}`,
    none: 'The brand has no video of its own here, and until it does Amazon shows no video gallery beside the photos. Yours would only appear in a row far down the page.',
    closed: 'Creator videos aren’t shown in this brand’s gallery.',
  }[r.state];
}

function demandText(s) {
  if (!s.bought) return 'Amazon shows no sales figure for this product.';
  const parts = [`${count(s.bought)}+ people bought it in the month before the check.`];
  if (s.change >= 1.2) parts.push(`Its better months are ahead: expect about ${s.change.toFixed(1)} times that in the months after you film.`);
  else if (s.change <= 0.8) parts.push(`That was a strong month. Expect about ${percent(s.change)} of that in the months after you film.`);
  if (s.flags.includes('rising')) parts.push(`Searches for this kind of product grew ${percent(s.trend)} in a year.`);
  if (s.flags.includes('fading')) parts.push(`Searches for this kind of product fell ${percent(-s.trend)} in a year.`);
  return parts.join(' ');
}

const WARNINGS = {
  manyBrandVideos: (s) => `The brand has ${s.room.brandVideos} videos of its own, and those play before yours.`,
  manyVariants: (s) => `It comes in ${s.variants} sizes and colors. You’re only paid when the shopper buys the exact one you tagged.`,
  holidaySpike: () => 'Holiday shopping lifted last month’s sales. The estimate already allows for the drop afterward.',
  newListing: (s) => `It was listed around ${s.listed}. New products can take off or vanish, so check that it’s still selling before you buy.`,
  rateGuess: () => 'The commission rate is a guess from its category. Your first earnings report shows the real one.',
  manySellers: () => 'Several sellers offer it. A campaign only pays when the shopper buys from the seller who runs the campaign.',
  bulky: () => 'It’s big or heavy. Think about space, delivery and how you’d resell it.',
  healthClaims: () => 'Don’t make health or safety claims. Say what it does and what using it was like.',
  kids: () => 'A child may only be in the video together with an adult.',
  fillingFast: () => 'Creators are filling the spots quickly. Count the videos again before you spend money.',
};
export const warnings = (s) => (s.flags || []).map((f) => WARNINGS[f]?.(s)).filter(Boolean);

function numbers(s) {
  const item = (label, value, small) => h('div', h('dt', label), h('dd', value), h('dd.small', small));
  const back = percent(1 - s.cost / s.price);
  return h('dl.numbers',
    item('Normal commission', `${money(s.base.likely)} a month at first`, `${money(s.perSale.base)} a sale at ${percent(s.rate, 2)}, from about ${s.units.likely < 1.5 ? plural(1, 'sale') : `${Math.round(s.units.likely)} sales`}`),
    item('With a 10% campaign', `${money(s.campaign.likely)} a month at first`, `${money(s.perSale.campaign)} a sale`),
    item('Filming it costs you', money(s.cost), `${price(s.price)}, less about ${back} when you resell it`),
    item('Sales to cover that', `${Math.ceil(s.cost / (s.perSale.campaign * (1 - ASSUMPTIONS.returns)))} with a campaign`, `${Math.ceil(s.cost / (s.perSale.base * (1 - ASSUMPTIONS.returns)))} without`));
}

function seasonStrip(s) {
  const season = data.seasons[s.type];
  if (!season) return null;
  const top = Math.max(...season.months); const best = s.season;
  const inPeak = (i) => best.seasonal && ((i - best.start + 12) % 12) < 3;
  return h('figure.season',
    h('figcaption', best.seasonal ? `Busiest in ${best.label}` : best.strength >= 1.15 ? `Wanted all year, a little more in ${best.label}` : 'Wanted all year'),
    h('div.bars', { role: 'img', 'aria-label': `Searches for ${s.type} by month: ${season.months.map((m, i) => `${monthName(i)} ${percent(m)}`).join(', ')} of an average month` },
      season.months.map((m, i) => h(`span${inPeak(i) ? '.peak' : ''}`, { title: `${monthName(i)}: ${percent(m)} of an average month` },
        h('i', { style: `height:${Math.max(4, (m / top) * 64)}px` }), h('small', monthName(i)[0])))),
    h('small', `Google Trends: searches for “${s.type}” in the US, 2022 to 2025. ${when(s) ? `${when(s)}.` : ''}`));
}

function buyList(s) {
  return h('section', h('h3', 'Before you spend money'), h('ol',
    h('li', s.verdict === 'campaign' ? `Search for ${s.brand || 'the brand'} in Creator Connections. Accept a campaign for this product that has at least 60 days left. No campaign, no purchase.` : `Search for ${s.brand || 'the brand'} in Creator Connections anyway. A campaign would raise each sale from ${money(s.perSale.base)} to ${money(s.perSale.campaign)} or more.`),
    h('li', 'Open the product page and read the star rating and the worst reviews. If people send it back, you lose the commission.'),
    h('li', 'Count the creator videos again. If all five spots are taken now, leave it.'),
    h('li', 'Check how you would resell it afterward, and that it hasn’t been recalled (cpsc.gov/Recalls).')));
}

function filming(s) {
  const b = brief(s);
  return h('section.brief',
    h('h3', 'Your filming plan'),
    h('p', h('b', 'The question buyers have: '), b.question),
    h('p', h('b', 'First two seconds: '), b.open),
    h('h4', 'What to do, and what viewers should see'),
    h('ol', b.tests.map((t) => h('li', h('b', t.do), h('div', t.show)))),
    h('p', h('b', 'To compare: '), b.compare),
    h('p', h('b', 'Take care: '), b.care),
    h('h4', 'Titles to choose from'),
    h('ul.titles', b.titles.map((t) => h('li', h('span', t), copyButton(t)))),
    h('p.small', 'Film for at least 30 seconds. Say out loud that you may earn a commission, and put it on screen. No prices, discounts or music.'));
}

export function openProduct(asin) {
  const s = data.product(asin);
  if (!s) return;
  const real = isAsin(s.asin);
  const again = button(`Recheck (${COST.page} credit)`, () => withLive(() => recheck(s, again)), 'quiet');
  openSheet({
    title: s.title || s.asin,
    body: [
      h('p.facts', [s.brand, price(s.price), s.category, RATES[s.rateKey]?.label && `pays as ${RATES[s.rateKey].label}`].filter(Boolean).join(' · ')),
      h(`div.verdict.${s.verdict || 'none'}`, h('strong', verdictTitle(s)), h('p', verdictReason(s))),
      real ? h('p.links', link(amazonUrl(s.asin), 'See it on Amazon'), h('span', 'Product code ', h('code', s.asin)), copyButton(s.asin, 'Copy code')) : null,
      s.usable ? [numbers(s), h('p.small', `These are averages over many videos. The app assumes that earnings then fade by 13% a month. A single video could start anywhere from ${money(s.base.low)} to ${money(s.base.high)} a month on the normal commission. Most end up low and a few do very well.`)] : null,
      h('section', h('h3', spotWords(s.room)), spots(s.room, 1.7), h('p', roomText(s))),
      h('section', h('h3', 'Demand'), h('p', demandText(s)), s.usable ? seasonStrip(s) : null),
      warnings(s).length ? h('section', h('h3', 'Good to know'), h('ul', warnings(s).map((w) => h('li', w)))) : null,
      s.verdict === 'buy' || s.verdict === 'campaign' ? buyList(s) : null,
      filming(s),
      real ? h('section', h('h3', 'When you upload'), h('p', 'Tag this exact product code: ', h('code', s.asin), '. You’re only paid for the size and color you tag.')) : null,
      h('p.small', s.checked ? `Numbers read on ${shortDate(s.checked)}${s.ageDays > 30 ? `, ${s.ageDays} days ago. Check again before you buy` : ''}.` : ''),
    ],
    foot: [saveButton(s), real ? again : null, hideButton(s)],
  });
}

function hideButton(s) {
  const hidden = store.prefs().hidden.includes(s.asin);
  return button(hidden ? 'Show again' : 'Not for me', () => {
    store.setPrefs((old) => { const rest = old.hidden.filter((a) => a !== s.asin); return { hidden: hidden ? rest : [...rest, s.asin] }; });
    closeSheet();
    toast(hidden ? 'It’s back in your list.' : 'Hidden. Choose “Hidden” above the list to bring it back.');
  }, 'quiet');
}

async function recheck(s, b) {
  b.disabled = true; b.textContent = 'Checking…';
  try {
    const page = await checkPage(s.asin);
    if (!page) { toast('Amazon didn’t show this product page. It may have been removed.'); return; }
    data.keep(page, s);
    data.rescore();
    openProduct(s.asin);
    toast(page.price ? 'Up to date.' : 'Checked. Amazon hid the price, so the old one is still used.');
  } catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = `Recheck (${COST.page} credit)`; }
}

// ---- permission for live checks ----

export function liveNotice(accept, decline) {
  return h('div.notice',
    h('h3', 'Turn on live checks?'),
    h('p', 'A live check reads Amazon’s public product pages through your own Firecrawl account. A list costs 5 credits and each product 1 credit.'),
    h('p', 'Amazon’s conditions don’t allow automated tools to collect data from its site, so this is your decision. The checks never sign in to Amazon and never touch your Associates account. You can also look at a product page yourself and type in the numbers.'),
    h('div.actions', button('Turn on live checks', accept, 'go'), button('Keep them off', decline, 'quiet')));
}

export function withLive(run) {
  if (store.prefs().live) { run(); return; }
  openSheet({
    title: 'Live checks', body: liveNotice(() => { store.setPrefs({ live: true }); closeSheet(); run(); }, closeSheet),
  });
}
