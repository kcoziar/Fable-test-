// A filming plan for one product: the doubt to answer, what to show and three titles.
// It says what to test, never what the result is. That's for the person who films it.

import { FAMILIES, GENERAL } from './families.js';

export { FAMILIES, GENERAL };

const LONGEST = 60; // Amazon warns about longer video titles

// Further on, titles are stuffed with search words, and what comes after "for" is what it's for
const startOf = (title = '') => title.slice(0, 90);
const nameIn = (title) => { const s = startOf(title); const cut = s.search(/\s+for\s/i); return cut > 11 ? s.slice(0, cut) : s; };

// Spare parts and add-ons aren't the machine they belong to: "Filter for ...", "Wheel Head ONLY"
const PART = /\breplacement\b|\b(covers?|filters?|cartridges?|bags?|pads?|heads?|hoses?|nozzles?|liners?|mounts?|wheels?|blades?|belts?|refills?|batter(y|ies)|parts|kit|accessories) (only|for|compatible|fits?)\b/i;
const PART_CATEGORY = /\b(accessories|parts|filters|heads)$|cleaning products$|machine pads$/i;
function isPart(title, category, family) {
  const part = title.search(PART); const noun = title.search(family.match);
  if (/\bhead only\b/i.test(title)) return true;
  if (part >= 0 && (noun < 0 || part < noun)) return true;
  return PART_CATEGORY.test(category) && noun < 0;
}

export function familyOf({ title = '', category } = {}) {
  const start = startOf(title); const own = nameIn(title); const where = category || '';
  const f = FAMILIES.find((x) => x.title?.test(own) && !x.not?.test(start))
    || (where && FAMILIES.find((x) => x.match.test(where) && !x.not?.test(`${where} | ${start}`)))
    || FAMILIES.find((x) => x.match.test(own) && !x.not?.test(`${where} | ${start}`));
  return !f || isPart(start, where, f) ? GENERAL : f;
}

const plain = (text) => (text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const word = (w) => `${w.replace(/s$/, '')}(?:s|es)?`;
const pattern = (name) => new RegExp(`\\b${plain(name).split(' ').map(word).join(' ')}\\b`);

// What to call it: the name that comes first in its title, the longer one if two start together
function thingOf(p, family) {
  for (const text of [plain(startOf(p.title)), plain(p.category)]) {
    const found = family.things.flatMap((entry) => {
      const names = entry.split('|');
      return names.map((n) => ({ thing: names[0], at: text.search(pattern(n)), long: n.length })).filter((x) => x.at >= 0);
    }).sort((a, b) => a.at - b.at || b.long - a.long);
    if (found.length) return found[0].thing;
  }
  return family.things.at(-1)?.split('|')[0] || nounOf(p) || 'product';
}

// Without a plan of its own: the category in the singular, or the search it was found with,
// but only as far as the title says so too. "Monitors" -> "monitor", "ergonomic mouse" -> "mouse"
function nounOf(p) {
  const own = plain(nameIn(p.title)); const says = (name) => pattern(name).test(own);
  const last = (name) => plain(name).split(' ').at(-1);
  const one = /^[a-z][a-z -]*s$/i.test(p.category || '') && p.category.toLowerCase()
    .replace(/(ch|sh|x|ss)es$/, '$1').replace(/ies$/, 'y').replace(/(?<!s)s$/, '');
  if (one && says(last(one))) return one;
  if (!p.type || !says(last(p.type))) return null;
  return (says(p.type) ? p.type : last(p.type)).replace(/\b(tv|usb|led)\b/gi, (w) => w.toUpperCase()).replace('carplay', 'CarPlay');
}

const PLURAL = /(lights|headphones|earbuds|dumbbells|drawers|towels|clippers|containers|pans|chairs|boxes|speakers|shelves|paddles|mats)$/;

// "Ninja" and "blender" -> "Ninja blender". Nothing is said twice: "NEO CHAIR", "Bio Bidet seat".
function nameOf(brand, thing) {
  const b = (brand || '').replace(/,?\s+(llc|inc|ltd|gmbh|corp|co)\.?$/i, '').trim();
  if (!b || /renewed/i.test(b)) return null;
  const said = plain(b).split(' '); const words = thing.split(' '); const noun = plain(words.at(-1)).replace(/s$/, '');
  const last = said.at(-1).replace(/s$/, '');
  if (last === noun || (noun.length > 3 && last.length > noun.length + 2 && last.endsWith(noun))) return b;
  while (words.length > 1 && said.includes(plain(words[0]))) words.shift();
  return `${b} ${words.join(' ')}`;
}

const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export function titlesFor(p, family) {
  const thing = thingOf(p, family); const many = PLURAL.test(thing);
  const named = nameOf(p.brand, thing);
  const fill = (template, name) => upper(template
    .replace(/\{is\}/gi, many ? 'are' : 'is')
    .replace(/\bdoes(?= \{the\})/i, (w) => (many ? (w[0] === 'D' ? 'Do' : 'do') : w))
    .replace('{the}', name ? `the ${name}` : `${many ? 'these' : 'this'} ${thing}`)
    .replace('{name}', name || `${many ? 'These' : 'This'} ${thing}`));
  return family.titles.map((t) => {
    const full = fill(t, named);
    return full.length <= LONGEST ? full : fill(t, null);
  });
}

export function brief(p = {}) {
  const f = familyOf(p);
  return {
    family: f.key, question: f.question, titles: titlesFor(p, f), open: f.open,
    tests: f.tests.map(([what, show]) => ({ do: what, show })), compare: f.compare, care: f.care,
  };
}
