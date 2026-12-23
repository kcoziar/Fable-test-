// A small line chart: months across, dollars up, one line highlighted.

import { h, svg, fill, money, monthName } from './ui.js';

const nice = (max) => { const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v * 4 >= max) || 10 * p; };

// lines: [{ key, label, values, main }]   startMonth: 0 = January
export function lineChart(box, { lines, startMonth, label }) {
  const draw = () => {
    const W = Math.max(280, box.clientWidth); const H = W < 520 ? 260 : 320;
    const pad = { l: 8, r: 22 + 7.8 * Math.max(...lines.map((l) => l.label.length), 14), t: 18, b: 26 };
    const n = lines[0].values.length;
    const all = lines.flatMap((l) => l.values); const max = Math.max(...all, 100); const min = Math.min(...all, 0);
    const step = nice(Math.max(max, max - min)); const top = Math.ceil(max / step) * step; const low = Math.floor(min / step) * step;
    const x = (i) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r); const y = (v) => pad.t + ((top - v) / (top - low)) * (H - pad.t - pad.b);
    const grid = []; for (let v = low; v <= top + 1; v += step) grid.push(v);
    // Names sit at the end of each line, pushed apart where they would overlap
    const ends = lines.map((l) => ({ l, y: y(l.values.at(-1)) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 34);
    const over = Math.max(0, ends.at(-1).y + 16 - (H - pad.b)); if (over) for (const e of ends) e.y -= over;
    for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - 34);

    const cursor = svg('line', { class: 'cursor', y1: pad.t, y2: H - pad.b, x1: -9, x2: -9 });
    const dots = lines.map((l) => svg('circle', { class: `dot ${l.main ? 'main' : ''}`, r: 5, cx: -9, cy: -9 }));
    const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': label, tabindex: 0 },
      grid.map((v) => [svg('line', { class: v === 0 ? 'zero' : 'grid', x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }), svg('text', { class: 'tick', x: pad.l, y: y(v) - 5 }, money(v).replace('.00', ''))]),
      Array.from({ length: Math.floor((n - 1) / 12) + 1 }, (_, i) => i * 12).map((i) => svg('text', { class: 'tick', x: x(Math.max(0, i - (i ? 1 : 0))), y: H - 8, 'text-anchor': i ? 'middle' : 'start' }, i || 1)),
      n % 12 === 0 ? svg('text', { class: 'tick', x: x(n - 1), y: H - 8, 'text-anchor': 'middle' }, `Month ${n}`) : null,
      [...lines].sort((a, b) => (a.main ? 1 : 0) - (b.main ? 1 : 0)).map((l) => svg('path', { class: `line ${l.main ? 'main' : ''}`, d: l.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('') })),
      ends.map((e) => [svg('circle', { class: `dot ${e.l.main ? 'main' : ''}`, r: 4, cx: x(n - 1), cy: y(e.l.values.at(-1)) }),
        svg('text', { class: `name ${e.l.main ? 'main' : ''}`, x: x(n - 1) + 10, y: e.y + 1 }, e.l.label), svg('text', { class: 'tick', x: x(n - 1) + 10, y: e.y + 16 }, `${money(e.l.values.at(-1))} in ${monthName(startMonth + n - 1)}`)]),
      cursor, dots);
    const tip = h('div.tip', { hidden: true });
    const show = (i) => {
      cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i));
      dots.forEach((d, k) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(lines[k].values[i])); });
      fill(tip, h('b', `Month ${i + 1}, ${monthName(startMonth + i)}`), lines.map((l) => h('div', h('span', l.label), h('span', money(l.values[i])))));
      tip.hidden = false;
      tip.style.left = `${Math.min(Math.max(0, x(i) + 12), W - tip.offsetWidth)}px`;
      if (x(i) + 12 + tip.offsetWidth > W - pad.r) tip.style.left = `${Math.max(0, x(i) - tip.offsetWidth - 12)}px`;
    };
    const hide = () => { tip.hidden = true; cursor.setAttribute('x1', -9); cursor.setAttribute('x2', -9); for (const d of dots) d.setAttribute('cx', -9); };
    let at = n - 1;
    const near = (e) => { const r = chart.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - pad.l) / (W - pad.l - pad.r)) * (n - 1)))); };
    chart.addEventListener('pointermove', (e) => show(at = near(e)));
    chart.addEventListener('pointerdown', (e) => show(at = near(e)));
    chart.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    chart.addEventListener('focus', () => show(at)); chart.addEventListener('blur', hide);
    chart.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); at = Math.max(0, Math.min(n - 1, at + d)); show(at); } });
    fill(box, chart, tip);
  };
  draw();
  let last = box.clientWidth;
  const watch = new ResizeObserver(() => { if (!box.isConnected) { watch.disconnect(); return; } if (Math.abs(box.clientWidth - last) > 2) { last = box.clientWidth; draw(); } });
  watch.observe(box);
}
