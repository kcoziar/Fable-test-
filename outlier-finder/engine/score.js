// Turns one checked product page into an estimate of what one video on it could earn a month.
//
//   buyers a month  x  chance of getting a spot  x  share of buyers  x  price  x  commission
//
// Buyers, price and commission come from Amazon. The other two are assumptions: nobody publishes them.
// They were set so the model reproduces the best-documented creator's income (see docs/research.md).
// A newcomer earns less from the same product, so every amount is halved until your own results
// show what you really earn.

import { RATES, rateKey, isKnownGroup } from './rates.js';
import { windowIndex, ahead, peak } from './season.js';
import { daysListed } from './listed.js';
import { FADE } from './plan.js';

export const ASSUMPTIONS = {
  // Share of a product's monthly buyers credited to one video of an experienced creator.
  topShare: { low: 0.0005, likely: 0.002, high: 0.01 }, // in the video gallery beside the photos
  lowShare: { low: 0, likely: 0.0002, high: 0.001 }, // in the "Videos for this product" row far down the page
  // Most sales one video is credited with in a month, however popular the product is. A full-time
  // creator reports that most of their best sellers stop at about 50 and the very best at about 100.
  maxUnits: { low: 50, likely: 50, high: 100 },
  // What a newcomer earns from the same product. A judgment: the few published beginner numbers come to
  // between a fifth and three fifths of the full-time creator's income per video.
  beginner: 0.5,
  campaignBonus: 0.10, // smallest bonus a Creator Connections campaign may offer
  returns: 0.07, // share of orders sent back, which cancels the commission
  returnsFlagged: 0.25, // same, when Amazon shows "Frequently returned item"
  salesTax: 0.075, // average US sales tax, which you pay on top of the price
  resale: 0.25, // share of the price you get back by selling the product after filming (a guess, kept low: change it to yours)
  daysUntilLive: 45, // approval, shipping, filming and Amazon's review
  payback: 6, // a purchase must pay for itself within this many months
  year: 12, // profits are counted over a video's first year
  campaignMonths: 6, // how long a campaign keeps paying its bonus (they run 1 to 12 months)
  worthFilming: 0.5, // dollars a month at the start; below that a video isn't worth the work
  worthAsking: 20, // dollars a video should bring in its first year, with a campaign, before you ask a brand for the product
  ahead: 6, // months of the season that count, from the day the video is live
  maxGrowth: 2.5, // an off-season product is never assumed to grow more than this
};

export const TOP_SPOTS = 5; // influencer spots in the top gallery

const DAY = 86400000;
const CLOSED_BRANDS = /^(apple|beats|amazon|amazon basics|ring|blink|eero|kindle|echo)\b/i;
const BULKY = /mattress(?! (pad|topper|cover|protector))|bed frame|\bvanity\b|weight bench|cat tree|(office|desk|gaming) chair|softener salt|sofa|couch|sectional|loveseat|gazebo|pergola|\bshed\b|greenhouse|dome tent|patio (furniture|set|dining)|conversation set|treadmill|walking pad|elliptical|rowing machine|exercise bike|refrigerator|freezer|dresser|wardrobe|armoire|hot tub|trampoline|playset|tv stand|fireplace|storage cabinet|gas grill|pellet grill|smoker|mini split|canopy|air conditioner|dining table|bookshelf|loft bed|bunk bed|deck box|swing set|basketball hoop|fire pit table/i;
const HEALTH = /red light|led (face )?mask|light therapy|massag|tens unit|blood pressure|posture|pain relief|supplement|weight loss|hair (re)?growth|acne|snor|thermometer|heating pad|compression|ipl\b|hair removal|water filter|air purifier|humidifier|pregnan|orthopedic/i;
const KIDS = /\bkids?\b|toddler|\bbaby\b|infant|\bcrib\b|stroller|car seat|children/i;

// Few people buy these used, so nothing comes back after filming.
const KEEPERS = /mattress|pillow|\b(bed|queen|king|cotton) sheets?\b|sheets? set|toothbrush|flosser|shaver|grooming kit|\b(beard|hair|body|nose)\b[^,|]{0,25}\b(trimmer|clipper)|bidet|toilet seat|softener|salt pellets|(water|shower ?head) filt|car seat(?! cover)/i;
const PETS = /\b(dog|cat|pet)s?\b/i;

// A video earns less every month. Its first n months together bring in what this many full months would.
export const fullMonths = (n) => (1 - (1 - FADE) ** n) / FADE;

// What a video earns in its first months. `sales` is the value of the sales credited to it in the
// first month, and a campaign's bonus may stop earlier than the rest.
export const earned = (sales, { rate, bonus = 0, months, bonusMonths = ASSUMPTIONS.campaignMonths }) => sales
  * (rate * fullMonths(months) + bonus * fullMonths(Math.min(months, bonusMonths)));

