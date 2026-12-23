import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FAMILIES, GENERAL, familyOf, brief } from '../engine/brief.js';
import { askMessage, plainLink } from '../engine/message.js';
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

test('risky products carry their own warning', () => {
  for (const [key, warning] of [
    ['pressure-washer', /cut skin.*GFCI/], ['shop-vac', /GFCI/], ['bidet', /GFCI/], ['ceiling-fan', /breaker.*ladder/], ['thermostat', /breaker/],
    ['heater', /into the wall.*three feet/], ['heated-blanket', /Never fold.*babies/], ['heated-mug', /burn/], ['steam-cleaner', /burns/],
    ['gas-fire-pit', /Outdoors only.*soapy water/], ['propane-torch', /Outdoors only.*burn ban/], ['patio-heater', /outdoors only/], ['grill', /outdoors only.*soapy water/],
    ['power-bank', /hot car.*swells/], ['power-station', /hot car.*fuel generator outdoors/], ['e-ride', /own charger/],
    ['yard-tool', /ladder.*blade/], ['power-tool', /eye protection/], ['mixer', /blades/], ['lights', /ladder.*rain/],
    ['pet-collar', /Never film an animal getting a shock/], ['bark-collar', /Never film an animal getting a shock/], ['baby-gear', /adult/], ['basketball', /adult/],
  ]) assert.match(FAMILIES.find((f) => f.key === key).care, warning, key);
});

test('titles list only what the plan shows, and take no fault for granted', () => {
  for (const f of ALL) for (const t of f.titles) {
    const shown = f.tests.flat().join(' ');
    if (/noise|loud|quiet/i.test(t)) assert.match(shown, /voice|talk|hear|loud|quiet|listen|sounds like/i, `${f.key}: ${t}`);
    if (/battery|run time|one charge/i.test(t)) assert.match(shown, /battery|empty|stops?\b|charg/i, `${f.key}: ${t}`);
    assert.doesNotMatch(t, /\bfails?\b|missing|broken|wrong/i, `${f.key}: ${t}`);
  }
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
    ['Heated Mattress Pad Queen Size with 10 Heat Settings', 'Electric Mattress Pads', 'heated-blanket'],
    ['Heated Seat Cushion for Office Chair, 7 Heat Levels', 'Back & Seat Cushions', 'heated-blanket'],
    ['Compact Vacuum Sealer for Food with 30 Reusable Vacuum Bags', 'Vacuum Sealers', 'vacuum-sealer'],
    ['Power Bank, 26,250mAh 300W Fast Charging', 'Portable Power Banks', 'power-bank'],
    ['Propane Torch with One-Touch Max Fire', 'Weed Torches', 'propane-torch'],
    ['Extra Large Floor Magnifying Glass with Light and Stand', 'Magnifiers', 'magnifier'],
    ['Outdoor Storage Cabinet 36 Cu Ft, Portable Horizontal Storage Shed', 'Storage Sheds', 'outdoor-storage'],
    ['2-in-1 Dog Shock Collar & Dog Bark Collar', 'Electronic Training Collars', 'bark-collar'],
    ['Wagon Stroller for 2 Kids, 180lbs Capacity', 'Pull-Along Wagons', 'baby-gear'],
    ['Farmhouse Kitchen Island with Trash Can Storage & Drop Leaf', 'Mobile Storage Islands', 'furniture'],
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
  assert.match(plan('Floor Lamp with Remote', 'Floor Lamps').titles[0], /^How bright is the Acme floor lamp after dark\?$/, 'a short title gets its ending');
  assert.match(plan('Floor Lamp with Remote', 'Floor Lamps', 'A Much Longer Brand Name').titles[0], /^How bright is the A Much Longer Brand Name floor lamp\?$/, 'a long one doesn’t');
  assert.match(plan('Ergonomic Office Chair', 'Home Office Desk Chairs', '').titles[0], /this office chair/);
  assert.match(plan('Ergonomic Office Chair', 'Home Office Desk Chairs', 'Amazon Renewed').titles[0], /this office chair/);
  assert.match(plan('32" ViewFinity S7 Monitor', 'Monitors').titles[0], /the Acme monitor /);
  for (const [title, category, name] of [
    ['HomeFlex Level 2 EV Fast Charger, J1772, 50A', 'Charging Stations', 'EV charger'],
    ['148Pcs Gel Nail Polish Kit with UV Light, Nail Tips, Nail Drill', 'Gel Polish', 'gel nail kit'],
    ['Farmhouse Kitchen Island with Trash Can Storage & Drop Leaf', 'Mobile Storage Islands', 'kitchen island'],
    ['Wagon Stroller for 2 Kids, 180lbs Capacity', 'Pull-Along Wagons', 'stroller wagon'],
  ]) assert.ok(plan(title, category).titles[0].includes(`the Acme ${name}`), title);
  assert.match(plan('Folding Dog Stairs, 4 Steps', 'Stairs & Steps').titles[2], /^How sturdy are the Acme dog stairs/);
  assert.match(plan('Robot Vacuum and Mop', 'Robotic Vacuums', 'roborock').titles[1], /^Roborock /);
  assert.match(plan('7L Smart Humidifier for Bedroom', 'Humidifiers', 'iFeiCho').titles[1], /^iFeiCho /, 'a brand keeps its own spelling');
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
    assert.doesNotMatch(t, /[{}[\]]|undefined|\b(\w+) \1\b/i, t);
  }
  const titles = list.flatMap((s) => brief(s).titles);
  assert.ok(titles.filter((t) => t.length >= 45).length / titles.length > .97, 'hardly any title is under 45 characters');
});

