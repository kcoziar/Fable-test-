// Ranks Creator Connections campaigns by what one video could earn from them.
//
// A campaign pays its bonus only on the listed product, only after you accept, and only until it
// ends or its budget runs out. So the bonus is counted for the days that are left once the product
// has arrived, been filmed and settled into a spot. After that the video earns the normal rate.

import { ASSUMPTIONS, earned, fullMonths, monthsToEarn, hasRoom } from './score.js';

export const TIMING = {
  delivery: 7, // only when you have to buy the product
  film: 3, // days to film, edit and upload
  review: 2, // Amazon's check
  placement: 16, // creators report two to three weeks before a new video settles into a spot
};
export const RULES = { shortest: 14, lowBudget: 500, enoughToBuy: 1000, smallestBudget: 5000, lowSlots: 5, noEnd: 90 }; // brands have to put in at least $5,000
const DAY = 86400000;

// Days until the bonus starts to count. `step` is how far your video of it is, `own` that you have the product.
function waitFor({ step, own }) {
  const { delivery, film, review, placement } = TIMING;
  if (step === 'live') return 0; // it pays on videos you already have, too
  if (step === 'uploaded') return placement;
  if (step === 'filmed') return review + placement;
  return film + review + placement + (own && step !== 'ordered' ? 0 : delivery);
}

// How many more days a campaign has to run before buying the product for it pays off.
// null: at this bonus even a long campaign isn't enough.
export function daysNeeded(s, bonus, cost = s.cost) {
  const { payback } = ASSUMPTIONS; const sales = s.units.likely * s.price;
  if (!bonus || s.avoid || !hasRoom(s)) return null;
  const missing = cost - sales * s.rate * fullMonths(payback); // what the bonus has to bring in
  const months = missing > 0 ? monthsToEarn(missing, sales * bonus) : 0;
  return months > payback ? null : waitFor({}) + Math.max(RULES.shortest, Math.ceil(months * 30));
}

// All product codes in a piece of text: links to Amazon product pages or bare codes.
export function findAsins(text) {
  const found = [];
  const re = /(?:\/(?:dp|gp\/product|gp\/aw\/d|product)\/|[?&]asin=)([A-Z0-9]{10})(?![A-Z0-9])|\b(B0[0-9A-Z]{8})\b/gi;
  for (const m of String(text || '').matchAll(re)) found.push((m[1] || m[2]).toUpperCase());
  return [...new Set(found)];
}

// "Mar 31, 2027", "2027-03-31" or "3/31/2027" -> "2027-03-31"
export function readDate(text) {
  const t = String(text || '');
  const iso = /\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/.exec(t);
  const us = /\b(\d{1,2})\/(\d{1,2})\/(20\d\d|\d\d)\b/.exec(t);
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\b/i.exec(t);
  const pad = (n) => String(n).padStart(2, '0');
  let y; let m; let d;
  if (iso) [, y, m, d] = iso;
  else if (us) { [, m, d, y] = us; if (y.length === 2) y = `20${y}`; }
  else if (named) { y = named[3]; d = named[2]; m = 1 + 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(named[1].toLowerCase()) / 3; }
  else return null;
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null;
}

const DATE = String.raw`(?:\b20\d\d-\d{1,2}-\d{1,2}\b|\b\d{1,2}\/\d{1,2}\/(?:20\d\d|\d\d)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+20\d\d\b)`;
const allDates = (text) => (text.match(new RegExp(DATE, 'gi')) || []).map(readDate).filter(Boolean).sort();
// The date after "End date" or "Ends", or the second of "12/14/26 - 3/16/27". A brief can name later dates,
// so the latest one only counts when nothing says which date is the end.
const dateAfter = (word, text) => readDate(new RegExp(String.raw`\b${word}s?(?: date| on)?\s*(?:\(edited\))?[\s:–-]*(${DATE})`, 'i').exec(text)?.[1]);
const range = (text) => new RegExp(String.raw`(${DATE})\s*(?:[-–—]|to|until|through)\s*(${DATE})`, 'i').exec(text) || [];
const readEnd = (text) => dateAfter('end', text) || readDate(range(text)[2]) || allDates(text).at(-1) || null;
const readStart = (text) => dateAfter('start', text) || readDate(range(text)[1]);

