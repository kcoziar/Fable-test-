// Your videos from idea to income, and how they do against the estimates.

import {
  h, $, fill, button, select, field, money, percent, plural, ymd, shortDate, repaint, say,
} from './ui.js';
import { readCsv, saveCsv, canDownload } from './csv.js';
import * as store from './store.js';
import * as data from './data.js';
import { openProduct } from './product.js';
import { CALIBRATE_FROM } from '../engine/score.js';
import { readReport, withBonus, oddRate } from '../engine/report.js';

const STEPS = [['film', 'To film'], ['ordered', 'Ordered'], ['filmed', 'Filmed'], ['uploaded', 'Uploaded'], ['live', 'Live on Amazon']];
const ORDER = Object.fromEntries(STEPS.map(([k], i) => [k, i]));
let mine = false; // a change made on this screen, already shown
let waiting = false; // something changed elsewhere while you were typing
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

const total = (v) => (v.earned || 0) + (v.fromCampaign || 0);
const cents = (n) => Math.round(n * 100) / 100;
const monday = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };

function paintTop() {
  const list = [...store.all('videos').values()];
  const live = list.filter((v) => v.status === 'live');
  const earned = list.reduce((t, v) => t + total(v), 0);
  const dated = live.filter((v) => v.liveOn && (v.earned != null || v.fromCampaign != null)); // for the others the months or the amount are unknown
  const months = dated.reduce((t, v) => t + Math.max(0.5, (data.countedTo(v) - Date.parse(`${v.liveOn}T12:00:00`)) / 2.63e9), 0);
  const { plan, stage } = store.prefs(); const week = list.filter((v) => v.uploadedOn >= monday()).length;
  const own = data.ownResults();
  const stat = (value, label) => h('div', h('b', value), h('span', label));
  fill($('videos-top'), h('div.lead', h('h1', 'My videos'),
    h('p', stage === 'start' && list.filter((v) => v.uploadedOn).length >= 3 ? ['Once all three are published, sign up for onsite commissions. ', h('a', { href: '#guide' }, 'The guide’s first step shows how.')] : list.length ? 'Keep each one moving. New videos usually need two to three weeks before they settle into a spot.' : !store.isReady('videos') ? 'Your saved videos haven’t loaded yet.' : 'Save products from your picks and they’ll appear here. Then follow each one from filming to its first commission.')),
  list.length ? h('div.stats',
    stage === 'start' ? stat(`${Math.min(3, list.filter((v) => v.uploadedOn).length)} of 3`, 'uploaded for your approval') : stat(`${week} of ${plan.videosPerWeek}`, 'uploaded this week'),
    stat(live.length, 'live'),
    stat(money(earned), 'earned so far'),
    months >= 1 ? stat(money(dated.reduce((t, v) => t + total(v), 0) / months), 'per video a month') : null) : null,
  live.length ? h('p.small', own.ready
    ? `Your ${own.videos} videos earned about ${percent(Math.max(0, own.measured))} of what an experienced creator’s would. The app counts on ${percent(own.scale)} for now and gets closer with more videos.`
    : `The amounts in this app assume you earn half of what an experienced creator does. Once you’ve entered what ${CALIBRATE_FROM} videos earned in two months or more, your own results start to count. You have ${own.videos}.`) : null);
}

function paintList() {
  const box = $('videos-list');
  if (!box) return;
  const list = [...store.all('videos')].sort(([, a], [, b]) => ORDER[a.status] - ORDER[b.status] || total(b) - total(a) || b.added - a.added);
  if (!list.length) { fill(box, store.isReady('videos') ? h('div.empty', h('p', h('a', { href: '#picks' }, 'Choose your first products'))) : null); return; }
  const save = button('Save as spreadsheet', () => saveCsv('my-videos.csv', [['Product code', 'Product', 'Step', 'Uploaded', 'Live since', 'Normal commission', 'From its campaign', 'What an experienced creator would earn a month at first'],
    ...list.map(([asin, v]) => [asin, v.title, STEPS[ORDER[v.status]][1], v.uploadedOn, v.liveOn, v.earned, v.fromCampaign, v.predicted == null ? '' : (v.predicted + (v.extra || 0)).toFixed(2)])]), 'small');
  canDownload().then((ok) => { save.hidden = !ok; });
  const groups = STEPS.map(([key, label]) => [label, list.filter(([, v]) => v.status === key)]).filter(([, items]) => items.length);
  fill(box, h('div.listhead', h('h2', plural(list.length, 'video')), save),
    groups.map(([label, items]) => h('section.step', h('h3', `${label} (${items.length})`),
      items[0][1].status === 'live' ? h('p.small', 'Type 0 for a video that hasn’t earned anything. If you leave it empty, it doesn’t count in your own results.', items.some(([, v]) => v.campaign) ? ' Creator Connections shows what each campaign paid. If your earnings report includes that already, count it only once.' : null) : null,
      h('ul.rows', items.map(([asin]) => line(asin))))));
}

