// Small building blocks shared by every tab. Text that comes from outside always goes into the
// page as text, never as HTML.

export const $ = (id) => document.getElementById(id);

// h('button.go', { onclick }, 'Save') -> <button class="go">Save</button>
export function h(spec, props, ...kids) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props != null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false || k === 'value') continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  put(el, ...kids);
  if (props?.value != null) el.value = props.value; // after the options of a <select> exist
  return el;
}

export function put(el, ...kids) {
  for (const k of kids.flat(Infinity)) if (k != null && k !== false && k !== '') el.append(k instanceof Node ? k : String(k));
  return el;
}

export const fill = (el, ...kids) => { el.replaceChildren(); return put(el, ...kids); };

// Where to put the keyboard focus once `on` is gone: the same control, or the one in the next row or the one before.
function places(on) {
  if (on.id) return [`#${CSS.escape(on.id)}`];
  const row = on.closest('[data-asin]');
  if (!row) return [];
  const list = row.closest('[id]'); const kind = [on.localName, ...on.classList].join('.');
  const at = (r) => `#${list.id} [data-asin${r ? `="${r.dataset.asin}"` : ''}] ${kind}`;
  return list ? [...[row, row.nextElementSibling, row.previousElementSibling].filter(Boolean).map(at), at()] : [];
}
const goBack = (list) => list.map((q) => document.querySelector(q)).find(Boolean)?.focus({ preventScroll: true });

// Paint part of the page again and leave the keyboard focus where it was.
export function repaint(box, paint) {
  const on = document.activeElement;
  const back = box?.contains(on) ? places(on) : [];
  paint();
  goBack(back);
}

export function svg(tag, props = {}, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) if (v != null) el.setAttribute(k, v);
  return put(el, ...kids);
}

// ---- numbers and dates ----

const whole = (n) => Math.round(n).toLocaleString('en-US');
export const price = (n) => (n == null ? 'No price' : `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`);
// Estimates never show more precision than they have.
export function money(n) {
  if (n == null || !Number.isFinite(n)) return '–';
  const a = Math.abs(n); const sign = n < 0 ? '−' : '';
  return a >= 10 ? `${sign}$${whole(a >= 1000 ? Math.round(a / 10) * 10 : a)}` : `${sign}$${a.toFixed(2)}`;
}
export const count = (n) => whole(n);
export const percent = (n, digits = 0) => `${(n * 100).toFixed(digits).replace(/\.0+$/, '')}%`;
export const plural = (n, one, many = `${one}s`) => `${whole(n)} ${n === 1 ? one : many}`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthName = (i) => MONTHS[((i % 12) + 12) % 12];
export const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function shortDate(d) {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(`${d}T12:00:00`) : d;
  if (Number.isNaN(date.getTime())) return '';
  const near = Math.abs(date - Date.now()) < 300 * 86400000; // the year is only news when it's far off
  return `${MONTHS[date.getMonth()]} ${date.getDate()}${near ? '' : `, ${date.getFullYear()}`}`;
}
export const longDate = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
export const daysSince = (day) => Math.floor((Date.now() - Date.parse(`${day}T12:00:00`)) / 86400000);

// ---- controls ----

let fieldNumber = 0;
export function field(label, control, hint) {
  if (!control.id) control.id = `f${++fieldNumber}`;
  const help = hint ? h('small', { id: `${control.id}-hint` }, hint) : null;
  if (help) control.setAttribute('aria-describedby', help.id);
  return h('div.field', h('label', { for: control.id }, label), control, help);
}

export const select = (id, options, value, onchange) => h('select', { id, value, onchange: (e) => onchange?.(e.target.value) },
  options.map(([v, text]) => h('option', { value: v }, text)));

export const check = (id, label, on, onchange) => {
  const box = h('input', { type: 'checkbox', id, onchange: (e) => onchange(e.target.checked) });
  box.checked = on;
  return h('label.check', { for: id }, box, label);
};

export const button = (text, onclick, kind = '', props = {}) => h(`button.btn${kind ? `.${kind}` : ''}`, { type: 'button', onclick, ...props }, text);

export const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

// An open panel covers the rest of the page, so it has a place for messages of its own
let toastTimer;
export function toast(text) {
  const box = document.querySelector(`${$('sheet').open ? '#sheet' : 'body'} > .toast`);
  const foot = $('sheet').querySelector('.sheet-foot'); // its buttons stay free
  box.style.bottom = $('sheet').open && foot ? `${foot.offsetHeight + 12}px` : '';
  for (const old of document.querySelectorAll('.toast.on')) old.classList.remove('on');
  box.textContent = text;
  box.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('on'), Math.max(4500, text.length * 70));
}

// Tells screen readers about a result that appears elsewhere on the page.
export const say = (text) => { $('said').textContent = text; };

// `text` can be a function, for a text that changes
export function copyButton(text, label = 'Copy') {
  const b = button(label, async () => {
    try { await navigator.clipboard.writeText(typeof text === 'function' ? text() : text); b.textContent = 'Copied'; } catch { b.textContent = 'Press and hold to copy'; }
    setTimeout(() => { b.textContent = label; }, 2500);
  }, 'small');
  return b;
}

// ---- the panel that slides over the list ----

let closed = null;
let opener = [];
export function openSheet({ title, body, foot, onclose }) {
  const sheet = $('sheet');
  closed = onclose || null;
  fill($('sheet-in'),
    h('div.sheet-head', h('h2', { id: 'sheet-title', tabindex: '-1' }, title), button('Close', () => sheet.close(), 'small')),
    h('div.sheet-body', body),
    foot ? h('div.sheet-foot', foot) : null);
  if (!sheet.open) { opener = places(document.activeElement); sheet.showModal(); }
  sheet.querySelector('.sheet-body').scrollTop = 0;
  $('sheet-title').focus();
}
export function closeSheet() { if ($('sheet').open) $('sheet').close(); }
export function setupSheet() {
  const sheet = $('sheet');
  sheet.addEventListener('close', () => { const f = closed; closed = null; fill($('sheet-in')); f?.(); if (document.activeElement === document.body) goBack(opener); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); }); // a tap beside the panel
}
