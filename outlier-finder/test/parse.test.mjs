import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseProductPage, parseBought, parseUsd, parseVideoRow, parseImageBlock, videoMaker, guessBrandVideos,
  parseRanks, parseVariants, parseVideoBadge, parseVideoDate, parseDuration, fromLightCheck, fromSearchCard, decodeEntities, brandFromTitle
} from '../engine/parse.js';
import { categoryOf } from '../engine/pack.js';
import { videoRoom } from '../engine/score.js';

// Everything below is made up. It copies the structure of a product page, not anyone's content.
const video = (over = {}) => ({
  productAsin: 'B0TEST0001', aciContentId: 'amzn1.vse.video.abc', creatorType: 'Influencer', vendorName: '',
  publicName: 'Someone', profileLink: '/shop/someone', title: 'My honest look', formattedDuration: '1:20', videoAge: 'Jul 4, 2026', ...over,
});
const attr = (value) => JSON.stringify(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;');

const page = ({ row = [video()], badge = '6 VIDEOS', gallery = '' } = {}) => `
<html><body>
<div id="wayfinding-breadcrumbs_feature_div"><ul><li><a href="#">Patio, Lawn &amp; Garden</a></li><li><a href="#">Pressure Washers</a></li></ul></div>
<span id="glow-ingress-line2"> Chicago 60601 </span>
<span id="productTitle"> Acme Pressure Washer, 2,300 PSI &amp; Hose </span>
<a id="bylineInfo" href="#">Visit the Acme Store</a>
<span id="apex-pricetopay-accessibility-label" class="x">$129.95 with 10 percent savings</span>
<span id="social-proofing-faceout-title-tk_bought"> <span class="a-text-bold">3K+ bought</span><span> in past month</span></span></div>
<span id="videoCount" class="a-size-mini">${badge}</span>
<div data-gl-product-group="gl_lawn_and_garden"></div>
<script>"dimensionToAsinMap" : {"0":"B0TEST0001","1":"B0TEST0002"}; ${gallery}</script>
<th>Best Sellers Rank</th><td><span><ul><li><span>#41,811 in Patio, Lawn &amp; Garden (<a href="#">See Top 100 in Patio</a>)</span></li><li><span>#26 in <a href="#">Pressure Washers</a></span></li></ul></span></td>
Date First Available </td> <td class="prodDetAttrValue"> November 25, 2025 </td>
<span class="a-color-base">New (11) from</span>
<div class="video-items-metadata" data-video-items="${attr(row)}"></div>
</body></html>`;

test('reads a product page', () => {
  const p = parseProductPage(page(), 'B0TEST0001');
  assert.equal(p.title, 'Acme Pressure Washer, 2,300 PSI & Hose');
  assert.equal(p.brand, 'Acme');
  assert.equal(p.price, 129.95);
  assert.equal(p.bought, 3000);
  assert.deepEqual(p.crumbs, ['Patio, Lawn & Garden', 'Pressure Washers']);
  assert.equal(p.productGroup, 'lawn_and_garden');
  assert.equal(p.variants, 2);
  assert.equal(p.offers, 11);
  assert.equal(p.firstAvailable, '2025-11-25');
  assert.deepEqual(p.ranks, [{ rank: 41811, category: 'Patio, Lawn & Garden' }, { rank: 26, category: 'Pressure Washers' }]);
  assert.equal(p.videoBadge, 6);
  assert.deepEqual(p.row, [{ maker: 'influencer', seconds: 80, uploaded: '2026-07-04' }]);
  assert.equal(p.returnedBadge, false);
});

test('keeps no creator names', () => {
  const text = JSON.stringify(parseProductPage(page(), 'B0TEST0001'));
  assert.doesNotMatch(text, /Someone|someone|honest look/);
});

test('sees the frequently returned badge', () => {
  const html = `${page()}<span class="ripers-hrr-badge-title">Frequently returned item</span>`;
  assert.equal(parseProductPage(html, 'B0TEST0001').returnedBadge, true);
});

test('counts brand videos in both gallery layouts', () => {
  const items = [{ aciContentId: 'amzn1.ive.vendor.video.1', durationSeconds: 30 }, { aciContentId: 'amzn1.vse.video.2', durationSeconds: 60 }];
  const one = parseImageBlock(`'videos': A.$.parseJSON('${JSON.stringify(items)}')`);
  assert.deepEqual(one.videos.map((v) => v.maker), ['brand', 'influencer']);
  const two = parseImageBlock(`jQuery.parseJSON('${JSON.stringify({ dataInJson: null, totalVideoCount: 6, videos: items })}');`);
  assert.equal(two.total, 6);
  assert.equal(two.videos.length, 2);
  assert.deepEqual(parseImageBlock('nothing here'), { total: null, videos: [] });
});

test('bought in past month', () => {
  assert.equal(parseBought('1K+ bought in past month'), 1000);
  assert.equal(parseBought('2.5K+ bought in past month'), 2500);
  assert.equal(parseBought('50+ bought in past month'), 50);
  assert.equal(parseBought('2K+ bought in past week 8K+ bought in past month'), 8000);
  assert.equal(parseBought('700+ bought in past week'), 3000);
  assert.equal(parseBought(''), null);
  assert.equal(parseBought(null), null);
});

test('only dollars count as a price', () => {
  assert.equal(parseUsd('$1,299.00'), 1299);
  assert.equal(parseUsd('GBP 112.84'), null);
  assert.equal(parseUsd('£99.00'), null);
  assert.equal(parseUsd('$0.00'), null);
});

test('who made a video', () => {
  assert.equal(videoMaker('amzn1.vse.video.1'), 'influencer');
  assert.equal(videoMaker('amzn1.ive.seller.video.1'), 'brand');
  assert.equal(videoMaker('amzn1.productreview.1'), 'customer');
  assert.equal(videoMaker('', 'Influencer'), 'influencer');
  assert.equal(videoMaker('amzn1.ive.video.1', '', 'Amazon Videos'), 'amazon');
  assert.equal(videoMaker('', ''), 'unknown');
});

test('broken or missing video data does not throw', () => {
  assert.deepEqual(parseVideoRow('not json'), []);
  assert.deepEqual(parseVideoRow('{"a":1}'), []);
  assert.deepEqual(parseVideoRow(undefined), []);
  assert.deepEqual(parseRanks('<p>none</p>'), []);
  assert.equal(parseVariants('"dimensionToAsinMap" : {broken'), 1);
  assert.equal(parseProductPage('<html></html>').title, null);
});

test('dates, lengths and entities', () => {
  assert.equal(parseVideoDate('Jul 4, 2026'), '2026-07-04');
  assert.equal(parseVideoDate('yesterday'), null);
  assert.equal(parseDuration('1:02:03'), 3723);
  assert.equal(parseDuration('soon'), null);
  assert.equal(decodeEntities('Tom &amp; Jerry &#39;s &#x2019;'), 'Tom & Jerry \'s ’');
});

test('works out brand videos from the badge', () => {
  const inf = (n) => Array.from({ length: n }, () => ({ maker: 'influencer' }));
  assert.equal(guessBrandVideos(0, inf(3)), 0); // no badge means no gallery
  assert.equal(guessBrandVideos(4, inf(3)), 1);
  assert.equal(guessBrandVideos(20, inf(10)), 5);
});

test('live check gives the same fields', () => {
  const p = fromLightCheck({
    title: ' Acme Fan ', brand: 'Brand: Acme', price: '$49.99', bought: '500+ bought in past month', badge: '3 VIDEOS',
    row: JSON.stringify([video(), video()]), group: 'gl_home', crumbs: ['Home &amp; Kitchen', 'Fans'], variants: ['A', 'B', 'B'], returned: null, availability: 'In Stock',
  }, 'B0TEST0009');
  assert.equal(p.brand, 'Acme');
  assert.equal(p.price, 49.99);
  assert.equal(p.bought, 500);
  assert.equal(p.variants, 2);
  assert.equal(p.brandVideos, 1);
  assert.equal(p.row.length, 2);
  assert.equal(p.productGroup, 'home');
  assert.deepEqual(p.crumbs, ['Home & Kitchen', 'Fans']);
  assert.equal(fromLightCheck({ title: null }, 'B0TEST0009'), null);
  assert.equal(fromLightCheck(null, 'B0TEST0009'), null);
});

test('a page with just one video says “VIDEO”, without a number', () => {
  const own = video({ aciContentId: 'amzn1.ive.seller.video.abc', creatorType: 'Seller' });
  const full = parseProductPage(page({ badge: 'VIDEO', row: [own] }), 'B0TEST0001');
  const live = fromLightCheck({ title: 'Acme Fan', badge: 'VIDEO', row: JSON.stringify([own]), group: null, groupId: 'gl_home' }, 'B0TEST0009');
  for (const p of [full, live]) {
    assert.equal(p.videoBadge, 1);
    assert.equal(p.brandVideos, 1);
    assert.equal(videoRoom(p, Date.now()).state, 'open'); // the best kind of page: the brand has a video and no creator does
  }
  assert.equal(live.productGroup, 'home');
  assert.deepEqual(['12 VIDEOS', ' 2 Videos ', '360° VIEW', '', null].map(parseVideoBadge), [12, 2, null, null, null]);
});

test('search cards ignore foreign prices', () => {
  assert.equal(fromSearchCard({ asin: 'B0TEST0001', price: { amount: 10, currency: 'GBP' } }).price, null);
  assert.equal(fromSearchCard({ asin: 'B0TEST0001', price: { amount: 10, currency: 'USD' }, bought_past_month: '2K+' }).bought, 2000);
});

test('brand from the title, but only when it looks like one', () => {
  assert.equal(brandFromTitle('Westinghouse ePX3100s Electric Pressure Washer'), 'Westinghouse');
  assert.equal(brandFromTitle('Philips Hue Play Floor Lamp'), 'Philips Hue');
  assert.equal(brandFromTitle('Water Softener Salt Pellets, 40 lb'), null);
  assert.equal(brandFromTitle('6-in-1 Portable Washer'), null);
  assert.equal(brandFromTitle(null), null);
});

test('a category that says little gets the one above it', () => {
  assert.equal(categoryOf(['Home & Kitchen', 'Heating, Cooling & Air Quality', 'Air Conditioners', 'Portable']), 'Portable Air Conditioners');
  assert.equal(categoryOf(['Pet Supplies', 'Cats', 'Beds & Furniture', 'Trees']), 'Cat Trees');
  assert.equal(categoryOf(['Backyard Birding & Wildlife', 'Birds', 'Feeders']), 'Bird Feeders');
  assert.equal(categoryOf(['Backyard Birding & Wildlife', 'Birds', 'Birdhouses']), 'Birdhouses');
  assert.equal(categoryOf(['Kitchen Utensils & Gadgets', 'Thermometers & Timers', 'Meat']), 'Thermometers & Timers: Meat');
  assert.equal(categoryOf(['Patio, Lawn & Garden', 'Pressure Washers']), 'Pressure Washers');
  assert.equal(categoryOf(['Books']), 'Books');
  assert.equal(categoryOf(undefined), undefined);
});
