// Everything you save: videos, campaigns, products you checked and your settings.
// It lives in this page's private database when there is one, otherwise in this browser.

const NAMES = ['videos', 'campaigns', 'found', 'prefs'];
const KEY = 'outlier-finder';

const maps = Object.fromEntries(NAMES.map((n) => [n, new Map()]));
const ready = Object.fromEntries(NAMES.map((n) => [n, false]));
const early = []; // changes made before the saved lists arrived
const queued = new Map(); // document path -> newest value still to be written
const writing = new Set();
const listeners = new Set();
let db = null;

export const status = { place: 'loading', slow: false, problem: null }; // place: loading | cloud | browser

export const all = (name) => maps[name];
export const get = (name, id) => maps[name].get(id);
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const tell = (name) => { for (const fn of listeners) fn(name); };

// change('videos', asin, (old) => new). Return null to delete, undefined to leave it alone.
export function change(name, id, fn) {
  if (!ready[name]) early.push({ name, id, fn });
  const next = fn(copy(maps[name].get(id)));
  if (next === undefined) return;
  if (next === null) maps[name].delete(id); else maps[name].set(id, next);
  if (ready[name]) save(name, id, next);
  tell(name);
}

const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function save(name, id, value) {
  if (status.place === 'browser') { keepInBrowser(); return; }
  queued.set(`${name}/${id}`, value === null ? null : JSON.parse(JSON.stringify(value)));
  write(`${name}/${id}`);
}

// One write at a time for each document. If it changes again meanwhile, only the newest version follows.
async function write(path) {
  if (writing.has(path)) return;
  writing.add(path);
  try {
    while (queued.has(path)) {
      const value = queued.get(path);
      queued.delete(path);
      const send = () => (value === null ? db.doc(path).delete() : db.doc(path).set(value));
      try { await send(); } catch (e) {
        if (e?.code !== 'unavailable') throw e;
        await new Promise((r) => setTimeout(r, 700 + Math.random() * 800));
        await send();
      }
    }
    if (status.problem) { status.problem = null; tell('status'); }
  } catch (e) {
    queued.delete(path);
    status.problem = e?.code === 'quota_exceeded'
      ? 'Your storage is full, so the last change was not saved. Delete some old videos or checks first.'
      : 'The last change could not be saved. Reload the page and try it again.';
    tell('status');
  } finally { writing.delete(path); }
}

function applyEarly(name) {
  const mine = early.filter((e) => e.name === name);
  for (const e of mine) early.splice(early.indexOf(e), 1);
  for (const { id, fn } of mine) change(name, id, fn);
}

function keepInBrowser() {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(NAMES.map((n) => [n, Object.fromEntries(maps[n])]))));
  } catch {
    status.problem = 'This browser is not allowing the page to save anything.';
    tell('status');
  }
}

function useBrowser() {
  status.place = 'browser';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* nothing saved, or not allowed */ }
  for (const n of NAMES) {
    maps[n] = new Map(Object.entries(saved[n] || {}));
    ready[n] = true;
    applyEarly(n);
    tell(n);
  }
  tell('status');
}

export async function connect() {
  const timer = setTimeout(() => { if (NAMES.some((n) => !ready[n])) { status.slow = true; tell('status'); } }, 10000);
  try { db = (await window.claude?.use?.('db')) ?? null; } catch { db = null; }
  if (!db) { clearTimeout(timer); status.slow = false; useBrowser(); return; }
  status.place = 'cloud';
  for (const name of NAMES) {
    db.collection(name).onSnapshot((snap) => {
      const next = new Map(snap.docs.map((d) => [d.id, d.data()]));
      for (const [path, value] of queued) { // newer than what the server knows
        const [n, id] = path.split('/');
        if (n === name) { if (value === null) next.delete(id); else next.set(id, value); }
      }
      maps[name] = next;
      if (!snap.metadata.fromCache && !ready[name]) {
        ready[name] = true;
        applyEarly(name);
        if (NAMES.every((n) => ready[n])) { clearTimeout(timer); if (status.slow) { status.slow = false; tell('status'); } }
      }
      tell(name);
    }, () => {
      clearTimeout(timer);
      status.slow = false;
      status.problem = 'Your saved lists can’t be reached right now. Reload the page to try again.';
      tell('status');
    });
  }
}

// ---- settings ----

const DEFAULTS = {
  stage: null, // start | approved | campaigns
  live: false, // live checks through Firecrawl: off until you turn them on
  resale: 0.4, // share of the price you get back when you sell a product on
  hidden: [], // products you don't want to see
  plan: { videosPerWeek: 10, minutesPerVideo: 60, boughtPerWeek: 0, costEach: 60, campaignsFrom: 4 },
};
export function prefs() {
  const saved = maps.prefs.get('main') || {};
  return { ...DEFAULTS, ...saved, plan: { ...DEFAULTS.plan, ...saved.plan } };
}
export const setPrefs = (patch) => change('prefs', 'main', (old) => ({ ...old, ...patch }));