test('a thing nobody has a word for goes by the start of its own title', () => {
  const titles = (title, brand) => brief({ title, brand }).titles;
  assert.equal(titles('Uni Posca Paint Markers, 5M Medium Acrylic Markers', 'Uni')[0], 'What are the Uni Posca Paint Markers like up close?');
  assert.equal(titles('Drive Medical Tub Transfer Bench for Bathtub', 'Drive Medical')[2], 'What to know about the Drive Medical Tub Transfer Bench');
  assert.equal(titles('Gliese Solar Panel Mount 45 Inches', 'GLIESE')[1], 'Gliese Solar Panel Mount: size, setup and first use');
  // Too long for a title: the brand and the last two words
  assert.equal(titles('GameSir G7 Pro 8K PC Wireless Gaming Controller for Esports', 'GameSir')[1], 'GameSir gaming controller: size, setup and first use');
  for (const t of titles('', '')) assert.ok(t.length <= 60 && /this product/i.test(t));
});

test('the message to a brand names the product and offers no review', () => {
  const s = { asin: 'B0TEST0001', brand: 'Acme', title: 'Acme 50 ft Garden Hose, Heavy Duty', type: 'garden hose' };
  const first = askMessage(s); const later = askMessage(s, { accepted: true, video: 'https://www.amazon.com/vdp/abc' });
  assert.match(first, /your Acme garden hose \(B0TEST0001\)/); assert.doesNotMatch(first, /accepted|http/);
  assert.match(later, /accepted your campaign for the Acme garden hose \(B0TEST0001\)/); assert.match(later, /\n\nHere’s one of my videos: https:\/\/www\.amazon\.com\/vdp\/abc\n\n/);
  for (const text of [first, later]) { assert.doesNotMatch(text, /review|undefined|null/i); assert.ok(text.length < 600, `${text.length} characters`); }
});

test('links for brands carry no Store ID', () => {
  const plain = {
    'https://www.amazon.com/vdp/abc123?ref=dp_vse_rvc_0&tag=me-20&product=B0TEST0001': 'https://www.amazon.com/vdp/abc123?product=B0TEST0001',
    'https://www.amazon.com/shop/me/ref=cm_sw_x?linkCode=ll1&linkId=9&ascsubtag=2': 'https://www.amazon.com/shop/me',
    ' www.youtube.com/watch?v=abc ': 'https://www.youtube.com/watch?v=abc',
  };
  for (const [typed, link] of Object.entries(plain)) assert.equal(plainLink(typed), link);
  for (const typed of ['', null, 'my video', 'https://', 'https://a.co/d/abc', 'amzn.to/abc', 'https://www.amzn.com/abc', 'https://bit.ly/abc', 'geni.us/abc', 'abc']) assert.equal(plainLink(typed), null, typed);
});
