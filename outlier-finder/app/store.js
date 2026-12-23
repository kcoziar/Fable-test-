// Everything you save: videos, campaigns, products you checked and your settings.
// It lives in this page's private database when there is one, otherwise in this browser.

import { ASSUMPTIONS } from '../engine/score.js';

const NAMES = ['videos', 'campaigns', 'found', 'prefs'];
const KEY = 'outlier-finder';

const maps = Object.fromEntries(NAMES.map((n) => [n, new Map()]));
const ready = Object.fromEntries(NAMES.map((n) => [n, false]));
const server = Object.fromEntries(NAMES.map((n) => [n, new Map()])); // the lists as the database last sent them
const early = []; // changes made before the saved lists arrived
let brought = false; // lists kept in this browser are on their way into the database
const queued = new Map(); // document path -> newest value still to be written
const sending = new Map(); // document path -> value on its way
const listeners = new Set();
const failed = new Set(); // paths whose last change didn't get through
let busy = 0; const line = []; // only a few writes at a time
const turn = async () => { if (busy >= 4) await new Promise((r) => line.push(r)); busy++; };
const done = () => { busy--; line.shift()?.(); };
let db = null;

export const status = { place: 'loading', slow: false, problem: null }; // place: loading | cloud | browser

export const all = (name) => maps[name];
export const isReady = (name) => ready[name];
export const get = (name, id) => maps[name].get(id);
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const tell = (name) => { for (const fn of listeners) fn(name); };

// change('videos', asin, (old) => new). Return null to delete, undefined to leave it alone.
export function change(name, id, fn) {
  if (!ready[name]) { early.push({ name, id, fn }); setTimeout(warnIfSlow, 1000); }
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
  if (sending.has(path)) return;
  sending.set(path, queued.get(path));
  await turn();
  try {
    while (queued.has(path)) {
      const value = queued.get(path);
      queued.delete(path);
      sending.set(path, value);
      const send = () => (value === null ? db.doc(path).delete() : db.doc(path).set(value));
      for (let n = 0; ; n++) {
        try { await send(); break; } catch (e) {
          if (n === 3 || !['unavailable', 'resource_exhausted'].includes(e?.code)) throw e;
          await new Promise((r) => setTimeout(r, (700 + Math.random() * 800) * 2 ** n));
        }
      }
    }
    failed.delete(path);
    if (status.problem && !failed.size) { status.problem = null; tell('status'); }
  } catch (e) {
    queued.delete(path); failed.add(path);
    undo(...path.split('/'));
    status.problem = e?.code === 'quota_exceeded'
      ? 'Your storage is full, so the last change was not saved. Delete some old videos or campaigns first.'
      : 'The last change could not be saved, so it was undone. Try it again.';
    tell('status');
  } finally { sending.delete(path); done(); forgetCopy(); }
}

// Nothing may look saved that isn't.
function undo(name, id) {
  const old = server[name].get(id);
  if (old === undefined) maps[name].delete(id); else maps[name].set(id, old);
  tell(name);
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
  for (const n of NAMES) { maps[n] = new Map(Object.entries(saved[n] || {})); ready[n] = true; }
  for (const n of NAMES) { applyEarly(n); tell(n); }
  tell('status');
}

// What an earlier visit could only keep in this browser goes into the database now.
function bringIn() {
  let left; try { left = JSON.parse(localStorage.getItem(KEY)); } catch { return; }
  brought = Boolean(left);
  for (const n of NAMES) for (const [id, value] of Object.entries(left?.[n] || {})) if (!maps[n].has(id)) change(n, id, () => value);
  forgetCopy();
}
// Only once everything has arrived there
function forgetCopy() {
  if (brought && !sending.size && !failed.size) { brought = false; localStorage.removeItem(KEY); }
}

// Until the saved lists are here, a change is only held by the open page.
function warnIfSlow() {
  if (!status.problem && !status.slow && NAMES.some((n) => !ready[n])) { status.slow = true; tell('status'); }
}

export async function connect() {
  const timer = setTimeout(warnIfSlow, 5000);
  try { db = (await window.claude?.use?.('db')) ?? null; } catch { db = null; }
  if (!db) { clearTimeout(timer); status.slow = false; useBrowser(); return; }
  status.place = 'cloud';
  for (const name of NAMES) {
    db.collection(name).onSnapshot((snap) => {
      server[name] = new Map(snap.docs.map((d) => [d.id, d.data()]));
      const next = new Map(server[name]);
      const put = (id, value) => { if (value === null) next.delete(id); else if (value !== undefined) next.set(id, value); };
      for (const [path, value] of [...sending, ...queued]) { // newer than what the server knows
        const [n, id] = path.split('/');
        if (n === name) put(id, value);
      }
      if (snap.metadata.fromCache && !ready[name]) for (const e of early) if (e.name === name) put(e.id, e.fn(copy(next.get(e.id))));
      maps[name] = next;
      if (!snap.metadata.fromCache && !ready[name]) {
        ready[name] = true;
        applyEarly(name);
        if (NAMES.every((n) => ready[n])) { bringIn(); clearTimeout(timer); if (status.slow) { status.slow = false; tell('status'); } }
      }
      tell(name);
    }, () => {
      clearTimeout(timer);
      failed.add(name); // so that no later success hides this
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
  resale: ASSUMPTIONS.resale, // share of the price you get back when you resell a product
  hidden: [], // products you don't want to see
  myVideo: null, // a video of yours to show brands
  plan: { videosPerWeek: 10, minutesPerVideo: 60, boughtPerWeek: 0, costEach: 60, campaignsFrom: 4 },
};
const withDefaults = (saved = {}) => ({ ...DEFAULTS, ...saved, plan: { ...DEFAULTS.plan, ...saved.plan } });
export const prefs = () => withDefaults(maps.prefs.get('main'));
// Takes the new values, or a function that makes them from the current settings. Use the function when
// the new value builds on the old one: it runs again if your saved settings arrive after the change.
export const setPrefs = (patch) => change('prefs', 'main', (old) => ({ ...old, ...(typeof patch === 'function' ? patch(withDefaults(old)) : patch) }));