// What an experienced creator's video would have earned by now. `predicted` and `extra` are the first
// month's commission and campaign bonus. The bonus counts from the day you accepted the campaign
// until the day it ends.
const MONTH = 2.63e9;
export function expectedSoFar({ liveOn, predicted, extra = 0, since, ends }, now = Date.now()) {
  const live = Date.parse(`${liveOn}T12:00:00`);
  const at = (day, otherwise) => (day ? Math.max(0, (Date.parse(`${day}T12:00:00`) - live) / MONTH) : otherwise);
  const months = Math.max(0, (now - live) / MONTH);
  return predicted * fullMonths(months) + extra * Math.max(0, fullMonths(Math.min(months, at(ends, Infinity))) - fullMonths(at(since, 0)));
}

// What a video earned, against what was expected of it. While its campaign income is missing, or there's no
// campaign on record to expect any from, only the normal commission is compared.
export const resultOf = (v, now) => (v.fromCampaign == null || !v.extra
  ? { predicted: expectedSoFar({ ...v, extra: 0 }, now), actual: v.earned }
  : { predicted: expectedSoFar(v, now), actual: v.earned + v.fromCampaign });

// Months until it has earned `cost`, or Infinity when it fades before that.
export const monthsToEarn = (cost, monthly) => {
  const left = 1 - (cost * FADE) / monthly;
  return left > 0 ? Math.log(left) / Math.log(1 - FADE) : Infinity;
};

// Amazon rounds the badge down: "1K+" means 1,000 to 1,999. Use the middle of the band.
export function buyers(bought) {
  if (!bought) return null;
  const step = bought < 100 ? 50 : 10 ** Math.floor(Math.log10(bought));
  return { low: bought, mid: Math.round(Math.sqrt(bought * (bought + step))), high: bought + step };
}

const daysOld = (video, now) => (video.uploaded ? (now - Date.parse(video.uploaded)) / DAY : null);

// How much room is left for another influencer video. `seen` is when the page was checked and
// `live` when your video would be up, both in milliseconds.
export function videoRoom(p, seen, live = seen + ASSUMPTIONS.daysUntilLive * DAY) {
  const row = p.row || [];
  const inRow = row.filter((v) => v.maker === 'influencer');
  const brandVideos = p.brandVideos ?? (p.topVideos || []).length;
  const others = Math.max(0, (p.videoBadge || 0) - brandVideos);
  const seesAll = row.length < 10; // Amazon loads ten at first, so a shorter row is the full list
  const ages = inRow.map((v) => daysOld(v, seen)).filter((d) => d != null).sort((a, b) => a - b);
  const recent = ages.filter((d) => d <= 60).length;
  const room = {
    influencers: inRow.length,
    more: !seesAll, // there are at least this many, maybe far more
    brandVideos,
    amazonVideos: row.filter((v) => v.maker === 'amazon').length,
    recent,
    fresh: inRow.length ? recent / inRow.length : 0,
    medianAge: ages.length ? Math.round(ages[Math.floor(ages.length / 2)]) : null,
    medianSeconds: median(inRow.map((v) => v.seconds).filter(Boolean)),
    taken: null,
    state: 'none',
  };
  if (CLOSED_BRANDS.test(p.brand || '') || CLOSED_BRANDS.test(p.title || '')) return { ...room, state: 'closed' };
  // The top gallery only opens to influencers once the brand has a video of its own there.
  if (!brandVideos) return room;
  if (seesAll) room.taken = Math.min(TOP_SPOTS, inRow.length);
  else if (others < TOP_SPOTS) room.taken = Math.min(others, inRow.length);
  else if (inRow.length >= TOP_SPOTS) room.taken = TOP_SPOTS;
  // Assume rivals keep arriving at the pace of the last two months until your video is live.
  if (room.taken != null) room.takenWhenLive = Math.min(TOP_SPOTS, room.taken + recent * ((live - seen) / DAY / 60));
  room.state = room.taken == null ? 'unclear' : room.taken >= TOP_SPOTS ? 'full' : room.taken >= 3 ? 'nearly' : 'open';
  return room;
}

