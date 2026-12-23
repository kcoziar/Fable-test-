// Your videos from idea to income, and how they do against the estimates.

import {
  h, $, fill, button, select, field, money, percent, plural, ymd,
} from './ui.js';
import { readCsv, saveCsv, canDownload } from './csv.js';
import * as store from './store.js';
import * as data from './data.js';
import { openProduct } from './product.js';
import { CALIBRATE_FROM } from '../engine/score.js';

const STEPS = [['film', 'To film'], ['ordered', 'Ordered'], ['filmed', 'Filmed'], ['uploaded', 'Uploaded'], ['live', 'Live on Amazon']];
const ORDER = Object.fromEntries(STEPS.map(([k], i) => [k, i]));
let mine = false; // a change made on this screen, already shown
let waiting = false; // something changed elsewhere while you were typing
let report = null;
export const snapshot = () => ({});

function change(asin, fn) { mine = true; store.change('videos', asin, fn); mine = false; }

export function mount(el) {
  fill(el,
    h('section.band', { id: 'videos-top' }),
    h('section.wrap', { id: 'videos-list', onfocusout: () => setTimeout(() => { if (waiting && !$('videos-list')?.contains(document.activeElement)) { waiting = false; paintList(); } }) }),
    h('section.wrap', reportForm()));
  paintTop(); paintList();
}
export function update(what) {
  if (what !== 'videos' && what !== 'prefs') return;
  paintTop();
  if (mine) return;
  if ($('videos-list')?.contains(document.activeElement)) waiting = true; else paintList();
}

const monday = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };

function paintTop() {
  const list = [...store.all('videos').values()];
  const live = list.filter((v) => v.status === 'live');
  const earned = list.reduce((t, v) => t + (v.earned || 0), 0);
  const months = live.reduce((t, v) => t + (v.liveOn ? Math.max(0.5, (Date.now() - Date.parse(`${v.liveOn}T12:00:00`)) / 2.63e9) : 0), 0);
  const target = store.prefs().plan.videosPerWeek; const week = list.filter((v) => v.uploadedOn >= monday()).length;
  const own = data.ownResults();
  const stat = (value, label) => h('div', h('b', value), h('span', label));
  fill($('videos-top'), h('div.lead', h('h1', 'My videos'),
    h('p', list.length ? 'Keep each one moving. New videos usually need two to three weeks before they settle into a spot.' : 'Save products from your picks and they’ll appear here. Then follow each one from filming to its first commission.')),
  list.length ? h('div.stats',
    stat(`${week} of ${target}`, 'uploaded this week'),
    stat(live.length, 'live'),
    stat(money(earned), 'earned so far'),
    months >= 1 ? stat(money(earned / months), 'per video a month') : null) : null,
  live.length ? h('p.small', own.ready
    ? `Judging by ${own.videos} videos, you earn about ${percent(own.scale)} of what an experienced creator would on the same products. All amounts in this app use that now.`
    : `The amounts in this app assume you earn half of what an experienced creator does. Once ${CALIBRATE_FROM} videos have been live for two months, your own results take over. You have ${own.videos}.`) : null);
}

function paintList() {
  const box = $('videos-list');
  if (!box) return;
  const list = [...store.all('videos')].sort(([, a], [, b]) => ORDER[a.status] - ORDER[b.status] || (b.earned || 0) - (a.earned || 0) || b.added - a.added);
  if (!list.length) { fill(box, h('div.empty', h('p', h('a', { href: '#picks' }, 'Choose your first products')))); return; }
  const save = button('Save as spreadsheet', () => saveCsv('my-videos.csv', [['Product code', 'Product', 'Step', 'Uploaded', 'Live since', 'Earned', 'What an experienced creator would earn a month at first'],
    ...list.map(([asin, v]) => [asin, v.title, STEPS[ORDER[v.status]][1], v.uploadedOn, v.liveOn, v.earned, v.predicted?.toFixed(2)])]), 'small');
  canDownload().then((ok) => { save.hidden = !ok; });
  const groups = STEPS.map(([key, label]) => [label, list.filter(([, v]) => v.status === key)]).filter(([, items]) => items.length);
  fill(box, h('div.listhead', h('h2', plural(list.length, 'video')), save),
    groups.map(([label, items]) => h('section.step', h('h3', `${label} (${items.length})`), h('ul.rows', items.map(([asin]) => line(asin))))));
}

