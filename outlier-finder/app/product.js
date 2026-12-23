// How one product looks in a list, and the panel that explains it.

import {
  h, svg, button, link, copyButton, openSheet, closeSheet, toast, price, money, count, percent, plural, shortDate, monthName, ymd,
} from './ui.js';
import * as store from './store.js';
import * as data from './data.js';
import { checkPage, COST } from './scan.js';
import { ASSUMPTIONS, TOP_SPOTS, hasRoom, worthAsking } from '../engine/score.js';
import { RATES } from '../engine/rates.js';
import { brief } from '../engine/brief.js';
import { daysNeeded } from '../engine/campaigns.js';
import { askBrand } from './ask.js';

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
  return t.state === 'on' ? `In season until ${shortDate(t.date)}` : `${t.state === 'later' ? 'Next season: film' : 'Film'} by ${shortDate(t.date)}`;
}

// The campaign bonus that would make buying it worthwhile, when that is something campaigns really pay.
export function fromBonus(s) {
  return s.usable && s.verdict !== 'skip' && hasRoom(s) && s.needs <= 0.3 ? percent(Math.max(ASSUMPTIONS.campaignBonus, Math.ceil(s.needs * 100) / 100)) : null;
}

// "148 more days at 10%, 101 at 15% or 80 at 20%": how long a campaign must still run before buying pays off
export function howLong(s) {
  const rates = [0.1, 0.15, 0.2, 0.25, 0.3, 0.4].map((bonus) => [bonus, daysNeeded(s, bonus)]).filter(([, days]) => days).slice(0, 3);
  if (rates.length > 1 && rates.every(([, days]) => days === rates[0][1])) return `at least ${rates[0][1]} more days`;
  const words = rates.map(([bonus, days], i) => `${days}${i ? '' : ' more days'} at ${percent(bonus)}`);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0];
}

const multiple = (s) => (s.multiple >= 1.5 ? `${s.multiple >= 10 ? Math.round(s.multiple) : s.multiple.toFixed(1)}× typical earnings` : null);

