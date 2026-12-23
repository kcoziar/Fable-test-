// Ranks Creator Connections campaigns by what one video could earn from them.
//
// A campaign pays its bonus only on the listed product, only after you accept, and only until it
// ends or its budget runs out. So the bonus is counted for the days that are left once the product
// has arrived, been filmed and settled into a spot. After that the video earns the normal rate.

import { ASSUMPTIONS, earned } from './score.js';

export const TIMING = {
  film: 3, // days to film, edit and upload
  review: 2, // Amazon's check
  placement: 16, // creators report two to three weeks before a new video settles into a spot
  delivery: 7, // only when you have to buy the product
};
export const RULES = { shortest: 14, comfortable: 60, lowBudget: 500, lowSlots: 5 };
const DAY = 86400000;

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

const allDates = (text) => (String(text).match(/\b20\d\d-\d{1,2}-\d{1,2}\b|\b\d{1,2}\/\d{1,2}\/(?:20\d\d|\d\d)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+20\d\d\b/gi) || [])
  .map(readDate).filter(Boolean).sort();

// Text copied from the campaign list, a spreadsheet or your own notes. A new campaign starts at
// each product code; everything up to the next one describes it.
export function parseCampaigns(text) {
  const blocks = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const asins = findAsins(line);
    for (const asin of asins) blocks.push({ asin, text: '' });
    if (blocks.length) blocks.at(-1).text += `${line}\n`;
  }
  const seen = new Map();
  for (const b of blocks) {
    const percent = [...b.text.matchAll(/(\d{1,2}(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= 60);
    const budget = /budget[^$\d\n]{0,30}\$?\s*([\d,]+(?:\.\d+)?)/i.exec(b.text);
    const slots = /(\d{1,4})\s*(?:of|\/)\s*(\d{3,4})\s*(?:slots|creators|accepted|claimed)?/i.exec(b.text.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, ''));
    const c = {
      asin: b.asin,
      bonus: percent.length ? Math.max(...percent) / 100 : null,
      ends: allDates(b.text).at(-1) || null, // the later of two dates is the end
      budgetLeft: budget ? Number(budget[1].replace(/,/g, '')) : null,
      slotsLeft: slots ? Math.max(0, Number(slots[2]) - Number(slots[1])) : null,
    };
    const before = seen.get(c.asin);
    // The same product can be in several campaigns. The highest rate pays, so keep that one.
    if (!before || (c.bonus || 0) > (before.bonus || 0)) seen.set(c.asin, c);
  }
  return [...seen.values()];
}

// campaign: { asin, bonus, ends, budgetLeft, slotsLeft, own }   s: the product after scoreProduct()
export function scoreCampaign(campaign, s, { asOf = new Date() } = {}) {
  const days = campaign.ends ? Math.max(0, Math.ceil((Date.parse(`${campaign.ends}T23:59:59`) - asOf.getTime()) / DAY)) : null;
  const wait = TIMING.film + TIMING.review + TIMING.placement + (campaign.own ? 0 : TIMING.delivery);
  const paidDays = Math.max(0, (days ?? 90) - wait);
  const out = { ...campaign, days, wait, paidDays, reasons: [], verdict: 'check', earn: null };
  if (!campaign.bonus) out.reasons.push('Add the bonus rate.');
  if (!campaign.ends) out.reasons.push('No end date, so 90 days is assumed. Check it.');
  if (!s?.usable) {
    out.reasons.push('Price or sales are missing, so this one cannot be scored yet.');
    return out;
  }
  if (!campaign.bonus) return out;

  const total = (level, months) => earned(s.units[level] * s.price, { rate: s.rate, bonus: campaign.bonus, months, bonusMonths: paidDays / 30 });
  const { year, payback } = ASSUMPTIONS;
  out.earn = { low: total('low', year), likely: total('likely', year), high: total('high', year) };
  out.perSale = s.price * (s.rate + campaign.bonus);
  out.cost = campaign.own ? 0 : s.cost;
  out.profit = out.earn.likely - out.cost;
  out.salesToCover = campaign.own ? 0 : Math.ceil(s.cost / (out.perSale * (1 - ASSUMPTIONS.returns)));

  const say = (text) => out.reasons.push(text);
  const over = (campaign.budgetLeft != null && campaign.budgetLeft < RULES.lowBudget) || campaign.slotsLeft === 0 || days === 0;
  if (days === 0) say('It has ended.');
  if (campaign.slotsLeft === 0) say('All places are taken.');
  if (campaign.budgetLeft != null && campaign.budgetLeft < RULES.lowBudget) say('The budget is nearly used up, so the bonus could stop any day.');
  if (days > 0 && paidDays < RULES.shortest) say(`Only ${paidDays} days of bonus would be left once your video has settled in.`);
  if (s.returnedBadge) say('Amazon marks it as frequently returned, and returns cancel your commission.');
  if (s.room.state === 'full') say('All five creator spots are taken, so a new video has to push one out.');
  if (s.room.state === 'none') say('The brand has no video of its own, so there is no gallery for yours.');
  if (s.room.state === 'open' || s.room.state === 'nearly') say(`${5 - s.room.taken} of 5 creator spots are free.`);
  if (campaign.slotsLeft > 0 && campaign.slotsLeft <= RULES.lowSlots) say('Very few places are left. Accept it now or leave it.');
  if (days >= RULES.comfortable) say(`${days} days left is enough time.`);

  if (over || s.returnedBadge || s.room.state === 'closed') out.verdict = 'skip';
  else if (!campaign.own && total('likely', payback) >= out.cost && paidDays >= RULES.shortest) out.verdict = 'buy';
  else if (campaign.own) out.verdict = 'film';
  else out.verdict = 'accept'; // costs nothing to accept, film it only if you can borrow it
  return out;
}

const ORDER = { buy: 0, film: 0, accept: 1, check: 2, skip: 3 };
export function rankCampaigns(list) {
  return [...list].sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || (b.profit ?? -1e9) - (a.profit ?? -1e9));
}