function line(asin) {
  const v = store.get('videos', asin);
  const known = data.product(asin);
  const li = h('li.row.video', { 'data-asin': asin });
  const move = (status) => {
    const today = ymd();
    change(asin, (old) => ({ ...old, status, uploadedOn: old.uploadedOn || (ORDER[status] >= ORDER.uploaded ? today : undefined), liveOn: status === 'live' ? old.liveOn || today : old.liveOn }));
    const next = line(asin); li.replaceWith(next); next.querySelector('select').focus();
  };
  return fill(li,
    h('span.what', known ? h('button.linklike', { type: 'button', onclick: () => openProduct(asin) }, v.title || asin) : h('b', v.title || asin),
      h('small', [asin, v.campaign && `campaign pays ${Math.round(v.campaign * 100)}% extra`].filter(Boolean).join(' · '))),
    h('div.controls',
      field('Step', select(`step-${asin}`, STEPS, v.status, move)),
      v.status === 'live' ? field('Live since', h('input', { type: 'date', id: `live-${asin}`, value: v.liveOn || '', max: ymd(), onchange: (e) => change(asin, (old) => ({ ...old, liveOn: e.target.value || null })) })) : null,
      v.status === 'live' ? field('Earned so far $', h('input', { type: 'number', id: `earned-${asin}`, min: 0, step: 0.01, inputmode: 'decimal', value: v.earned ?? '', onchange: (e) => change(asin, (old) => ({ ...old, earned: e.target.value === '' ? null : Number(e.target.value) })) })) : null,
      button('Remove', (e) => {
        if (e.target.dataset.sure) { change(asin, () => null); paintList(); return; }
        e.target.dataset.sure = '1'; e.target.textContent = 'Remove for good?';
        setTimeout(() => { delete e.target.dataset.sure; e.target.textContent = 'Remove'; }, 4000);
      }, 'small', { 'aria-label': `Remove ${v.title || asin}` })));
}

// ---- earnings report ----

export function readReport(text) {
  const rows = readCsv(text);
  const top = rows.findIndex((r) => r.some((c) => /^asin$/i.test(c.trim())));
  if (top < 0) return null;
  const head = rows[top].map((c) => c.trim().toLowerCase());
  const asin = head.indexOf('asin'); const title = head.findIndex((c) => /^(name|title|product( name| title)?|item name)$/.test(c));
  const pay = head.map((c, i) => [c, i]).filter(([c]) => /(ad fees|advertising fees|earnings|commission|bonus|fees)/.test(c) && !/rate|%/.test(c)).map(([, i]) => i);
  if (!pay.length) return null;
  const total = pay.find((i) => /total/.test(head[i])); const use = total != null ? [total] : pay.slice(0, 1);
  const found = new Map();
  for (const r of rows.slice(top + 1)) {
    const id = (r[asin] || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(id)) continue;
    const amount = use.reduce((t, i) => { const s = String(r[i] ?? ''); const n = Number(s.replace(/[^\d.]/g, '')) || 0; return t + (/^\s*(-|\(|−)/.test(s) ? -n : n); }, 0);
    const old = found.get(id) || { title: title >= 0 ? r[title] : null, earned: 0 };
    old.earned += amount; found.set(id, old);
  }
  return found;
}

function reportForm() {
  const out = h('div', { id: 'report' });
  const file = h('input', { type: 'file', id: 'report-file', accept: '.csv,.tsv,.txt,text/csv', onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    report = readReport(await f.text());
    if (!report?.size) { fill(out, h('p', 'No earnings found in that file. It needs a column called ASIN and one with your earnings.')); return; }
    const all = [...report]; const tracked = all.filter(([a]) => store.all('videos').has(a)); const rest = all.filter(([a, r]) => !store.all('videos').has(a) && r.earned > 0);
    const sum = (list) => list.reduce((t, [, r]) => t + r.earned, 0);
    const done = (text) => { report = null; file.value = ''; fill(out, h('p', { role: 'status' }, text)); paintList(); paintTop(); };
    const apply = (add) => {
      for (const [a, r] of tracked) change(a, (old) => ({ ...old, status: 'live', liveOn: old.liveOn || null, earned: Math.round(((add ? old.earned || 0 : 0) + r.earned) * 100) / 100 }));
      done(`Updated ${plural(tracked.length, 'video')}.`);
    };
    fill(out,
      h('p', `The file has ${money(sum(all))} from ${plural(all.length, 'product')}. ${tracked.length} of them are in My videos.`),
      tracked.length ? h('div.actions', button('Replace the totals', () => apply(false), 'go'), button('Add to the totals', () => apply(true))) : null,
      rest.length ? h('p', `${plural(rest.length, 'other product')} earned you ${money(sum(rest))}. `, button('Add them to My videos', () => {
        for (const [a, r] of rest) change(a, () => ({ title: r.title || data.product(a)?.title || a, status: 'live', added: Date.now(), predicted: null, liveOn: null, earned: Math.round(r.earned * 100) / 100 }));
        done(`Added ${plural(rest.length, 'video')}.`);
      }, 'small')) : null);
  } });
  return h('div.way', h('h2', 'Bring in your earnings'),
    h('p', 'Download an earnings report from Amazon as a CSV file and open it here. Choose “Replace” if it covers everything so far, or “Add” if it covers one new month.'),
    field('Earnings report (.csv)', file, 'The file is read on your device. Only the totals per product are kept, in your own private storage.'), out);
}
