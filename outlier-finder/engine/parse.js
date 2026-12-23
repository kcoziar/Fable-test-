// Turns raw Amazon product pages and search results into plain product records.
// Runs unchanged in the browser and in Node: no DOM, no dependencies.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#34': '"' };

export function decodeEntities(text) {
  if (!text) return '';
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, code) => {
    const key = code.toLowerCase();
    if (key in ENTITIES) return ENTITIES[key];
    if (key.startsWith('#x')) return safeCodePoint(parseInt(key.slice(2), 16), whole);
    if (key.startsWith('#')) return safeCodePoint(parseInt(key.slice(1), 10), whole);
    return whole;
  });
}

function safeCodePoint(n, fallback) {
  return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : fallback;
}

export function plainText(html) {
  return decodeEntities(String(html ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// "1K+ bought in past month" -> 1000. The badge is a floor, not an exact count.
// A page can carry a weekly figure as well. The monthly one wins, and a weekly figure on its
// own is scaled up to a month.
export function parseBought(text) {
  const found = [...String(text ?? '').matchAll(/(\d[\d.,]*)\s*([KM])?\s*\+(?:[^+]*?past\s+(week|month))?/gi)];
  const m = found.find((f) => /month/i.test(f[3])) || found[0];
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const mult = { k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1;
  return Math.round(n * mult * (/week/i.test(m[3]) ? 30 / 7 : 1));
}

// Only US dollars count. A page served to a foreign visitor shows other currencies,
// and treating those as dollars would corrupt every estimate downstream.
export function parseUsd(text) {
  const m = /(?:US)?\$\s*([\d,]+(?:\.\d{1,2})?)/.exec(text ?? '');
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// "Jul 4, 2026" -> "2026-07-04"
export function parseVideoDate(text) {
  const m = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/.exec(text ?? '');
  if (!m) return null;
  const month = MONTHS[m[1].toLowerCase()];
  if (month === undefined) return null;
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

export function parseDuration(text) {
  const parts = String(text ?? '').split(':').map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

// Who made a video. The content id prefix is the reliable signal; creatorType is the fallback.
export function videoMaker(contentId, creatorType, vendorName) {
  const id = contentId || '';
  if (/ive\.(seller|vendor)/.test(id)) return 'brand';
  if (id.includes('productreview')) return 'customer';
  if (id.includes('vse.video')) return 'influencer';
  if (/^amazon videos$/i.test(vendorName || '')) return 'amazon';
  const type = (creatorType || '').toLowerCase();
  if (type === 'influencer') return 'influencer';
  if (type === 'customer') return 'customer';
  if (type === 'seller' || type === 'vendor' || type === 'brand') return 'brand';
  if (id.includes('ive.video')) return 'amazon';
  return 'unknown';
}

// The "Videos for this product" row: a JSON array kept in a data-video-items attribute.
// Only who made each video, how long it is and when it went up are kept. Creators' names are not.
export function parseVideoRow(json) {
  let items;
  try {
    items = JSON.parse(json);
  } catch {
    try { items = JSON.parse(decodeEntities(json)); } catch { return []; }
  }
  if (!Array.isArray(items)) return [];
  return items.map((v) => ({
    maker: videoMaker(v.aciContentId, v.creatorType, v.vendorName),
    seconds: parseDuration(v.formattedDuration),
    uploaded: parseVideoDate(v.videoAge),
  }));
}

// The gallery beside the product photos. Amazon writes its video list in one of two layouts.
export function parseImageBlock(html) {
  const total = /totalVideoCount['"]?\s*:\s*['"]?(\d+)/.exec(html);
  const list = /'videos'\s*:\s*A\.\$\.parseJSON\('([\s\S]*?)'\)/.exec(html);
  const whole = /jQuery\.parseJSON\('(\{"dataInJson"[\s\S]*?[^\\])'\);/.exec(html);
  const read = (text) => { try { return JSON.parse(text.replace(/\\'/g, "'")); } catch { return null; } };
  const videos = (list && read(list[1])) || (whole && read(whole[1])?.videos) || [];
  return {
    total: total ? Number(total[1]) : null,
    videos: (Array.isArray(videos) ? videos : []).map((v) => ({
      maker: videoMaker(v.aciContentId, v.creatorProfile?.creatorType, v.creatorProfile?.name),
      seconds: Number(v.durationSeconds) || null,
    })),
  };
}

// "7 VIDEOS" -> 7. With just one video the badge has no number: "VIDEO".
export function parseVideoBadge(text) {
  const m = /(\d+)?\s*VIDEOS?\b/i.exec(plainText(text));
  return m ? Number(m[1] || 1) : null;
}

// Amazon's "7 VIDEOS" badge counts up to 5 brand, 5 influencer and 10 customer videos, and it
// only appears once the brand has a video of its own. When the brand's own list is not readable,
// work out its size from the badge and the row below. Where the answer was known, this
// was right on 66% of 1,180 pages and within one video on 86%.
export function guessBrandVideos(badge, row) {
  if (!badge) return 0;
  const count = (maker) => row.filter((v) => v.maker === maker).length;
  const inRow = count('brand');
  if (row.length >= 10) return Math.min(5, Math.max(1, inRow, badge - 15));
  const most = Math.max(1, badge - Math.min(5, count('influencer')));
  const least = Math.min(5, Math.max(1, most - count('customer')));
  return Math.min(5, Math.max(least, Math.min(most, inRow || 5)));
}

export function parseRanks(html) {
  const block = /Best Sellers Rank[\s\S]{0,60}?<\/(?:th|span|b)>([\s\S]{0,4000}?)(?:<\/td>|<\/tr>|<\/ul>\s*<\/span>|Customer Reviews)/i.exec(html);
  if (!block) return [];
  const text = plainText(block[1].replace(/\(\s*<a[\s\S]*?<\/a>\s*\)/g, ' '));
  const ranks = [];
  const re = /#([\d,]+)\s+in\s+([^#(]+)/g;
  let m;
  while ((m = re.exec(text))) {
    ranks.push({ rank: Number(m[1].replace(/,/g, '')), category: m[2].replace(/\s+/g, ' ').trim() });
  }
  return ranks;
}

function first(re, html) {
  const m = re.exec(html);
  return m ? m[1] : null;
}

// Every size and color on the listing. Commission only counts for the exact variant tagged,
// so a listing with 40 variants leaks far more sales than one with two.
export function parseVariants(html) {
  const map = /"dimensionToAsinMap"\s*:\s*(\{[^{}]*\})/.exec(html);
  if (!map) return 1;
  try {
    return Math.max(1, new Set(Object.values(JSON.parse(map[1]))).size);
  } catch { return 1; }
}

// "November 25, 2025" or "25 November 2025" -> "2025-11-25". Missing on most pages.
export function parseFirstAvailable(html) {
  const m = /Date First Available[\s\S]{0,400}?(?:([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4})|(\d{1,2}) ([A-Z][a-z]{2})[a-z]*\.? (\d{4}))/.exec(html);
  if (!m) return null;
  return m[1] ? parseVideoDate(`${m[1]} ${m[2]}, ${m[3]}`) : parseVideoDate(`${m[5]} ${m[4]}, ${m[6]}`);
}

export function parseProductPage(html, asinHint = null) {
  const asin = asinHint || first(/&landingAsin=([A-Z0-9]{10})/, html);
  const title = plainText(first(/id="productTitle"[^>]*>([\s\S]*?)<\/span>/, html));
  const badge = parseVideoBadge(first(/id="videoCount"[^>]*>([^<]*)</, html));
  const block = parseImageBlock(html);
  const rowJson = first(/data-video-items="([^"]*)"/, html);
  const row = rowJson ? parseVideoRow(decodeEntities(rowJson)) : [];
  const videoBadge = badge ?? block.total;

  const crumbHtml = first(/id="wayfinding-breadcrumbs_feature_div"([\s\S]*?)<\/ul>/, html) || '';
  const crumbs = [...crumbHtml.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)].map((m) => plainText(m[1])).filter(Boolean);
  const boughtHtml = first(/id="social-proofing-faceout-title-tk_bought"[^>]*>([\s\S]{0,400}?)<\/div>/, html)
    || first(/id="social-proofing-faceout-title-tk_bought"[^>]*>([\s\S]{0,300})/, html);
  const priceText = first(/apex-pricetopay-accessibility-label"[^>]*>([\s\S]{0,80}?)<\/span>/, html)
    || first(/class="[^"]*priceToPay[^"]*"[^>]*>[\s\S]{0,200}?class="a-offscreen">([^<]+)</, html)
    || first(/id="corePrice[\s\S]{0,1500}?class="a-offscreen">([^<]+)</, html);

  return {
    asin,
    title: title || null,
    shipsTo: plainText(first(/id="glow-ingress-line2"[^>]*>([\s\S]*?)<\/span>/, html)) || null,
    brand: cleanBrand(plainText(first(/<a[^>]*\sid="bylineInfo"[^>]*>([\s\S]*?)<\/a>/, html))) || brandFromTitle(title),
    price: parseUsd(plainText(priceText)),
    bought: parseBought(plainText(boughtHtml)),
    ranks: parseRanks(html),
    crumbs,
    productGroup: first(/data-gl-product-group(?:-id)?="gl_([a-z_]+?)"/, html),
    displayGroup: first(/productGroupId=([a-z_]+?)_display_on_website/, html)
      || first(/"productGroupID"\s*:\s*"([a-z_]+?)_display_on_website"/, html),
    productType: first(/productTypeDefinition=([A-Z_]+)/, html),
    variants: parseVariants(html),
    parentAsin: first(/&parentAsin=([A-Z0-9]{10})/, html),
    seller: plainText(first(/id="sellerProfileTriggerId"[^>]*>([^<]*)</, html)) || null,
    offers: intOrNull(first(/>\s*New(?: (?:&amp;|&) Used)? \((\d+)\) from/, html)) || 1,
    firstAvailable: parseFirstAvailable(html),
    keepBadge: /Customers usually keep this item/i.test(html),
    returnedBadge: /hrr-badge-title|>\s*Frequently returned item\s*</i.test(html),
    unavailable: /Currently unavailable/i.test(first(/id="availability"([\s\S]{0,1200})/, html) || ''),
    videoBadge,
    brandVideos: block.videos.length || guessBrandVideos(videoBadge, row),
    row,
  };
}

export function cleanBrand(byline) {
  if (!byline) return null;
  const m = /^Visit the (.+?) Store$/i.exec(byline) || /^Brand:\s*(.+)$/i.exec(byline);
  const name = (m ? m[1] : byline).trim();
  return !name || /^generic$/i.test(name) ? null : name;
}

// Big brands show a logo where the brand name would be. Their titles start with the name.
const LONG_BRANDS = /^(Philips Hue|Solo Stove|Hotel Chocolat|Instant Pot|GE Profile|Signature Design by Ashley|EF ECOFLOW|CHEF iQ|Amazon Basics|Hamilton Beach|Black Decker|Sharper Image)\b/i;
const PLAIN_WORDS = /^(water|air|gas|solar|small|large|extra|mini|big|new|upgraded|portable|cordless|wireless|electric|digital|smart|automatic|rechargeable|adjustable|folding|foldable|heavy|outdoor|indoor|garden|kitchen|queen|king|twin|full|led|set|pack|kids|dog|cat|pet|men|women|baby|car|home|office)$/i;
export function brandFromTitle(title) {
  const text = (title || '').replace(/[®™©]/g, '').trim();
  const name = LONG_BRANDS.exec(text)?.[1] || /^[^\s,:|(]+/.exec(text)?.[0] || '';
  return /^[a-z][\w+&.'’-]+$/i.test(name.replace(/\s/g, '')) && !PLAIN_WORDS.test(name) ? name : null;
}

function intOrNull(text) {
  if (text == null) return null;
  const n = parseInt(String(text).replace(/,/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

// One card from the search provider -> the same shape the rest of the engine uses.
export function fromSearchCard(card, context = {}) {
  return {
    asin: card.asin,
    title: card.title || null,
    brand: card.brand || null,
    price: card.price?.currency === 'USD' ? card.price.amount : null,
    listPrice: card.list_price?.currency === 'USD' ? card.list_price.amount : null,
    bought: parseBought(card.bought_past_month),
    badges: card.badges || [],
    deal: card.deal_badge || null,
    sponsored: Boolean(card.sponsored),
    image: card.image_url || null,
    ...context,
  };
}

// What the app asks for in a live check: a handful of page elements instead of the whole page.
export const LIGHT_RULES = {
  title: '#productTitle',
  brand: '#bylineInfo',
  price: '#apex-pricetopay-accessibility-label',
  bought: '#social-proofing-faceout-title-tk_bought',
  badge: '#videoCount',
  row: '.video-items-metadata@data-video-items',
  group: '[data-gl-product-group]@data-gl-product-group',
  groupId: '[data-gl-product-group-id]@data-gl-product-group-id', // some pages use this name instead
  crumbs: { selector: '#wayfinding-breadcrumbs_feature_div a', type: 'list' },
  variants: { selector: '#twister-plus-inline-twister li[data-asin]', type: 'list', output: '@data-asin' },
  returned: '.ripers-hrr-badge-title',
  availability: '#availability',
  seller: '#sellerProfileTriggerId, #merchantInfoFeature_feature_div .offer-display-feature-text-message', // Amazon’s own name has no link
};

// The answer to those rules -> the same record parseProductPage gives, or null for a page
// that is not a product (blocked, removed, or a different country's store).
export function fromLightCheck(found, asin) {
  const title = plainText(found?.title);
  if (!title) return null;
  const row = found.row ? parseVideoRow(found.row) : [];
  const videoBadge = parseVideoBadge(found.badge) || 0;
  const variants = Array.isArray(found.variants) ? new Set(found.variants.filter(Boolean)).size : 0;
  return {
    asin,
    title,
    brand: cleanBrand(plainText(found.brand)) || brandFromTitle(plainText(found.title)),
    price: parseUsd(found.price),
    bought: parseBought(found.bought),
    crumbs: (Array.isArray(found.crumbs) ? found.crumbs : []).map(plainText).filter(Boolean),
    productGroup: /^gl_([a-z_]+)$/.exec(found.group || found.groupId || '')?.[1] || null,
    variants: Math.max(1, variants),
    returnedBadge: Boolean(plainText(found.returned)),
    unavailable: /currently unavailable/i.test(found.availability || ''),
    seller: plainText(found.seller) || null,
    videoBadge,
    brandVideos: guessBrandVideos(videoBadge, row),
    row,
  };
}
