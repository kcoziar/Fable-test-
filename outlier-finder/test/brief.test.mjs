import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FAMILIES, GENERAL, familyOf, brief } from '../engine/brief.js';
import { rankProducts } from '../engine/score.js';
import { unpack } from '../engine/pack.js';

const ALL = [...FAMILIES, GENERAL];
const texts = (f) => [f.question, ...f.titles, f.open, ...f.tests.flat(), f.compare, f.care];

test('every plan is complete', () => {
  assert.equal(new Set(ALL.map((f) => f.key)).size, ALL.length, 'keys are unique');
  for (const f of ALL) {
    assert.equal(f.titles.length, 3, f.key);
    assert.ok(f.titles.every((t) => /\{(the|name)\}/.test(t)), `${f.key}: titles name the product`);
    assert.ok(f.tests.length >= 4 && f.tests.length <= 6, `${f.key}: ${f.tests.length} tests`);
    assert.ok(f.tests.every((t) => t.length === 2), f.key);
    assert.ok(texts(f).every((t) => typeof t === 'string' && t.trim().length > 7), f.key);
    assert.ok(f.question.endsWith('?'), f.key);
    assert.ok(f === GENERAL || (f.things.length && f.match instanceof RegExp), f.key);
  }
});

test('plans never promise a result, a price or a rating', () => {
  for (const f of ALL) for (const t of texts(f)) {
    assert.doesNotMatch(t, /\$|\b(cheap|bargain|discount|on sale|best|amazing|perfect|must-have|guaranteed)\b/i, `${f.key}: ${t}`);
    assert.doesNotMatch(t, /\b(\d stars?|reviews?|star ratings?|customer ratings?)\b/i, `${f.key}: ${t}`);
  }
  // Health words may only appear where the plan says not to use them
  for (const f of ALL) for (const t of texts(f)) if (/\b(cures?|heals?|treats|relief|circulation|heat stroke)\b/i.test(t)) assert.match(t, /don’t|never|no words such as/i, `${f.key}: ${t}`);
});

const plan = (title, category, brand = 'Acme') => brief({ title, category, brand });

test('products get the plan that fits', () => {
  for (const [title, category, family] of [
    ['Westinghouse ePX3100s Electric Pressure Washer, 2100 Max PSI', 'Pressure Washers', 'pressure-washer'],
    ['Rechargeable Beard Trimmer for Men: 12-in-1 Grooming Kit', 'Beard & Mustache Trimmers', 'trimmer'],
    ['The Lawn Mower 5.0 Ultra Groin & Body Hair Trimmer', 'Body Groomers', 'trimmer'],
    ['12 Inch Queen Size Mattress in a Box', 'Mattresses', 'mattress'],
    ['Air Purifier for Large Rooms, HEPA Filter for Smoke', 'HEPA Air Purifiers', 'air-purifier'],
    ['27 inch Smokeless Fire Pit with Waterproof Cover', 'Fire Pits', 'fire-pit'],
    ['Outdoor Propane Fire Pit Table, 50,000 BTU', 'Fire Tables', 'gas-fire-pit'],
    ['Automatic Litter Box, Self-Cleaning, App Control', 'Litter Boxes', 'litter-box'],
    ['31.5" Cat Litter Box Enclosure Furniture', 'Litter Box Enclosures', 'plain-litter-box'],
    ['Wireless Over-Ear Headphones', undefined, 'headphones'],
    ['Heated Neck and Back Massager', undefined, 'massager'],
  ]) assert.equal(plan(title, category).family, family, title);
});

test('spare parts and add-ons don’t get the plan of their machine', () => {
  for (const [title, category] of [
    ['Replacement HEPA Filter for Levoit Air Purifier', 'HEPA Filter Air Purifiers'],
    ['The Pool Cleaner 2 Wheel Head ONLY', 'Automatic Pool Cleaner Replacement Parts'],
    ['Cover for 55 Inch Gas Grill', 'Grill Covers'],
    ['SmartSensor 2-Pack', 'Thermostats & Accessories: Accessories'],
  ]) assert.equal(familyOf({ title, category }).key, 'general', title);
});

test('titles read well', () => {
  const [ask, list] = plan('NEO CHAIR Office Desk Chair with Lumbar Support', 'Home Office Desk Chairs', 'NEO CHAIR').titles;
  assert.match(ask, /the NEO CHAIR /); assert.doesNotMatch(ask, /chair chair/i); assert.match(list, /^NEO CHAIR: /);
  assert.match(plan('Hair Clippers for Men', 'Hair Clippers').titles[0], /^Do the Acme hair clippers /);
  assert.match(plan('Floor Lamp with Remote', 'Floor Lamps').titles[0], /^How bright is the Acme floor lamp\?$/);
  assert.match(plan('Ergonomic Office Chair', 'Home Office Desk Chairs', '').titles[0], /this office chair/);
  assert.match(plan('Ergonomic Office Chair', 'Home Office Desk Chairs', 'Amazon Renewed').titles[0], /this office chair/);
  assert.match(plan('32" ViewFinity S7 Monitor', 'Monitors').titles[0], /the Acme monitor /);
  const long = plan('Twelve Setting Countertop Reverse Osmosis System', 'Under-Sink & Countertop Filtration', 'A Brand With A Remarkably Long Name').titles;
  assert.ok(long.every((t) => t.length <= 60), long.join(' | '));
  assert.ok(brief({}).titles.every((t) => t.length <= 60), 'works without any details');
});

const file = new URL('../app/data/products.json', import.meta.url);
test('the product list is covered', { skip: !fs.existsSync(file) && 'The product list isn’t in the repository' }, () => {
  const seasons = JSON.parse(fs.readFileSync(new URL('../app/data/seasons.json', import.meta.url)));
  const { list } = rankProducts(JSON.parse(fs.readFileSync(file)).map(unpack), { seasons, asOf: new Date('2026-12-23T12:00:00Z') });
  const covered = (l) => l.filter((s) => familyOf(s).key !== 'general').length / l.length;
  assert.equal(covered(list.filter((s) => ['buy', 'campaign'].includes(s.verdict))), 1, 'everything worth buying has its own plan');
  assert.ok(covered(list.filter((s) => s.verdict !== 'skip')) > .95);
  for (const s of list) for (const t of brief(s).titles) {
    assert.ok(t.length <= 60, `${t.length}: ${t}`);
    assert.ok(t.endsWith('?') || t.includes(': ') || t.startsWith('What to know about'), t);
    assert.doesNotMatch(t, /\{|\}|undefined|\b(\w+) \1\b/i, t);
  }
});
