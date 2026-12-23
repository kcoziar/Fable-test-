// What a pace of work could bring in, and what $30,000 a month takes.

import { h, $, fill, field, money, count, percent, plural } from './ui.js';
import * as store from './store.js';
import { summary } from './data.js';
import { lineChart } from './chart.js';
import { forecast, paceToReach, LEVELS, GOALS } from '../engine/plan.js';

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
      h('p', 'One full-time creator has reported months like that: $27,694 in June 2026, about $35,000 in July and $31,000 in August, then less again. That’s before paying for 70 to 100 products a month. It took almost 5,000 videos, with about 150 new ones a month. In June, campaigns paid 82% of it.'),
      h('p', 'Beginners earn far less. After a year and a few hundred videos, our best guess is $200 to $600 a month.'))),
    h('section.wrap', { id: 'plan-goal' }),
    h('section.wrap', h('h2', 'Try your own pace'), h('div.fields.pairs',
      input('videosPerWeek', 'New videos a week', null, { min: 1, max: 300 }),
      input('minutesPerVideo', 'Minutes for each', 'Filming, editing and uploading', { min: 5, max: 600 }),
      input('boughtPerWeek', 'Products you buy a week', 'Zero if you film what you own', { min: 0, max: 300 }),
      input('costEach', 'Cost of each $', 'After you resell it', { min: 0, max: 5000 }),
      input('campaignsFrom', 'Month campaigns open', 'Month 4, if your first quarter has a sale that counts', { min: 1, max: 36 }))),
    h('section.wrap', { id: 'plan-out' }),
    h('section.wrap.prose', levers()));
  paint();
}
export function update(what) {
  if (what !== 'prefs' || mine) return;
  for (const [key, v] of Object.entries(store.prefs().plan)) { const box = $(`plan-${key}`); if (box && box !== document.activeElement) box.value = v; }
  paint();
}

function paint() {
  const p = store.prefs().plan;
  const startMonth = (new Date().getMonth() + 1) % 12;
  const input = { ...p, months: 36, startMonth };
  const all = Object.keys(LEVELS).map((key) => ({ key, label: LEVELS[key].label, f: forecast(input, key) }));
  const hours = all[0].f.hoursPerWeek;
  const box = h('div.plot');
  const goalWord = (m) => (m ? `Month ${m}` : 'Not within 3 years');
  const year = (rows, m) => { const part = rows.slice(Math.max(0, m - 12), m); return part.reduce((t, r) => t + r.profit, 0) / part.length; };
  fill($('plan-out'),
    h('p.answer', { role: 'status' }, answer(p.videosPerWeek, Object.fromEntries(all.map((a) => [a.key, a.f.reached[GOAL]])), ...[all[0].f, forecast({ ...input, campaignsFrom: Infinity }, 'typical')].map((f) => [12, 24].map((m) => year(f.rows, m))))),
    h('figure.chart',
      h('figcaption', `Profit a month at ${plural(p.videosPerWeek, 'video')} a week, ${hours < 1 ? 'less than an hour' : `about ${plural(Math.round(hours), 'hour')}`} of work`),
      box,
      h('p.small', 'After product costs, before tax. The bumps are November and December. Plan on the typical line, which follows beginners who shared their numbers. The best documented one is a single full-time creator. The strong line lies in between, and how long it takes to get there is our guess.')),
    h('div.scroll', h('table.stack', h('thead', h('tr', h('th', 'Average profit a month'), all.map((a) => h('th', a.label)))),
      h('tbody', [[6, 'First half-year, a month'], [12, 'Year 1, a month'], [24, 'Year 2, a month'], [36, 'Year 3, a month']].map(([m, name]) => h('tr', h('td', name), all.map((a) => h('td', money(year(a.f.rows, m)))))),
        GOALS.map((g) => h('tr', h('td', `${money(g)} a month from`), all.map((a) => h('td', goalWord(a.f.reached[g])))))))));
  lineChart(box, { lines: all.map((a) => ({ key: a.key, label: a.label, main: a.key === 'typical', values: a.f.rows.map((r) => r.profit) })), startMonth, label: `Monthly profit over three years: ${all.map((a) => `${a.label} ${money(a.f.rows.at(-1).profit)} in month 36`).join(', ')}` });
  label($('plan-out'));

  const need = Object.keys(LEVELS).map((key) => [LEVELS[key].label, paceToReach(GOAL, input, key)]);
  const top = Math.max(...need.map(([, v]) => v), p.videosPerWeek);
  const bar = (name, v, own) => h(`div${own ? '.own' : ''}`, h('span', name), h('div.track', h('i', { style: `width:${Math.max(0.6, (v / top) * 100)}%` })), h('b', count(v)));
  fill($('plan-goal'), h('figure.chart', h('figcaption', `New videos a week to reach ${money(GOAL)} a month within 3 years${all[0].f.spend ? ' after product costs' : ''}`),
    h('div.hbars', need.map(([name, v]) => bar(`${name} results`, v)), bar('Your pace', p.videosPerWeek, true)),
    h('p.small', 'The app assumes that a video earns 13% less each month, so you have to keep adding new ones. What changes the picture is earning more from each video: better products, more campaigns and more expensive items.')));
}

// What people want to know first: when does this pace get there?
function answer(perWeek, month, [first, second], [bareFirst, bareSecond]) {
  const pace = `At ${plural(perWeek, 'new video')} a week`;
  const goal = month.typical ? `${pace} you’d pass ${money(GOAL)} a month after about ${plural(month.typical, 'month')}, even with typical results.`
    : month.strong ? `${pace} you’d pass ${money(GOAL)} a month after about ${plural(month.strong, 'month')}, but only with strong results.`
      : month.best ? `${pace} you’d pass ${money(GOAL)} a month after about ${plural(month.best, 'month')}, but only with the best results we found.`
        : `${pace} you wouldn’t reach ${money(GOAL)} a month within three years, even with the best results we found.`;
  return `${goal} With typical results the average would be ${money(first)} a month in the first year and ${money(second)} in the second.${bareSecond < second ? ` If you don’t get into campaigns, it’s ${money(bareFirst)} and ${money(bareSecond)}.` : ''}`;
}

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
    h('p', 'Few beginners publish their numbers. Going by those who have, expect about $20 to $250 in the third month and $100 to $400 in the sixth, before product costs and tax. One of them had 150 to 200 videos by the fourth month and earned mostly from campaigns, which new creators now find hard to get. We estimate that only a few percent of creators ever pass $10,000 a month, so keep your job and keep product spending low until your own results tell you more.'),
    h('p', 'Amazon pays about 60 days after the end of the month, so January’s earnings arrive around April 1. Set aside money for tax as you go.'),
  ];
}