export function row(s, { main = 'campaign', action = saveButton(s), note } = {}) {
  const has = (f) => s.flags?.includes(f);
  const amount = {
    gain: () => [s.gain.campaign, 'profit in a year with a campaign', `${money(s.campaign.likely)} a month at first`],
    campaign: () => [s.campaign.likely, 'a month at first with a campaign', `${money(s.base.likely)} without`],
    base: () => [s.base.likely, 'a month at first, no campaign', `${money(s.campaign.likely)} with one`],
    free: () => [s.ifFree, 'in a year with a campaign, if it’s free', `${money(s.campaign.likely)} a month at first`],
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

// What an experienced creator's video would earn in its first month at this rate. Your own results are
// judged by it later, so it leaves out the adjustment for them.
const firstMonth = (s, rate) => (s?.usable ? (s.units.likely * s.price * rate) / data.ownResults().scale : null);

export function saveVideo(s) {
  store.change('videos', s.asin, (old) => old || { title: s.title, price: s.price, status: 'film', added: Date.now(), predicted: firstMonth(s, s.rate) });
  const campaign = store.get('campaigns', s.asin);
  if (campaign?.accepted) setBonus(s.asin, campaign);
}

// Keeps a video's bonus in step with the campaign you accepted for it. Without a campaign it stops today.
export function setBonus(asin, campaign) {
  if (!store.all('videos').has(asin)) return;
  store.change('videos', asin, (old) => {
    if (campaign) return { ...old, campaign: campaign.bonus, since: old.since || (campaign.starts > campaign.accepted ? campaign.starts : campaign.accepted), ends: campaign.ends || null, extra: firstMonth(data.product(asin), campaign.bonus) };
    const { campaign: bonus, since, ends, extra, ...rest } = old; const today = ymd();
    return since && since < today ? { ...old, ends: ends && ends < today ? ends : today } : rest;
  });
}
export function saveButton(s) {
  const saved = () => store.all('videos').has(s.asin);
  const b = button('', () => {
    if (saved()) {
      const v = store.get('videos', s.asin);
      if (v.status !== 'film' || v.earned != null) { toast('It’s in My videos. Remove it there if you no longer want it.'); return; }
      store.change('videos', s.asin, (old) => (old && (old.status !== 'film' || old.earned != null) ? undefined : null)); // your lists may still be on their way
    } else { saveVideo(s); toast('Added to My videos.'); }
    paint();
  }, 'save');
  const paint = () => {
    b.textContent = saved() ? 'Saved' : 'Save';
    b.setAttribute('aria-pressed', saved());
    b.setAttribute('aria-label', `${saved() ? 'Saved' : 'Save'}: ${s.title || s.asin}`);
  };
  paint();
  b.repaint = paint; // a save that failed is undone
  return b;
}

// ---- the explanation ----

const VERDICTS = {
  buy: 'Worth buying, even on the normal commission',
  campaign: 'Buy it after you accept a campaign for it',
  own: 'Film it if you have it, borrow it or get it free',
  skip: 'Leave this one',
};
// What a product earns doesn't matter for the first three videos, only that the video is easy to get approved
const firstVideo = (s) => s.verdict === 'skip' && store.prefs().stage === 'start' && !s.flags?.some((f) => f === 'healthClaims' || f === 'kids');
export const verdictTitle = (s) => (firstVideo(s) ? 'Fine for your first three videos' : VERDICTS[s.verdict]) || 'Not enough numbers yet';

function verdictReason(s) {
  if (firstVideo(s)) return 'It would earn little. For your first three videos that doesn’t matter, if you own it.';
  if (!s.usable) return 'Amazon didn’t show a price or sales figure. Add them under Find, or check again later.';
  const months = (n) => (n > 60 ? 'more than five years' : `about ${plural(Math.max(1, Math.round(n)), 'month')}`);
  if (s.verdict === 'buy') return `It should pay for itself in ${months(s.payback.base)} and leave about ${money(s.gain.base)} after a year. A campaign would raise that to about ${money(s.gain.campaign)}.`;
  if (s.verdict === 'campaign') return `With a 10% campaign for six months it should pay for itself in ${months(s.payback.campaign)} and leave about ${money(s.gain.campaign)} after a year, on average. Most videos earn less, so you can lose money. Amazon pays about two months later. Without a campaign, don’t buy it.`;
  if (s.verdict === 'own') {
    if (s.avoid) return 'It’s worth a video if you have it. Don’t buy it, though: see “Good to know” below.';
    return s.room.state === 'full' || s.room.state === 'unclear'
      ? 'It sells, but there is no clear spot for your video. That’s fine when filming costs you nothing, and a poor reason to spend money.'
      : have(s) ? 'It’s worth a video, and you don’t have to buy it.'
      : fromBonus(s) ? `It’s worth a video if you have it. Buy it at the normal price only if a campaign pays ${fromBonus(s)} or more and runs long enough: ${howLong(s)}.`
        : 'It’s worth a video, but buying it would leave you little or nothing.';
  }
  if (s.returnedBadge) return 'Amazon marks it as frequently returned. Every return cancels your commission.';
  if (s.unavailable) return 'It’s out of stock.';
  if (s.room.state === 'closed') return 'This brand’s galleries don’t show creator videos, so yours would hardly be seen.';
  const cents = `less than ${Math.round(ASSUMPTIONS.worthFilming * 100)} cents a month`;
  return s.campaign.likely >= 3
    ? `On the normal commission it would bring in ${cents}. If you already have it and can accept a 10% campaign, film it: that would be about ${money(s.campaign.likely)} a month at first.`
    : `It would bring in ${cents}, which isn’t worth the time it takes to film.`;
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
  if (s.flags?.includes('rising')) parts.push(`Searches for this kind of product grew ${percent(s.trend)} in a year.`);
  if (s.flags?.includes('fading')) parts.push(`Searches for this kind of product fell ${percent(-s.trend)} in a year.`);
  return parts.join(' ');
}

const WARNINGS = {
  bare: () => 'The battery and charger aren’t included, so don’t buy it to film. It only runs if you already have ones that fit.',
  woot: () => 'Woot sells it right now, not the brand. A brand’s campaign doesn’t pay on another seller’s sales, so don’t buy it for a campaign.',
  slow: () => 'It ranks far lower than other products with the same sales figure, so its sales have probably dropped. Don’t buy it to film.',
  manyBrandVideos: (s) => `The brand has ${s.room.brandVideos} videos of its own, and those play before yours.`,
  manyVariants: (s) => `It comes in ${s.variants} sizes and colors. You’re only paid when the shopper buys the exact one you tagged.`,
  holidaySpike: () => 'Holiday shopping lifted last month’s sales. The estimate already allows for the drop afterward.',
  newListing: (s) => `It was listed around ${s.listed}. New products can take off or vanish, so check that it’s still selling before you buy.`,
  rateGuess: () => 'The commission rate is a guess from its category. Your first earnings report shows the real one.',
  manySellers: () => 'Several sellers offer it. A campaign only pays when the shopper buys from the seller who runs the campaign.',
  bulky: (s) => `It’s big or heavy. Think about space${s.keeps ? ' and delivery' : ', delivery and how you’d resell it'}.`,
  keeps: () => 'Few people buy this kind of thing used, so the app counts no money back. Buy it only if you want to keep it.',
  healthClaims: () => 'Don’t make health or safety claims. Say what it does and what using it was like.',
  kids: () => 'A child may only be in the video together with an adult.',
  fillingFast: (s) => (s.avoid === 'filling' ? 'Creators are filling the spots quickly. All five will probably be taken before your video is live, so don’t buy it to film.'
    : 'Creators are filling the spots quickly. Count the videos again before you spend money.'),
};
export const warnings = (s) => (s.flags || []).map((f) => WARNINGS[f]?.(s)).filter(Boolean);

function numbers(s) {
  const item = (label, value, small) => h('div', h('dt', label), h('dd', value), h('dd.small', small));
  const back = percent(1 + ASSUMPTIONS.salesTax - s.cost / s.price);
  const n = s.units.likely; const often = n >= 1.5 ? `about ${Math.round(n)} sales a month` : n >= 0.75 ? 'about 1 sale a month' : `about 1 sale every ${Math.round(1 / n)} months`;
  return h('dl.numbers',
    item('Normal commission', `${money(s.base.likely)} a month at first`, `${money(s.perSale.base)} a sale at ${percent(s.rate, 2)}, ${often}`),
    item('With a 10% campaign', `${money(s.campaign.likely)} a month at first`, `${money(s.perSale.campaign)} a sale`),
    item(s.verdict === 'buy' || s.verdict === 'campaign' ? 'Filming it costs you' : 'If you had to buy it', money(s.cost), `${price(s.price)} plus sales tax, ${s.keeps ? 'and few people buy it used' : `less about ${back} when you resell it`}`),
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

const recalls = (s) => (/^(?!.*(cushion|cover)).*\bcar seats?\b/i.test(`${s.category} ${s.title}`) ? 'nhtsa.gov/recalls' : 'cpsc.gov/Recalls'); // two agencies

const have = (s) => (store.get('videos', s.asin)?.status || 'film') !== 'film' || store.get('campaigns', s.asin)?.own;
// Until your videos can show on product pages, there's nothing to offer a brand
const asks = (s) => worthAsking(s) && !have(s) && ['approved', 'campaigns'].includes(store.prefs().stage);

function buyList(s) {
  const where = `In Associates Central, open Promotions, then Creator Connections, and search for ${s.brand || 'the brand'}.`;
  return h('section', h('h3', 'Before you spend money'), h('ol',
    s.verdict === 'campaign' ? [
      h('li', `${where} Paste its campaign for this product on the Campaigns page. If the answer there is “Accept, then buy it”, accept it. If not, or if there’s no campaign, don’t buy the product.`),
      asks(s) ? h('li', 'Once you’ve accepted it, ask the brand for a free one with the message above. Buy it only if it says no or hasn’t answered after a few days.') : null,
      h('li', `The campaign has to run long enough to earn back what you pay: ${howLong(s)}.`),
      h('li', 'On the product page, look at “Sold by”. It should name the seller who runs the campaign, usually the brand. Other sellers’ sales pay no bonus.'),
      h('li', 'If it’s your first campaign, buy only this one. Order more only once the report inside Creator Connections shows income from it. The tab of that name in your earnings report leaves out videos on Amazon.'),
    ] : h('li', `${where} A campaign would raise each sale from ${money(s.perSale.base)} to ${money(s.perSale.campaign)} or more.`),
    h('li', 'Open the product page and read the star rating and the worst reviews. If people send it back, you lose the commission.'),
    h('li', 'Count the creator videos again. If all five spots are taken now, leave it.'),
    h('li', `Check ${s.keeps ? '' : 'how you would resell it afterward, and '}that it hasn’t been recalled (${recalls(s)}).`)));
}

function filming(s) {
  const b = brief(s);
  const long = b.tests.some((t) => /\b(overnight|hours?|days?|weeks?)\b/i.test(t.do.replace(/\b(every|by) day\b/gi, '')));
  return h('section.brief',
    h('h3', 'Your filming plan'),
    h('p', h('b', 'The question buyers have: '), b.question),
    h('p', h('b', 'First two seconds: '), b.open),
    h('p', h('b', 'Take care: '), b.care, s.verdict === 'own' ? ` If you’ve had yours for a while, check that it hasn’t been recalled (${recalls(s)}).` : null),
    h('h4', 'What to do, and what viewers should see'),
    h('p', `Read all the steps before you start. If it’s new, you can only unpack it and set it up once.${long ? ' Some tests take hours or days, so begin with those.' : ''}`),
    h('ol', b.tests.map((t) => h('li', h('b', t.do), h('div', t.show)))),
    h('p', h('b', 'To compare: '), b.compare),
    h('h4', 'Titles to choose from'),
    h('ul.titles', b.titles.map((t) => h('li', h('span', t), copyButton(t)))),
    h('p.small', `Film for at least 30 seconds. Near the start, say “I earn a commission if you buy this” and show it on screen. If the brand gave or lent you the product or pays a campaign bonus, say that too, with its name, and show the word “Ad”. No prices, discounts or music.`));
}

export function openProduct(asin, { checkNow = false } = {}) {
  const found = data.product(asin);
  if (!found) return;
  const s = have(found) && ['buy', 'campaign'].includes(found.verdict) ? { ...found, verdict: 'own' } : found; // once you have it, there's nothing to buy
  const real = isAsin(s.asin);
  const again = button(`Recheck (${COST.page} credit)`, () => withLive(() => recheck(s, again), (yes) => openProduct(s.asin, { checkNow: yes })), 'quiet');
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
      asks(s) ? h('section.ask', h('h3', 'Ask the brand for a free one'), askBrand(s)) : null,
      s.verdict === 'buy' || s.verdict === 'campaign' ? buyList(s) : null,
      filming(s),
      real ? h('section', h('h3', 'When you upload'), h('p', 'Tag the exact model, size and color you filmed. If it’s this one, use ', h('code', s.asin), '.')) : null,
      h('p.small', s.checked ? `Numbers read on ${shortDate(s.checked)}${s.ageDays > 30 ? `, ${s.ageDays} days ago. Check again before you buy` : ''}.` : ''),
    ],
    foot: [saveButton(s), real ? again : null, hideButton(s)],
  });
  if (checkNow) again.click();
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
  const label = b.textContent; let page = null; let problem = 'Amazon didn’t show this product page. It may have been removed.';
  b.disabled = true; b.textContent = 'Checking…';
  try { page = await checkPage(s.asin); } catch (e) { problem = e.message; }
  b.disabled = false; b.textContent = label;
  if (!page) { toast(problem); return; }
  data.keep(page, s);
  data.rescore();
  if (b.isConnected) openProduct(s.asin); // unless you've moved on meanwhile
  toast(page.price || page.unavailable ? 'Up to date.' : 'Checked. Amazon hid the price, so the old one is still used.');
}

// ---- permission for live checks ----

export function liveNotice(accept, decline) {
  return h('div.notice',
    h('h3', 'Turn on live checks?'),
    h('p', 'A live check reads public Amazon pages through Firecrawl, a separate paid service. A list costs 5 of your credits there, a product 1.'),
    h('p', 'Amazon’s conditions don’t allow automated tools to collect data from its site. The checks never sign in to Amazon, but nobody can promise that your Associates account is safe. You can also look at a product page yourself and type in the numbers.'),
    h('div.actions', button('Turn on live checks', accept, 'go'), button('Keep them off', decline, 'quiet')));
}

// Asks once. back(yes) returns to the panel that asked; without it, the panel closes.
export function withLive(run, back) {
  if (store.prefs().live) { run(); return; }
  const answer = (yes) => {
    if (yes) store.setPrefs({ live: true });
    if (back) { back(yes); return; }
    closeSheet();
    if (yes) run();
  };
  openSheet({ title: 'Live checks', body: liveNotice(() => answer(true), () => answer(false)) });
}