// Chance that a decent video holds a spot. Nobody publishes this. In one early test about 40% of
// 1,000 videos held no spot at all, so even an open gallery is not a sure thing.
// Full galleries rotate, but the better a product sells, the more creators have filmed it, so the
// odds shrink with sales and improve where new videos are getting in.
export function spotChance(room, bought = 1000) {
  const crowd = Math.sqrt(1000 / Math.max(1000, bought));
  const turnover = Math.min(1.4, Math.max(0.6, Math.sqrt(room.fresh / 0.25)));
  const full = Math.min(0.3, Math.max(0.02, 0.22 * crowd * turnover));
  const filling = (room.takenWhenLive ?? 0) >= TOP_SPOTS;
  const top = {
    open: filling ? 0.5 : 0.75,
    nearly: filling ? 0.35 : 0.6,
    unclear: Math.min(0.4, Math.max(0.1, 2 * full)),
    full,
    none: 0,
    closed: 0,
  }[room.state];
  const low = room.state === 'closed' ? 0.05 : room.more ? Math.min(0.5, 2.5 * full) : 0.85;
  return { top, low };
}

// Commission only counts when the shopper buys the exact size and color you tagged.
const variantKeep = (n) => (n <= 1 ? 1 : n <= 5 ? 0.9 : n <= 15 ? 0.75 : n <= 40 ? 0.6 : 0.5);
// Brand videos play first, so a long line of them delays yours.
const brandDrag = (n) => (n <= 1 ? 1 : n === 2 ? 0.95 : n === 3 ? 0.85 : 0.7);

export function scoreProduct(p, {
  seasons = {}, asOf = new Date(), bonus = ASSUMPTIONS.campaignBonus, resale = ASSUMPTIONS.resale, scale = ASSUMPTIONS.beginner,
} = {}) {
  const now = asOf.getTime();
  const seen = Math.min(now, p.checked ? Date.parse(p.checked) : now); // sales and videos are from this day
  const live = now + ASSUMPTIONS.daysUntilLive * DAY;
  const season = seasons[p.type] || null;
  const key = p.rateKey || rateKey(p);
  const rate = RATES[key].onsite;
  const count = buyers(p.bought);
  const room = videoRoom(p, seen, live);
  if (!count || !p.price) return { ...p, rateKey: key, rate, room, usable: false };

  const index = windowIndex(season, new Date(seen));
  // Search interest exaggerates how far sales fall out of season, so growth is capped.
  const change = Math.min(ASSUMPTIONS.maxGrowth, ahead(season, new Date(live), ASSUMPTIONS.ahead) / index);
  const monthly = count.mid * change; // buyers in an average coming month
  const chance = spotChance(room, p.bought);
  const returns = p.returnedBadge ? ASSUMPTIONS.returnsFlagged : ASSUMPTIONS.returns;
  const kept = (1 - returns) * variantKeep(p.variants || 1);

  const capture = (level, luck = 1) => {
    const top = Math.min(0.95, chance.top * luck);
    return scale * (top * ASSUMPTIONS.topShare[level] * brandDrag(room.brandVideos)
      + (1 - top) * Math.min(0.95, chance.low * luck) * ASSUMPTIONS.lowShare[level]);
  };
  // Sales credited to one video in a month, after returns and shoppers who pick another variant.
  const credited = (level, luck) => Math.min(ASSUMPTIONS.maxUnits[level], monthly * capture(level, luck)) * kept;
  const units = { low: credited('low', 0.6), likely: credited('likely'), high: credited('high', 1.3) };
  const earn = (pay) => ({ low: units.low * p.price * pay, likely: units.likely * p.price * pay, high: units.high * p.price * pay });
  const base = earn(rate);
  const campaign = earn(rate + bonus);

  const kind = `${(p.title || '').slice(0, 90)} ${p.category || ''} ${p.type || ''}`;
  const keeps = KEEPERS.test(kind) && !PETS.test(kind);
  const cost = p.price * (1 + ASSUMPTIONS.salesTax - (keeps ? 0 : resale)); // what filming it costs you once you have resold it
  const filling = room.taken < TOP_SPOTS && room.takenWhenLive >= TOP_SPOTS;
  const avoid = p.dontBuy || (filling ? 'filling' : null); // a reason not to buy it, whatever it might earn
  const sales = units.likely * p.price;
  const listedDays = daysListed(p.asin, now);
  const scored = {
    ...p,
    usable: true,
    rateKey: key,
    rate,
    rateKnown: isKnownGroup(p.productGroup),
    buyersNow: count,
    index,
    change,
    monthly: Math.round(monthly),
    units,
    season: peak(season),
    window: season?.window || null,
    trend: season?.trend ?? null,
    room,
    chance,
    base,
    campaign,
    perSale: { base: p.price * rate, campaign: p.price * (rate + bonus) },
    cost,
    keeps,
    avoid,
    // What is left of a year's expected earnings after paying for the product, without and with a campaign.
    gain: { base: earned(sales, { rate, months: ASSUMPTIONS.year }) - cost, campaign: earned(sales, { rate, bonus, months: ASSUMPTIONS.year }) - cost },
    ifFree: earned(sales, { rate, bonus, months: ASSUMPTIONS.year }), // the same with a campaign, if the brand sends it to you
    // Months until the expected earnings cover that cost.
    payback: { base: monthsToEarn(cost, base.likely), campaign: monthsToEarn(cost, campaign.likely) },
    // The lowest campaign bonus at which buying it pays for itself in time. Infinity: don't buy it at any bonus.
    needs: sales > 0 && !avoid && hasRoom({ room }) ? Math.max(0, cost / (sales * fullMonths(ASSUMPTIONS.payback)) - rate) : Infinity,
    listedDays,
    ageDays: Math.floor((now - seen) / DAY), // how old the check is
  };
  scored.flags = flags(scored);
  scored.verdict = verdict(scored);
  return scored;
}