// What is left of the budget. A total alone doesn't tell, and neither does a percentage or a date nearby.
const SUM = String.raw`(?![\d,.]+\s*%)(\d[\d,]*(?:\.\d+)?)\s*([km]\b)?`;
const AFTER = String.raw`(?:[^\d$]{0,30}\$\s*|[^\w$]{0,12})${SUM}`; // "is about $4,200", or just ": 4,200"
const LEFT = [
  new RegExp(String.raw`(?:(?:remaining|available) budget|budget (?:still )?(?:remaining|left|available))${AFTER}`, 'i'),
  new RegExp(String.raw`\b(?:remaining|left|available)\b[^\w$]{0,12}\$\s*${SUM}`, 'i'),
  new RegExp(String.raw`\$\s*${SUM}(?:\s*(?:of|\/)\s*\$?[\d,.]+[km]?)?\s*(?:budget )?(?:remaining|left|available)\b(?!\W{0,4}\d+\s*%)`, 'i'),
];
const TOTAL = new RegExp(String.raw`budget${AFTER}`, 'i');
const amount = (m) => (m ? Number(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6 }[m[2]?.toLowerCase()] || 1) : null);
function readBudget(text) {
  if (!/budget/i.test(text)) return null;
  const said = LEFT.map((re) => re.exec(text)).find(Boolean);
  if (said) return amount(said);
  const total = amount(TOTAL.exec(text));
  return total != null && total < RULES.smallestBudget ? total : null;
}

// What the brand put in, to see how fast it goes
const readTotal = (text) => amount(new RegExp(String.raw`(?:campaign|total) budget${AFTER}`, 'i').exec(text));

const PLACES = /(\d{1,4})\s*(?:slots?|spots?|places?)\s*(?:left|open|available|remaining)/i;

// The bonus is Amazon's "Commission rate", or it stands alone in its cell. Titles, briefs and other columns name
// percentages, too. Where it isn't clear which one it is, take the lowest.
const NOT_THE_BONUS = /\b(?:conversion rate|budget(?:\s+(?:still|is|remaining|left|available|used|spent))*)\s*[:=–-]?\s*\d{1,3}(?:\.\d+)?\s*%/gi;
function readBonus(all) {
  const text = all.replace(NOT_THE_BONUS, ' ');
  const inRange = (list) => list.map((m) => Number(m[1])).filter((n) => n >= 1 && n <= 60);
  const sure = inRange([/commission rate[^\d%]{0,12}(\d{1,2}(?:\.\d+)?)\s*%/i, /(?:^|[\t\n,;|])\s*(\d{1,2}(?:\.\d+)?)\s*%\s*(?=$|[\t\n,;|])/].map((re) => re.exec(text)).filter(Boolean));
  if (sure.length) return sure[0] / 100;
  const named = inRange([...text.matchAll(/(?:commission|bonus|rate)s?\b[^\d%]{0,30}(\d{1,2}(?:\.\d+)?)\s*%/gi), ...text.matchAll(/\b(\d{1,2}(?:\.\d+)?)\s*%\s*(?:extra\s+)?(?:commission|bonus|rate)/gi)]);
  const any = named.length ? named : inRange([...text.matchAll(/\b(\d{1,2}(?:\.\d+)?)\s*%(?!\s*(?:off|discount|full|claimed|filled|of|coupon|sav|(?:left|remaining|used|spent)\b(?!\s*(?:budget|[$:]))))/gi)]);
  return any.length ? Math.min(...any) / 100 : null;
}

