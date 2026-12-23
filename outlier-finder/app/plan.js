// What a pace of work could bring in, and what $30,000 a month takes.

import { h, $, fill, field, money, count, percent } from './ui.js';
import * as store from './store.js';
import { summary } from './data.js';
import { lineChart } from './chart.js';
import { forecast, pace, LEVELS, GOALS } from '../engine/plan.js';

const GOAL = 30000;
export const snapshot = () => ({});
let mine = false;

export function mount(el) {
  const p = store.prefs().plan;
  const input = (key, label, hint, props) => field(label, h('input', { type: 'number', id: `plan-${key}`, value: p[key], inputmode: 'numeric', ...props, oninput: (e) => {
    const v = Number(e.target.value);
    if (e.target.value === '' || !Number.isFinite(v) || v < 0) return;
    mine = true; store.setPrefs((old) => ({ plan: { ...old.plan, [key]: Math.min(v, props?.max ?? 1000) } })); mine = false;
    paint();
  } }), hint);
  fill(el,
    h('section.band', h('div.lead', h('h1', 'What $30,000 a month takes'),
      h('p', 'One published case has come close: $27,694 in June 2026, a Prime month, from about 150 new videos a month and years of work. Campaigns paid 82% of it. Commissions for videos on Amazon paid 17%.'))),
    h('section.wrap', { id: 'plan-goal' }),
    h('section.wrap', h('h2', 'Try your own pace'), h('div.fields.pairs',
      input('videosPerWeek', 'New videos a week', null, { min: 1, max: 300 }),
      input('minutesPerVideo', 'Minutes for each', 'Filming, editing and uploading', { min: 5, max: 600 }),
      input('boughtPerWeek', 'Products you buy a week', 'Zero if you film what you own', { min: 0, max: 300 }),
      input('costEach', 'Cost of each $', 'After you resell it', { min: 0, max: 5000 }),
      input('campaignsFrom', 'Month campaigns open', 'Month 4 at the latest if your first quarter has a sale', { min: 1, max: 36 }))),
    h('section.wrap', { id: 'plan-out' }),
    h('section.wrap.prose', levers()));
  paint();
}
export function update(what) { if (what === 'prefs' && !mine) paint(); }

function paint() {
  const p = store.prefs().plan;
  const startMonth = (new Date().getMonth() + 1) % 12;
  const input = { ...p, months: 36, startMonth };
  const all = Object.keys(LEVELS).map((key) => ({ key, label: LEVELS[key].label, f: forecast(input, key) }));
  const hours = all[0].f.hoursPerWeek;
  const box = h('div.plot');
  const goalWord = (m) => (m ? `Month ${m}` : 'Not within 3 years');
  fill($('plan-out'),
    h('figure.chart',
      h('figcaption', `Profit a month at ${count(p.videosPerWeek)} videos a week, about ${count(hours)} hours of work`),
      box,
      h('p.small', 'After product costs, before tax. The bumps are November and December. Plan on the typical line, which follows beginners who shared their numbers. The best documented one is a single full-time creator. The strong line lies in between, and how long it takes to get there is our guess.')),
    h('div.scroll', h('table.stack', h('thead', h('tr', h('th', 'Average profit'), all.map((a) => h('th', a.label)))),
      h('tbody', [6, 12, 24, 36].map((m) => h('tr', h('td', `Month ${m}`), all.map((a) => h('td', money(around(a.f.rows, m)))))),
        GOALS.map((g) => h('tr', h('td', `Averages ${money(g)} from`), all.map((a) => h('td', goalWord(a.f.reached[g])))))))));
  lineChart(box, { lines: all.map((a) => ({ key: a.key, label: a.label, main: a.key === 'typical', values: a.f.rows.map((r) => r.profit) })), startMonth, label: `Monthly profit over three years: ${all.map((a) => `${a.label} ${money(a.f.rows.at(-1).profit)} in month 36`).join(', ')}` });
  label($('plan-out'));

  const need = Object.keys(LEVELS).map((key) => [LEVELS[key].label, pace(GOAL, key).perWeek]);
  const top = Math.max(...need.map(([, v]) => v), p.videosPerWeek);
  const bar = (name, v, own) => h(`div${own ? '.own' : ''}`, h('span', name), h('div.track', h('i', { style: `width:${Math.max(0.6, (v / top) * 100)}%` })), h('b', count(v)));
  fill($('plan-goal'), h('figure.chart', h('figcaption', `New videos a week needed to hold ${money(GOAL)} a month`),
    h('div.hbars', need.map(([name, v]) => bar(`${name} results`, v)), bar('Your pace', p.videosPerWeek, true)),
    h('p.small', 'The app assumes that a video earns 13% less each month, so you have to keep adding new ones. What changes the picture is earning more from each video: better products, more campaigns and more expensive items.')));
}
// The three months around one, so a single December doesn't stand for a whole year.
const around = (rows, m) => { const part = rows.slice(Math.max(0, m - 2), m + 1); return part.reduce((t, r) => t + r.profit, 0) / part.length; };

function label(root) {
  for (const table of root.querySelectorAll('.stack')) {
    const heads = [...table.querySelectorAll('th')].map((t) => t.textContent);
    for (const tr of table.querySelectorAll('tbody tr')) [...tr.children].forEach((td, i) => { td.dataset.l = heads[i] || ''; });
  }
}

const share = ({ free, checked }) => percent(free / checked, free / checked < 0.1 ? 1 : 0);

function levers() {
  const li = (title, text) => h('li', h('b', title), ' ', text);
  return [
    h('h2', 'What moves your income most'),
    h('ol',
      li('Get into campaigns.', 'On a $100 home product the normal commission is $3 a sale. With a 10% campaign it’s $13.'),
      li('Choose more expensive products.', 'The same number of sales on a $200 product pays four times as much as on a $50 one.'),
      li('Go where the spots are free.', `In our scan ${share(summary.bySource.new)} of new releases still had a free creator spot. Among bestsellers it was ${share(summary.bySource.best)}.`),
      li('Keep going.', 'Most of the first year’s videos earn little on their own. The library is what pays, and it has to be topped up.')),
    h('h2', 'What to expect in the first year'),
    h('p', 'Few beginners publish their numbers. Going by those who have, expect about $20 to $250 in the third month and $100 to $600 in the sixth. After a year, $300 to $1,000 a month is a fair hope. We estimate that only a few percent of creators ever pass $10,000 a month, so keep your job and keep product spending low until your own results tell you more.'),
    h('p', 'Amazon pays about 60 days after the end of the month, so January’s earnings arrive around April 1. Set aside money for tax as you go.'),
  ];
}
