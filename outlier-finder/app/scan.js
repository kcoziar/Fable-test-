// Live checks. They read public product pages through your own Firecrawl connection, one credit a
// page and five a list. Nothing here signs in to Amazon or knows your Associates account.

import { LIGHT_RULES, fromLightCheck, fromSearchCard } from '../engine/parse.js';

const SERVER = 'Firecrawl';
const GOAL = 'Check how many video spots are still free on a product page';
export const COST = { list: 5, page: 1 };

export class ScanError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const CONNECTORS = 'claude.ai, under Settings and then Connectors';
const ALLOW = 'Firecrawl needs your permission. Try again and choose Allow when Claude asks.';
const CLOSED = 'Pages can’t use this Firecrawl tool on your account.';
const QUIET = 'Firecrawl isn’t answering. Try again in a minute.';
const SAY = {
  off: 'Live checks only work when you open this page on claude.ai. You can still type the numbers in yourself.',
  needs_reauth: `Your Firecrawl connection has expired. Reconnect it on ${CONNECTORS}.`,
  server_not_connected: `Firecrawl isn’t connected. Add it on ${CONNECTORS}.`,
  selection_required: 'You have more than one Firecrawl connection. Try again and choose one when Claude asks.',
  not_in_manifest: 'This page isn’t allowed to use Firecrawl yet. Try again and choose Allow when Claude asks.',
  approval_required: ALLOW, consent_required: ALLOW, consent_denied: ALLOW, not_granted: ALLOW,
  blocked_by_policy: CLOSED, org_disabled: CLOSED,
  rate_limited: 'Too many checks at once. Wait a minute and carry on.',
  server_unavailable: QUIET, unavailable: QUIET,
  cancelled: 'Stopped.',
};
const TERMS = 'Firecrawl wants you to accept the terms for its Amazon data first. Do that in your account on firecrawl.dev, then try again.';
function explain(e) {
  if (SAY[e?.code]) return SAY[e.code];
  const text = String(e?.message || '');
  if (/credit|payment|402/i.test(text)) return 'Your Firecrawl account is out of credits.';
  if (/\bterms\b/i.test(text)) return TERMS;
  if (e?.code === 'tool_error') return 'Amazon or Firecrawl refused this one. Try it again later.';
  return 'The check didn’t work. Try again in a minute.';
}
// These won't get better by trying the next product.
export const isFatal = (e) => /^(off|needs_reauth|server_not_connected|selection_required|not_in_manifest|approval_required|consent_|blocked_by_|org_disabled|unavailable|capability_|not_granted|held_)/.test(e?.code || '')
  || /out of credits/.test(e?.message || '');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(tool, input, wanted, signal) {
  const mcp = (await window.claude?.use?.('mcp').catch(() => null)) ?? null;
  if (!mcp) throw new ScanError('off', SAY.off);
  for (let attempt = 0; ; attempt++) {
    try {
      const answer = wanted(await mcp.callTool(SERVER, tool, input, { cache: false, signal }));
      if (answer) return answer;
      throw new ScanError('empty', 'Firecrawl sent an answer this page can’t read. Try again in a minute.');
    } catch (e) {
      if (e instanceof ScanError) throw e;
      if (e?.retryable && attempt === 0 && !signal?.aborted) { await pause(Math.min(20000, e.retryAfterMs ?? 900) + Math.random() * 600); continue; }
      throw new ScanError(e?.code || 'unknown', explain(e));
    }
  }
}

// Every piece of JSON in an answer. Long answers come as an attached file with a short preview beside it.
function pieces(result) {
  const list = [result?.structuredContent, result?.payload];
  const texts = [];
  for (const block of result?.content || []) {
    if (block.resource?.text) texts.unshift(block.resource.text);
    else if (block.resource?.blob) texts.unshift(new TextDecoder().decode(Uint8Array.from(atob(block.resource.blob), (c) => c.charCodeAt(0))));
    else if (block.type === 'text') texts.push(block.text);
  }
  for (const t of texts) { try { list.push(JSON.parse(t)); } catch { /* plain words */ } }
  return list.filter((x) => x && typeof x === 'object' && !x.preview);
}

const readPage = (result) => pieces(result).map((x) => x.parsed || x.data?.parsed).find(Boolean);
const readList = (result) => {
  const answer = pieces(result).map((x) => x.data?.alexandria?.[0] || x.alexandria?.[0]).find(Boolean);
  if (!answer) return null;
  if (answer.error) throw new ScanError('list', /\bterms\b/i.test(JSON.stringify(answer.error)) ? TERMS : 'Amazon didn’t return that list. Try again, or choose another one.');
  return Array.isArray(answer.data?.results) ? answer.data.results : null;
};

// One product page -> a record for the list, or null when Amazon showed something else.
// onlyMainContent is off because the box with the stock and the seller counts as a side column.
export async function checkPage(asin, signal) {
  const found = await call('firecrawl_scrape', {
    url: `https://www.amazon.com/dp/${asin}?psc=1`, formats: ['parse'], parseOptions: { rules: LIGHT_RULES }, onlyMainContent: false, domainTools: false, maxAge: 0, objective: GOAL,
  }, readPage, signal);
  return fromLightCheck(found, asin);
}

const list = (capability, options, signal) => call('alexandria_library_read', {
  objective: 'Find products that sell fast and have few review videos', calls: [{ provider: 'amazon-com', capability, options }],
}, readList, signal);

export async function newReleases(place, signal) {
  const results = await list('products/bestsellers', { department: place.department, node: place.node, list_type: 'new-releases', page: 1 }, signal);
  return results.map((r) => ({ asin: r.asin, title: r.title || null, rank: r.rank, price: r.price?.currency === 'USD' ? r.price.amount : null, bought: null }));
}

export async function search({ query, min, max }, signal) {
  const options = { query, sort: 'exact-aware-popularity-rank', page: 1, zip: '60601' };
  if (min) options.min_price = min;
  if (max) options.max_price = max;
  const results = await list('products/search', options, signal);
  return results.map((r) => fromSearchCard(r)).filter((r) => !r.sponsored || r.bought);
}

// Check several products, a few at a time. `each` hears about every one as it finishes.
export async function checkMany(items, each, signal) {
  const waiting = [...items];
  let stop = null;
  const worker = async () => {
    while (waiting.length && !stop && !signal?.aborted) {
      const item = waiting.shift();
      try { each(item, await checkPage(item.asin, signal), null); } catch (e) {
        if (isFatal(e)) stop = e; else each(item, null, e);
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (stop) throw stop;
}
