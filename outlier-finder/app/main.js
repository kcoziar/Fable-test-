import { $, h, fill, setupSheet, closeSheet, toast } from './ui.js';
import * as store from './store.js';
import * as data from './data.js';
import * as picks from './picks.js';
import * as find from './find.js';
import * as campaigns from './campaigns.js';
import * as videos from './videos.js';
import * as plan from './plan.js';
import * as guide from './guide.js';

const TABS = { picks, find, campaigns, videos, plan, guide };
const kept = {}; // what each screen wants to remember
let tab = null;

function show(name, top = true) {
  if (tab) kept[tab] = TABS[tab].snapshot();
  tab = TABS[name] ? name : 'picks';
  closeSheet();
  for (const a of document.querySelectorAll('#nav a')) a.toggleAttribute('aria-current', false);
  document.querySelector(`#nav a[href="#${tab}"]`)?.setAttribute('aria-current', 'page');
  const main = h('div', { class: `screen ${tab}` });
  fill($('main'), main);
  TABS[tab].mount(main, kept[tab]);
  if (top) window.scrollTo(0, 0);
}

function paintStatus() {
  const s = store.status;
  const text = s.problem || (s.slow ? 'Your saved lists are slow to load. Keep this page open until this message goes away, or your changes are lost.' : s.place === 'browser' && window.claude ? 'Your saved lists can’t be opened on this visit. Nothing is deleted. Reload the page to try again. Until then, your changes are kept in this browser.' : '');
  const bar = $('status');
  bar.textContent = text; bar.hidden = !text;
  if (s.problem) toast(s.problem); // the note may be far above what's on screen
  $('saved-in').textContent = s.place === 'browser' ? 'Your lists are kept in this browser only.' : s.place === 'cloud' ? 'Your lists are saved privately with this page.' : '';
}

let resale; let scale;
store.onChange((what) => {
  if (what === 'status') { paintStatus(); return; }
  // Only these change the amounts
  const now = store.prefs().resale; const own = data.ownResults().scale;
  if (what === 'found' || now !== resale || own !== scale) { resale = now; scale = own; data.rescore(); }
  if (tab) TABS[tab].update(what);
  if (what === 'videos') document.querySelector('#sheet .btn.save')?.repaint?.();
});

// A phone may reload the page while you copy numbers from Amazon
const typed = () => { try { return JSON.parse(sessionStorage.getItem('typed')); } catch { return null; } };
const keepTyped = () => { try { sessionStorage.setItem('typed', JSON.stringify({ ...kept, ...(tab ? { [tab]: TABS[tab].snapshot() } : {}) })); } catch { /* not kept then */ } };
document.addEventListener('visibilitychange', () => { if (document.hidden) keepTyped(); });
window.addEventListener('pagehide', keepTyped);

async function start(saved) {
  Object.assign(kept, saved?.kept || typed());
  setupSheet();
  store.connect();
  try { await data.load(); } catch {
    fill($('main'), h('section.band', h('div.lead', h('h1', 'The product list didn’t load'), h('p', 'Check your connection and reload the page. Nothing you saved is lost.'))));
    return;
  }
  resale = store.prefs().resale; scale = data.ownResults().scale;
  data.rescore();
  show(location.hash.slice(1) || saved?.tab, false);
  paintStatus();
  window.addEventListener('hashchange', () => { const name = location.hash.slice(1); if (TABS[name]) show(name); });
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ tab, kept: { ...kept, ...(tab ? { [tab]: TABS[tab].snapshot() } : {}) } }));
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
