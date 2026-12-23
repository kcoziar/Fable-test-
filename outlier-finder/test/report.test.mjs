import test from 'node:test';
import assert from 'node:assert/strict';
import { readReport, withBonus, oddRate } from '../engine/report.js';

const videos = [
  ['B0TEST0001', { title: 'Acme Cordless Pressure Washer' }],
  ['B0TEST0002', { title: 'Acme Cordless Pressure Washer with Foam Cannon and 2 Batteries' }],
  ['B0TEST0003', { title: 'Fan' }],
];
const products = (r) => Object.fromEntries([...r.products].map(([asin, p]) => [asin, p.earned]));

test('a report with product codes', () => {
  const r = readReport([['Fee report'], ['Category', 'Name', 'ASIN', 'Ad Fees($)'],
    ['Garden', 'Grill, big', 'B0TEST0001', '$1,010.50'], ['Garden', 'Grill', 'b0test0001', '-10.50'], ['Home', 'Lamp', 'B0TEST0009', '($3.00)'], ['Total', '', '', '997']]);
  assert.deepEqual(products(r), { B0TEST0001: 1000, B0TEST0009: -3 });
  assert.equal(r.products.get('B0TEST0001').title, 'Grill, big');
  assert.equal(r.campaign, false);
});

test('the total counts, not the commission rate or the earnings before returns', () => {
  const r = readReport([['Product Title', 'Commission Rate', 'Items Shipped Earnings', 'Items Returned Earnings', 'Total Earnings'], ['Fan', '3.00%', '$12.00', '$2.00', '$10.00']], videos);
  assert.deepEqual(products(r), { B0TEST0003: 10 });
});

test('products without a code are found by name, also when it’s cut short', () => {
  const report = (...names) => readReport([['Product Title', 'Total Earnings'], ...names.map((n, i) => [n, `$${i + 1}`])], videos);
  assert.deepEqual(products(report('ACME cordless pressure washer')), { B0TEST0001: 1 });
  assert.deepEqual(products(report('Acme Cordless Pressure Washer with Foam Ca...')), { B0TEST0002: 1 });
  assert.deepEqual(products(report('Acme Cordless Pressure Washer with Foam Cannon and 2 Batteries, Blue')), { B0TEST0002: 1 });
  // Too short to be sure, and one that isn't in the list
  const r = report('Fan with Remote', 'Someone Else’s Lamp for the Living Room');
  assert.deepEqual(products(r), {});
  assert.deepEqual(r.unknown, { count: 2, earned: 3 });
});

test('hidden amounts are never read as nothing', () => {
  const r = readReport([['Product Title', 'Clicks', 'Total Earnings'], ['Fan', '3', '–'], ['Acme Cordless Pressure Washer', '2', '-'], ['Someone Else’s Lamp', '1', ''], ['Others', '6', '$4.50'], ['Storefront', '9', '$0.00']], videos);
  assert.deepEqual(products(r), {});
  assert.equal(r.hidden, 3);
  assert.equal(r.others, 4.5);
});

test('campaign income is told apart, and other files are refused', () => {
  const campaigns = readReport([['Campaign title', 'Clicks', 'Shipped items', 'Revenue', 'Commission rate', 'Commission income'], ['Spring washers', '20', '2', '$200', '10%', '$20']]);
  assert.equal(campaigns.campaign, true); assert.equal(campaigns.listed, false);
  const both = readReport([['Campaign', 'ASIN', 'Commission income'], ['Spring washers', 'B0TEST0001', '$20']]);
  assert.equal(both.campaign, true); assert.deepEqual(products(both), { B0TEST0001: 20 });
  assert.equal(readReport([['Order Date', 'ASIN', 'Product Name'], ['2026-01-05', 'B0TEST0001', 'Washer']]), null);
  assert.equal(readReport([]), null);
});

test('campaign income shows in the share of the sales', () => {
  const head = ['Product Title', 'Ordered Revenue', 'Commission Rate', 'Items Shipped Revenue', 'Items Shipped Earnings', 'Items Returned Revenue', 'Items Returned Earnings', 'Total Earnings'];
  const r = readReport([head, ['Fan', '$900', '3.00%', '$400.00', '$12.00', '$100.00', '$3.00', '$9.00'], ['Acme Cordless Pressure Washer', '$500', '13.00%', '$500.00', '$65.00', '–', '–', '$65.00']], videos);
  const [fan, washer] = ['B0TEST0003', 'B0TEST0001'].map((a) => r.products.get(a));
  assert.equal(fan.sales, 300); assert.equal(withBonus(fan), false);
  assert.equal(washer.sales, 500); assert.equal(withBonus(washer), true);
  // Without the sales nobody can tell
  const old = readReport([['Name', 'ASIN', 'Earnings'], ['Fan', 'B0TEST0003', '$65']]).products.get('B0TEST0003');
  assert.equal(old.sales, null); assert.equal(withBonus(old), false);
});

test('a bonus on some of the sales shows, too', () => {
  assert.equal(oddRate({ sales: 9999, earned: 299.97 }), false); // 3%
  assert.equal(oddRate({ sales: 9999, earned: 449.95 }), true); // 3%, and 10% more on some of them
  assert.equal(oddRate({ sales: 40, earned: 0.5 }), false); // 1.25%
  assert.equal(oddRate({ sales: 0, earned: 5 }), false);
});