export const hasRoom = (s) => s.room.state === 'open' || s.room.state === 'nearly';

// Buying these seldom pays, but filming one that costs nothing would.
export const worthAsking = (s) => s.verdict !== 'skip' && hasRoom(s) && !s.avoid && s.ifFree >= ASSUMPTIONS.worthAsking;

// buy:      worth paying for on the base commission alone
// campaign: worth paying for only once a Creator Connections campaign for it has accepted you
// own:      film it if you already have it or can borrow it
// skip:     leave it
function verdict(s) {
  if (s.returnedBadge || s.room.state === 'closed' || s.unavailable) return 'skip';
  if (hasRoom(s) && !s.avoid) {
    if (s.payback.base <= ASSUMPTIONS.payback) return 'buy';
    if (s.payback.campaign <= ASSUMPTIONS.payback) return 'campaign';
  }
  return s.base.likely < ASSUMPTIONS.worthFilming ? 'skip' : 'own';
}

export function flags(s) {
  const text = (s.title || '').slice(0, 90); // later words are keyword stuffing
  const list = [];
  if (s.returnedBadge) list.push('returned');
  if (s.dontBuy) list.push(s.dontBuy);
  if (s.room.state === 'none') list.push('noBrandVideo');
  if (s.room.brandVideos >= 4) list.push('manyBrandVideos');
  if ((s.variants || 1) >= 16) list.push('manyVariants');
  if (s.index >= 1.7) list.push('holidaySpike');
  if (s.listedDays != null && s.listedDays <= 120) list.push('newListing');
  if (!s.rateKnown) list.push('rateGuess');
  if ((s.offers || 1) >= 3) list.push('manySellers');
  if (BULKY.test(`${text} ${s.type || ''}`)) list.push('bulky');
  if (s.keeps) list.push('keeps');
  if (HEALTH.test(text)) list.push('healthClaims');
  if (KIDS.test(text)) list.push('kids');
  if ((s.trend ?? 0) >= 0.25) list.push('rising');
  if ((s.trend ?? 0) <= -0.2) list.push('fading');
  if (s.avoid === 'filling' || (s.room.recent >= 3 && s.room.state !== 'full')) list.push('fillingFast');
  return list;
}

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

// Best first, with each product compared against the typical one in the same list.
export function rankProducts(products, options = {}) {
  const scored = products.map((p) => scoreProduct(p, options)).filter((s) => s.usable);
  const typical = median(scored.map((s) => s.base.likely)) || 1;
  for (const s of scored) s.multiple = s.base.likely / typical;
  scored.sort((a, b) => b.base.likely - a.base.likely);
  return { typical, list: scored };
}

// Compare what your own videos earned with what an experienced creator's would have, and scale every
// estimate by that. A few videos earn most of the money, so a small number of results says little:
// up to 20 videos you count as a beginner, and it takes about 100 to settle.
export const CALIBRATE_FROM = 20;
const LUCKY = 10; // one video counts for at most ten times its estimate, or a single hit would lift all the others
export function calibrate(results) {
  const start = ASSUMPTIONS.beginner;
  const used = results.filter((r) => r.predicted > 0 && Number.isFinite(r.actual)); // returns can make an amount negative
  if (used.length < CALIBRATE_FROM) return { scale: start, videos: used.length, ready: false };
  const actual = used.reduce((t, r) => t + Math.min(r.actual, LUCKY * r.predicted), 0);
  const predicted = used.reduce((t, r) => t + r.predicted, 0);
  // Stay near the start while there are few videos, but believe poor results sooner: they mean purchases that don't pay.
  const measured = actual / predicted;
  const trust = used.length / (used.length + (measured < start ? 10 : 30));
  const scale = Math.min(5, Math.max(0.05, start + (measured - start) * trust));
  return { scale, measured, videos: used.length, ready: true };
}