const bonusWords = (v) => v.campaign && (v.ends && v.ends < ymd() ? `campaign ended on ${shortDate(v.ends)}` : `campaign pays ${percent(v.campaign, 1)} extra${v.ends ? ` until ${shortDate(v.ends)}` : ''}`);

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
      h('small', [asin, bonusWords(v)].filter(Boolean).join(' · '))),
    h('div.controls',
      field('Step', select(`step-${asin}`, STEPS, v.status, move)),
      v.status === 'live' ? field('Live since', h('input', { type: 'date', id: `live-${asin}`, value: v.liveOn || '', max: ymd(), onchange: (e) => change(asin, (old) => ({ ...old, liveOn: e.target.value || null })) })) : null,
      v.status === 'live' ? amount(asin, v, 'earned', v.campaign ? 'Normal commission $' : 'Earned so far $') : null,
      v.status === 'live' && (v.campaign || v.fromCampaign != null) ? amount(asin, v, 'fromCampaign', 'From its campaign $') : null,
      removeButton(asin, v.title || asin)));
}

const amount = (asin, v, key, label) => field(label, h('input', { type: 'number', id: `${key}-${asin}`, step: 'any', inputmode: 'decimal', value: v[key] ?? '',
  onchange: (e) => change(asin, (old) => ({ ...old, counted: ymd(), [key]: e.target.value === '' ? null : Number(e.target.value) })) }));

function removeButton(asin, name) {
  let asked = 0;
  const ask = (on) => { asked = on ? Date.now() : 0; b.textContent = on ? 'Remove for good?' : 'Remove'; b.setAttribute('aria-label', on ? `Remove ${name} for good?` : `Remove ${name}`); };
  const b = button('', (e) => {
    if (!asked) { ask(true); setTimeout(() => ask(false), 4000); return; }
    if (Date.now() - asked < 700) return; // a double tap isn't a yes
    const row = b.closest('[data-asin]'); const near = (row.nextElementSibling || row.previousElementSibling)?.dataset.asin;
    repaint($('videos-list'), () => { change(asin, () => null); paintList(); });
    // From the keyboard, go to the next video's Step box, so that holding Enter down doesn't remove that one too
    if (e.detail === 0) ($(`step-${near}`) || $('videos-list').querySelector('select, a'))?.focus({ preventScroll: true });
  }, 'small');
  ask(false);
  return b;
}

// ---- earnings report ----

function reportForm() {
  const out = h('div', { id: 'report' });
  const show = (...kids) => { fill(out, ...kids); say(out.querySelector('p').textContent); };
  const file = h('input', { type: 'file', id: 'report-file', accept: '.csv,.tsv,.txt,text/csv', onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const report = readReport(readCsv(await f.text()), [...store.all('videos')]);
    file.value = '';
    if (report && !report.listed) { show(h('p', 'This report lists campaigns, not products. Type what each one paid into “From its campaign” beside the video. You’ll see that field once the campaign is marked as accepted under Campaigns.')); return; }
    const all = [...(report?.products || [])]; const { others = 0, hidden = 0, unknown = { count: 0, earned: 0 } } = report || {};
    if (!all.length && !hidden && !unknown.count && !others) { show(h('p', 'No earnings found in that file. It needs a column with the products’ codes (ASIN) or names, and one with your earnings.')); return; }
    showReport(show, { all, others, hidden, unknown, key: report.campaign ? 'fromCampaign' : 'earned' });
  } });
  return h('div.way', h('h2', 'Bring in your earnings'),
    h('p', 'On a computer, open Associates Central and choose the Store ID that starts with “onamz” at the top right. Under Reports, download the Linked Product Report and open it here. Choose “Replace” if it covers everything so far, or “Add” if it covers one new month. The app then tells you whether campaign income is already in it.'),
    field('Earnings report', file, 'The file is read on your device. Only the totals per product are kept, in your own private storage.'), out);
}