// Rows copied from a spreadsheet: put each column's heading in front of its values.
function nameCells(text) {
  const rows = text.split(/\r?\n/).map((line) => line.split('\t'));
  const top = rows.findIndex((r) => r.length > 2 && !findAsins(r.join(' ')).length && r.some((c) => /asin|rate|bonus|commission/i.test(c)));
  if (top < 0) return text;
  const head = rows[top].map((c) => c.trim());
  return rows.slice(top + 1).map((r) => r.map((c, i) => {
    const bare = /^\s*\d{1,2}(\.\d+)?\s*$/.test(c) && /rate|bonus|commission/i.test(head[i] || '');
    return `${head[i] || ''}: ${c}${bare ? '%' : ''}`;
  }).join('\t')).join('\n');
}

// The numbers inside a link's address mean nothing here.
const withoutLinks = (line) => line.replace(/(?:https?:\/\/|\bwww\.|\bamazon\.com\/)[^\s,;|]+/gi, ' ');
const facts = (text) => [/%/.test(text), /\bbudget\b/i.test(text), allDates(text).length > 0].filter(Boolean).length;
// a.co and amzn.to links hide the product code, but they still show where a campaign's text ends.
const SHORT = /\b(?:a\.co|amzn\.(?:to|com)|amzlink\.to)\/\S+/i;
// The single campaigns in a piece of text: each begins where the first of these fields comes back.
function campaignsIn(text) {
  const [first] = [String.raw`start date[\s:]*${DATE}`, String.raw`commission rate[\s:]*\d{1,2}(?:\.\d+)?\s*%`]
    .map((f) => ({ f, at: text.search(new RegExp(f, 'i')) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  if (!first) return [text];
  const [before, ...rest] = [text.slice(0, first.at), ...text.slice(first.at).split(new RegExp(`(?=${first.f})`, 'gi'))];
  return [before + rest[0], ...rest.slice(1)];
}

// The highest rate pays, unless that campaign is over, full or out of budget.
const gone = (c, today) => Boolean((c.ends && c.ends < today) || c.slotsLeft === 0 || (c.budgetLeft != null && c.budgetLeft < RULES.lowBudget));
export const beats = (a, b, today) => (gone(a, today) === gone(b, today) ? (a.bonus || 0) > (b.bonus || 0) : !gone(a, today));

// Some phones paste a whole table as one line. Cut it at the product codes if every piece then has a rate of its own.
function cutUp(line) {
  const rated = (text) => /%/.test(withoutLinks(text));
  if (findAsins(line).length < 2 || !rated(line)) return [line];
  const words = line.match(/\S+\s*/g); const pieces = ['']; let last = null;
  const codeLast = rated(words.slice(0, words.findIndex((w) => findAsins(w).length)).join('')); // the details stand before their code
  for (const word of words) {
    const code = findAsins(word)[0];
    if (!codeLast && code && last && code !== last) pieces.push('');
    pieces[pieces.length - 1] += word;
    if (codeLast && code) pieces.push('');
    last = code || last;
  }
  if (codeLast) { const rest = pieces.pop(); pieces[pieces.length - 1] += rest; }
  return pieces.every(rated) ? pieces : [line];
}

// Text copied from the campaign list, a spreadsheet or your own notes. Each product code belongs to
// one campaign. Its details stand on the same line, on the lines below it or on the lines above.
export function parseCampaigns(text, { asOf = new Date() } = {}) {
  const lines = nameCells(String(text || '')).split(/\r?\n/).flatMap(cutUp).map((line) => ({ line: withoutLinks(line).replace(SHORT, ' '), asins: findAsins(line), short: SHORT.test(line) }));
  const at = lines.flatMap((l, i) => (l.asins.length || l.short ? [i] : []));
  if (!at.length) return [];
  const part = (from, to) => lines.slice(from, to).map((l) => l.line).join('\n');
  // Details before the first link and after the last one: a campaign has no link. The fuller end belongs to the links.
  const before = part(0, at[0]); const after = part(at.at(-1));
  const above = /%/.test(before) && (!/%/.test(after) || facts(before) >= facts(after));
  const blocks = at.map((i, k) => (above ? part(k ? at[k - 1] + 1 : 0, i + 1) : part(i, at[k + 1])));
  // A campaign can have several products: their links stand in a row and the details only once.
  const share = (k, beside) => {
    const between = part(Math.min(at[k], at[beside]) + 1, Math.max(at[k], at[beside])).trim();
    if (!between && !facts(blocks[k]) && !facts(lines[at[beside]].line)) blocks[k] = blocks[beside];
  };
  if (above) for (let k = 1; k < at.length; k++) share(k, k - 1); else for (let k = at.length - 2; k >= 0; k--) share(k, k + 1);
  const seen = new Map(); const today = asOf.toLocaleDateString('en-CA');
  let missed = facts(above ? part(at.at(-1) + 1) : before) > 1 ? 1 : 0; // campaigns without a link that shows a product code
  at.forEach((i, k) => {
    if (!lines[i].asins.length) { missed++; return; }
    const found = campaignsIn(blocks[k]); const block = found.at(above ? -1 : 0);
    missed += found.length - 1;
    const plain = block.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, '');
    const claimed = /(\d{1,4})\s*(?:of|\/)\s*(\d{3,4})\b/i.exec(plain); const open = PLACES.exec(plain);
    for (const asin of lines[i].asins) {
      const c = {
        asin,
        bonus: readBonus(block),
        ends: readEnd(block),
        budgetLeft: readBudget(block.replace(PLACES, ' ')),
        slotsLeft: claimed ? Math.max(0, Number(claimed[2]) - Number(claimed[1])) : open ? Number(open[1]) : null,
      };
      const starts = readStart(block); const total = readTotal(block);
      if (starts > today) c.starts = starts;
      // The day the budget is empty if creators keep using it at this pace
      const ran = (asOf - Date.parse(`${starts}T00:00:00`)) / DAY;
      if (c.budgetLeft != null && total > c.budgetLeft && ran >= 1) c.emptyOn = new Date(asOf.getTime() + (c.budgetLeft / (total - c.budgetLeft)) * ran * DAY).toLocaleDateString('en-CA');
      // The same product can be in several campaigns, so keep the best one.
      if (!seen.has(asin) || beats(c, seen.get(asin), today)) seen.set(asin, c);
    }
  });
  return missed ? Object.assign([...seen.values()], { missed }) : [...seen.values()];
}

const WHY_NOT = {
  bare: 'It comes without a battery and charger.',
  woot: 'Woot sells it right now, and a brand’s campaign doesn’t pay on another seller’s sales.',
  slow: 'Its sales have probably dropped since the check.',
  filling: 'All five creator spots will probably be taken before your video is live.',
};

// campaign: { asin, bonus, ends, budgetLeft, slotsLeft, own, myCost, step }   s: the product after scoreProduct()
// myCost: what the product costs you once you've resold it, if you'd buy it used or at a discount
export function scoreCampaign(campaign, s, { asOf = new Date() } = {}) {
  const days = campaign.ends ? Math.max(0, Math.ceil((Date.parse(`${campaign.ends}T23:59:59`) - asOf.getTime()) / DAY)) : null;
  const begins = campaign.starts ? Math.max(0, Math.ceil((Date.parse(`${campaign.starts}T00:00:00`) - asOf.getTime()) / DAY)) : 0;
  const ready = waitFor(campaign); const wait = Math.max(ready, begins); const paidDays = Math.max(0, (days ?? RULES.noEnd) - wait);
  const made = ['filmed', 'uploaded', 'live'].includes(campaign.step); const own = Boolean(campaign.own || made || campaign.step === 'ordered');
  const out = { ...campaign, own, made, days, wait, paidDays, reasons: [], verdict: 'check', earn: null };
  const say = (text) => out.reasons.push(text);
  if (!campaign.bonus) say('Add the bonus rate.');
  if (!campaign.ends) say(`No end date, so ${RULES.noEnd} days is assumed. Add the date before you buy anything.`);
  if (!s?.usable) { say('Price or sales are missing. You can type them in under Find.'); return out; }
  if (!campaign.bonus) return out;

  const { year } = ASSUMPTIONS;
  const total = (level) => earned(s.units[level] * s.price, { rate: s.rate, bonus: campaign.bonus, months: year, bonusMonths: paidDays / 30 });
  out.earn = { low: total('low'), likely: total('likely'), high: total('high') };
  out.perSale = s.price * (s.rate + campaign.bonus);
  const cost = campaign.myCost ?? s.cost;
  out.cost = own ? 0 : cost;
  out.profit = out.earn.likely - out.cost;
  out.salesToCover = own ? 0 : Math.ceil(cost / (out.perSale * (1 - ASSUMPTIONS.returns)));
  out.needed = own ? null : daysNeeded(s, campaign.bonus, cost);
  if (out.needed) out.needed += wait - ready; // no bonus before it starts

  const low = campaign.budgetLeft != null && campaign.budgetLeft < RULES.lowBudget;
  // Buying takes months to pay off, and all creators share the budget
  const lasts = campaign.emptyOn ? Math.max(0, Math.ceil((Date.parse(`${campaign.emptyOn}T23:59:59`) - asOf.getTime()) / DAY)) : Infinity;
  if (days === 0) say('It has ended.');
  if (campaign.slotsLeft === 0) say('All places are taken.');
  if (low) say('The budget is nearly used up, so the bonus could stop any day.');
  if (campaign.slotsLeft > 0 && campaign.slotsLeft <= RULES.lowSlots) say('Very few places are left. Accept it now or leave it.');
  if (s.returnedBadge) say('Amazon marks it as frequently returned, and returns cancel your commission.');
  if (s.room.state === 'full') say('All five creator spots are taken, so a new video has to push one out.');
  if (s.room.state === 'unclear') say('Amazon doesn’t show how many of its videos are from creators. Count them on the product page.');
  if (s.room.state === 'none') say('The brand has no video of its own, so there is no gallery for yours.');

  if (low || campaign.slotsLeft === 0 || days === 0 || s.returnedBadge || s.room.state === 'closed') { out.verdict = 'skip'; return out; }
  out.value = out.earn.likely; // what it brings you in a year, less the product if you buy it
  if (own) {
    out.verdict = made ? 'join' : 'film';
    if (!made && !paidDays) say('It ends before your video has settled in, so expect only the normal commission.');
    else if (!made && paidDays < RULES.shortest) say(`Only ${paidDays} ${paidDays === 1 ? 'day' : 'days'} of bonus would be left once your video has settled in.`);
    return out;
  }
  out.verdict = 'accept'; // costs nothing to accept, film it only if you get it free or can borrow it
  out.ask = hasRoom(s) && !s.avoid && !s.unavailable && out.earn.likely >= ASSUMPTIONS.worthAsking; // brands answer once you've accepted
  if (s.avoid) say(WHY_NOT[s.avoid]);
  else if (!s.unavailable && hasRoom(s)) {
    if (!out.needed) say(`A ${Math.round(campaign.bonus * 1000) / 10}% bonus doesn’t earn back what the product costs.`);
    else if (days != null && days < out.needed) say(`To earn back what the product costs, it would have to run for ${out.needed} more days. It has ${days} left.`);
    else if (campaign.budgetLeft < RULES.enoughToBuy && campaign.budgetLeft != null) say('Little of its budget is left, so the bonus could stop before you’ve earned back what the product costs.');
    else if (lasts < out.needed) say(`At this pace its budget lasts about ${lasts} more days. To earn back what the product costs, you need ${out.needed}.`);
    else { out.verdict = days == null ? 'check' : 'buy'; out.value = out.profit; }
  }
  if (out.verdict === 'buy' && out.ask) say(campaign.accepted ? 'Ask the brand for a free one first.' : 'Once you’ve accepted it, ask the brand for a free one first.');
  if (out.verdict === 'buy') say('Before you order, check that there’s budget left, a creator spot is still free and “Sold by” names the seller who runs the campaign. Other sellers’ sales pay no bonus.');
  return out;
}

const ORDER = { join: 0, buy: 0, film: 0, accept: 1, check: 2, skip: 3 };
export function rankCampaigns(list) {
  return [...list].sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || (b.value ?? -1e9) - (a.value ?? -1e9));
}