function showReport(show, { all, others, hidden, unknown, key }) {
  const sum = (list) => list.reduce((t, [, r]) => t + r.earned, 0);
  const has = new Map(all); const videos = store.all('videos');
  const tracked = all.filter(([a]) => videos.has(a)); const rest = all.filter(([a, r]) => !videos.has(a) && r.earned > 0);
  // Live videos without an amount of their own. If they were left out, your results would look better than
  // they are. They share what Amazon adds up as "Others", or count as $0 where you haven't entered anything.
  const quiet = key === 'earned' ? [...videos].filter(([a, v]) => v.status === 'live' && !has.has(a)) : [];
  const share = quiet.length && others > 0 ? cents(others / Math.max(hidden, quiet.length)) : 0;
  // If any product earned more than the normal rates allow, campaign income is in these amounts
  const bonusIn = (a, r) => withBonus(r) || Boolean(videos.get(a)?.campaign && oddRate(r));
  const mixed = key === 'earned' && all.some(([a, r]) => bonusIn(a, r));
  const parts = (a, r) => {
    if (!mixed) return { [key]: r.earned };
    const normal = bonusIn(a, r) ? Math.min(r.earned, r.sales * (data.product(a)?.rate ?? 0.03)) : r.earned;
    return { earned: normal, ...(bonusIn(a, r) || videos.get(a)?.campaign ? { fromCampaign: r.earned - normal } : {}) };
  };
  const put = (a, r, old = {}) => Object.fromEntries(Object.entries(parts(a, r)).map(([k, n]) => [k, cents((old[k] || 0) + n)]));
  const filled = share ? quiet : quiet.filter(([, v]) => v.earned == null);
  const done = (part, text) => { part.replaceChildren(text); say(text); paintList(); paintTop(); };
  const apply = (add) => {
    for (const [a, r] of [...tracked, ...filled.map(([a]) => [a, { earned: share }])]) {
      change(a, (old) => ({ ...old, status: 'live', liveOn: old.liveOn || null, counted: ymd(), ...put(a, r, add ? old : {}) }));
    }
    done(totals, `Updated ${plural(tracked.length + filled.length, 'video')}.`);
  };
  const totals = h('div.actions', button('Replace the totals', () => apply(false), 'go'), button('Add to the totals', () => apply(true)));
  const more = h('p', `${plural(rest.length, 'other product')} earned you ${money(sum(rest))}. `, button('Add them to My videos', () => {
    for (const [a, r] of rest) change(a, () => ({ title: r.title || data.product(a)?.title || a, status: 'live', added: Date.now(), predicted: null, liveOn: null, ...put(a, r) }));
    done(more, `Added ${plural(rest.length, 'video')}.`);
  }, 'small'));
  const count = all.length + unknown.count;
  show(
    h('p', count ? `The file has ${money(sum(all) + unknown.earned)} from ${plural(count, 'product')}. ${tracked.length} of them ${tracked.length === 1 ? 'is' : 'are'} in My videos.` : 'Every product in this file earned too little for Amazon to show the amount.'),
    share ? h('p', `Amazon adds small amounts up as “Others”, ${money(others)} here. ${plural(quiet.length, 'live video')} without an amount of ${quiet.length === 1 ? 'its' : 'their'} own will get about ${money(share)}${quiet.length === 1 ? '' : ' each'} of that.`)
      : [others > 0 && h('p', `${money(others)} more is in Amazon’s “Others” row, which doesn’t say which products it came from.`),
        filled.length > 0 && h('p', `${plural(filled.length, 'live video')} ${filled.length === 1 ? 'has' : 'have'} no amount in the file and will count as $0.`)],
    mixed ? h('p', 'Campaign income is already in these amounts. The app will show it separately beside each video, so don’t type it in again.')
      : key === 'earned' && tracked.some(([a, r]) => r.sales > 0 && videos.get(a).campaign) ? h('p', 'Campaign income doesn’t seem to be in this report. Look it up in Creator Connections and type it in beside each video.') : null,
    tracked.length || filled.length ? totals : null,
    rest.length ? more : null,
    unknown.count ? h('p', `${plural(unknown.count, 'product')} in the file ${unknown.count === 1 ? 'has' : 'have'} no code and ${unknown.count === 1 ? 'isn’t' : 'aren’t'} in My videos: ${money(unknown.earned)}.`) : null);
}
